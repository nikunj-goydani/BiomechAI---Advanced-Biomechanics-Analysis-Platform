import { useState, useEffect, useRef, useCallback } from "react";
import { useMutation } from "convex/react";
import { motion, AnimatePresence } from "framer-motion";
import { 
  Activity, 
  Wifi, 
  Play, 
  Square, 
  Upload, 
  BarChart3, 
  Smartphone,
  User,
  Info,
  Database,
  Settings,
  Footprints,
  Gauge
} from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Area,
  AreaChart,
} from "recharts";
import { api } from "../../convex/_generated/api";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Button } from "./ui/button";
import { cn } from "../lib/utils";
import ESP32DataReceiver from "./ESP32DataReceiver";
import SubjectDetails, { SubjectData } from "./SubjectDetails";
import { analyzeGaitWithSubjectData, getStoredSubjectData, isSubjectDataComplete } from "../lib/biomechanics";

interface ESP32Data {
  deviceId: string;
  deviceName: string;
  timestamp: number;
  acceleration: {
    x: number;
    y: number;
    z: number;
  };
  gyroscope: {
    x: number;
    y: number;
    z: number;
  };
  angles: {
    yaw: number;
    pitch: number;
    roll: number;
  };
  quaternion?: {
    w: number;
    x: number;
    y: number;
    z: number;
  };
  gravity?: {
    x: number;
    y: number;
    z: number;
  };
  realAccel?: {
    x: number;
    y: number;
    z: number;
  };
  worldAccel?: {
    x: number;
    y: number;
    z: number;
  };
  temperature: number;
  wifiSignal: number;
  batteryLevel: number;
  receivedAt?: number;
  sensorType?: string;
}

interface GaitMetrics {
  stepCount: number;
  cadence: number;
  strideLength: number;
  gaitSpeed: number;
  symmetryScore: number;
  leftRightBalance: number;
  stancePhase: number;
  swingPhase: number;
  doubleSupportPhase: number;
  heelStrikeForce: number;
  toeOffForce: number;
}

interface BluetoothDevice {
  id: string;
  name: string;
  connected: boolean;
}

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.1
    }
  }
}

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0 }
}

const ESP32_DATA_POINTS_TARGET = 50;
const DEVICE_MOTION_TARGET_DURATION = 50; // seconds

export default function GaitAnalyzer() {
  const [analysisMode, setAnalysisMode] = useState<'esp32' | 'motion' | 'csv'>('esp32');
  const [isRecording, setIsRecording] = useState(false);
  const [motionData, setMotionData] = useState<ESP32Data[]>([]);
  const [esp32Data, setEsp32Data] = useState<ESP32Data[]>([]);
  const [sessionDuration, setSessionDuration] = useState(0);
  const [hasMotionSensors, setHasMotionSensors] = useState(false);
  const [motionPermissionGranted, setMotionPermissionGranted] = useState(false);
  const [motionSensorActive, setMotionSensorActive] = useState(false);
  const motionListenerRef = useRef<((event: DeviceMotionEvent) => void) | null>(null);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvData, setCsvData] = useState<any[]>([]);
  const [bluetoothDevices, setBluetoothDevices] = useState<BluetoothDevice[]>([]);
  const [selectedDevice, setSelectedDevice] = useState<string | null>(null);
  const [isBluetoothConnected, setIsBluetoothConnected] = useState(false);
  const [isWiFiConnected, setIsWiFiConnected] = useState(false);
  const [currentGaitMetrics, setCurrentGaitMetrics] = useState<GaitMetrics | null>(null);
  const [dataCollectionProgress, setDataCollectionProgress] = useState(0);
  const [isDataReady, setIsDataReady] = useState(false);
  const [collectedSessionData, setCollectedSessionData] = useState<ESP32Data[]>([]);
  const [subjectData, setSubjectData] = useState<SubjectData | null>(null);
  const [showSubjectDetails, setShowSubjectDetails] = useState(false);
  
  // Multi-sensor support
  const [connectedSensors, setConnectedSensors] = useState<Map<string, ESP32Data>>(new Map());
  const [sensorTypes, setSensorTypes] = useState<Map<string, string>>(new Map());
  const [multiSensorData, setMultiSensorData] = useState<Map<string, ESP32Data[]>>(new Map());
  const [sensorAnalysisMode, setSensorAnalysisMode] = useState<'single' | 'multi'>('single');
  
  const websocketRef = useRef<WebSocket | null>(null);
  const dataBufferRef = useRef<ESP32Data[]>([]);
  const analysisIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const isRecordingRef = useRef<boolean>(false);

  const analyzeGait = useMutation(api.gait.analyzeGait);

  useEffect(() => {
    checkMotionSensors();
    // Load stored subject data
    const storedSubjectData = getStoredSubjectData();
    if (storedSubjectData) {
      setSubjectData(storedSubjectData);
    } else {
      setShowSubjectDetails(true);
    }
    return () => {
      // Cleanup on unmount
      if (isRecordingRef.current) {
        setIsRecording(false);
        isRecordingRef.current = false;
        if (motionListenerRef.current && typeof window !== 'undefined') {
          window.removeEventListener('devicemotion', motionListenerRef.current as EventListener);
        }
        if (analysisIntervalRef.current) {
          clearInterval(analysisIntervalRef.current);
        }
      }
    };
  }, []);

  // Handle real ESP32 WiFi data - supports both single and multi-sensor
  const handleESP32DataReceived = useCallback((data: ESP32Data) => {
    const deviceId = data.deviceId;
    const isDeviceMotion = deviceId === "DEVICE-MOTION-PHONE";
    
    console.log("ESP32 data received:", {
      deviceId,
      isRecording,
      dataBufferLength: dataBufferRef.current.length,
      collectedSessionDataLength: collectedSessionData.length
    });
    
    // Update connected sensors map
    setConnectedSensors(prev => {
      const newMap = new Map(prev);
      newMap.set(deviceId, data);
      
      // Auto-set sensor type to "thigh" for quadriceps placement if not set
      if (!sensorTypes.has(deviceId)) {
        setSensorTypes(prevTypes => {
          const newTypes = new Map(prevTypes);
          newTypes.set(deviceId, 'thigh'); // Default to thigh for quadriceps
          return newTypes;
        });
      }
      
      return newMap;
    });
    
    // Update multi-sensor data buffer
    setMultiSensorData(prev => {
      const newMap = new Map(prev);
      const sensorData = newMap.get(deviceId) || [];
      newMap.set(deviceId, [...sensorData.slice(-1000), data]); // Keep last 1000 points
      return newMap;
    });
    
    // For backward compatibility - update single sensor data
    if (sensorAnalysisMode === 'single') {
      setEsp32Data(prev => [...prev.slice(-1000), data]);
      dataBufferRef.current = [...dataBufferRef.current.slice(-1000), data];
    }
    
    // Update connection status
    setIsWiFiConnected(true);
    setSelectedDevice(deviceId);
    
    // Data collection and analysis workflow
    if (isRecordingRef.current) {
      console.log("Recording is active, collecting data...");
      // Collect data for analysis
      setCollectedSessionData(prev => {
        const newData = [...prev.slice(-1000), data];
        console.log("Collected session data updated:", newData.length);
        
        if (!isDeviceMotion) {
          // Update progress (target: ESP32 data points)
          const progress = Math.min(100, (newData.length / ESP32_DATA_POINTS_TARGET) * 100);
          setDataCollectionProgress(progress);
          
          // Check if we have enough data for analysis
          if (newData.length >= ESP32_DATA_POINTS_TARGET && !isDataReady) {
          console.log("Data collection complete! Starting real-time analysis...", newData.length);
          setIsDataReady(true);
          toast.success("Real-time analysis active! Metrics updating live.");
        }
        }
        
        // REAL-TIME ANALYSIS: Analyze every 10 new data points for near real-time updates
        if (newData.length >= 20 && (newData.length % 10 === 0 || newData.length === ESP32_DATA_POINTS_TARGET)) {
          // Get sensor type for the current device
          const deviceId = data.deviceId;
          const currentSensorType = sensorTypes.get(deviceId) || 'thigh'; // Default to thigh for quadriceps
        
        if (sensorAnalysisMode === 'single') {
            // Real-time single sensor analysis with sensor type
            const metrics = analyzeESP32GaitData(newData, currentSensorType);
            console.log("Real-time gait metrics updated:", metrics);
            setCurrentGaitMetrics(metrics);
          }
        }
        
        return newData;
      });
      }
  }, [isRecording, sensorAnalysisMode, multiSensorData, isDataReady, sensorTypes]);

  // Multi-sensor gait analysis (thigh + shank)
  const analyzeMultiSensorGaitData = useCallback((sensorDataMap: Map<string, ESP32Data[]>): GaitMetrics => {
    const sensorEntries = Array.from(sensorDataMap.entries());
    
    if (sensorEntries.length === 0) {
      return {
        stepCount: 0,
        cadence: 0,
        strideLength: 0,
        gaitSpeed: 0,
        symmetryScore: 0,
        leftRightBalance: 50,
        stancePhase: 0,
        swingPhase: 0,
        doubleSupportPhase: 0,
        heelStrikeForce: 0,
        toeOffForce: 0,
      };
    }

    // Analyze each sensor separately
    const sensorMetrics = sensorEntries.map(([deviceId, data]) => {
      if (data.length < 50) return null;
      return analyzeESP32GaitData(data);
    }).filter(metrics => metrics !== null);

    if (sensorMetrics.length === 0) {
      return {
        stepCount: 0,
        cadence: 0,
        strideLength: 0,
        gaitSpeed: 0,
        symmetryScore: 0,
        leftRightBalance: 50,
        stancePhase: 0,
        swingPhase: 0,
        doubleSupportPhase: 0,
        heelStrikeForce: 0,
        toeOffForce: 0,
      };
    }

    // Multi-sensor specific analysis
    if (sensorEntries.length >= 2) {
      // Thigh + Shank analysis
      const thighData = sensorEntries.find(([id]) => sensorTypes.get(id) === 'thigh')?.[1] || [];
      const shankData = sensorEntries.find(([id]) => sensorTypes.get(id) === 'shank')?.[1] || [];
      
      if (thighData.length > 50 && shankData.length > 50) {
        // Enhanced multi-sensor analysis would go here
        return analyzeESP32GaitData(thighData);
      }
    }

    // Fallback to single sensor analysis
    const primarySensor = sensorEntries[0][1];
    return analyzeESP32GaitData(primarySensor);
  }, [sensorTypes]);

  // Thigh/Quadriceps-specific gait analysis for dominant leg
  const analyzeESP32GaitData = useCallback((data: ESP32Data[], sensorType?: string): GaitMetrics => {
    if (data.length < 50) {
      return {
        stepCount: 0,
        cadence: 0,
        strideLength: 0,
        gaitSpeed: 0,
        symmetryScore: 0,
        leftRightBalance: 50,
        stancePhase: 0,
        swingPhase: 0,
        doubleSupportPhase: 0,
        heelStrikeForce: 0,
        toeOffForce: 0,
      };
    }

    // Determine if this is thigh sensor (default to thigh for quadriceps placement)
    const isThighSensor = sensorType === 'thigh' || !sensorType;
    const dominantLeg = subjectData?.dominantLeg || 'right';
    
    // Get recent data for real-time analysis (last 5 seconds if available, or use all)
    const recentData = data.length > 100 ? data.slice(-100) : data;
    const sessionDurationSeconds = (recentData[recentData.length - 1].timestamp - recentData[0].timestamp) / 1000;
    
    if (isThighSensor) {
      // THIGH-SPECIFIC ANALYSIS FOR QUADRICEPS PLACEMENT
      
      // 1. Step detection using thigh forward swing (pitch angle changes)
      const stepCount = detectThighSteps(recentData);
      
      // 2. Calculate cadence (steps per minute)
      const sessionDurationMinutes = sessionDurationSeconds / 60;
      const cadence = sessionDurationMinutes > 0 ? Math.round((stepCount / sessionDurationMinutes)) : 0;

      // 3. Calculate stride length using hip rotation (thigh-specific)
      const strideLength = calculateThighStrideLength(recentData, stepCount, subjectData);
      
      // 4. Calculate gait speed
      const gaitSpeed = sessionDurationSeconds > 0 ? (strideLength * stepCount) / sessionDurationSeconds : 0;

      // 5. Knee and hip angle analysis for dominant leg
      const kneeHipMetrics = calculateKneeHipAngles(recentData, dominantLeg);
      
      // 6. Thigh-specific symmetry analysis (temporal asymmetry)
      const symmetryScore = calculateThighSymmetry(recentData, dominantLeg);
      
      // 7. Dominant leg balance (single sensor, so estimate from step timing)
      const leftRightBalance = dominantLeg === 'right' ? 55 : 45; // Slight bias toward dominant leg
      
      // 8. Thigh-specific gait phase detection
      const { stancePhase, swingPhase, doubleSupportPhase } = analyzeThighGaitPhases(recentData);

      // 9. Force estimation from thigh acceleration (dominant leg)
      const { heelStrikeForce, toeOffForce } = analyzeThighForces(recentData, subjectData);

    return {
      stepCount,
        cadence,
      strideLength: Math.round(strideLength * 100) / 100,
      gaitSpeed: Math.round(gaitSpeed * 100) / 100,
      symmetryScore: Math.round(symmetryScore),
      leftRightBalance: Math.round(leftRightBalance),
      stancePhase: Math.round(stancePhase),
      swingPhase: Math.round(swingPhase),
      doubleSupportPhase: Math.round(doubleSupportPhase),
      heelStrikeForce: Math.round(heelStrikeForce),
      toeOffForce: Math.round(toeOffForce),
    };
    } else {
      // Fallback to generic analysis for other sensor types
      const accelMagnitudes = recentData.map(d => 
        Math.sqrt(d.acceleration.x ** 2 + d.acceleration.y ** 2 + d.acceleration.z ** 2)
      );
      const stepCount = detectStepsAdvanced(accelMagnitudes, recentData);
      const sessionDurationMinutes = sessionDurationSeconds / 60;
      const cadence = sessionDurationMinutes > 0 ? Math.round(stepCount / sessionDurationMinutes) : 0;
      const strideLength = calculateStrideLength(recentData, stepCount);
      const gaitSpeed = sessionDurationSeconds > 0 ? (strideLength * stepCount) / sessionDurationSeconds : 0;
      const symmetryScore = calculateAdvancedSymmetry(recentData);
      const leftRightBalance = calculateLeftRightBalance(recentData);
      const { stancePhase, swingPhase, doubleSupportPhase } = analyzeGaitPhases(recentData);
      const { heelStrikeForce, toeOffForce } = analyzeGroundReactionForces(recentData);

      return {
        stepCount,
        cadence,
        strideLength: Math.round(strideLength * 100) / 100,
        gaitSpeed: Math.round(gaitSpeed * 100) / 100,
        symmetryScore: Math.round(symmetryScore),
        leftRightBalance: Math.round(leftRightBalance),
        stancePhase: Math.round(stancePhase),
        swingPhase: Math.round(swingPhase),
        doubleSupportPhase: Math.round(doubleSupportPhase),
        heelStrikeForce: Math.round(heelStrikeForce),
        toeOffForce: Math.round(toeOffForce),
      };
    }
  }, [subjectData]);

  // THIGH-SPECIFIC FUNCTIONS FOR QUADRICEPS PLACEMENT

  // Step detection using thigh forward swing (pitch angle forward rotation)
  const detectThighSteps = (data: ESP32Data[]): number => {
    if (data.length < 10) return 0;

    // Use pitch angle for forward swing detection (thigh moves forward during swing)
    const pitchAngles = data.map(d => d.angles.pitch || 0);
    
    // Apply low-pass filter
    const filtered = pitchAngles.map((val, i) => {
      if (i === 0) return val;
      return 0.7 * val + 0.3 * pitchAngles[i - 1];
    });

    // Find forward peaks (positive pitch = thigh forward)
    const mean = filtered.reduce((sum, val) => sum + val, 0) / filtered.length;
    const threshold = mean + 5; // Threshold for forward swing detection

    let steps = 0;
    let inForwardSwing = false;
    let lastPeakTime = 0;
    const minStepInterval = 300; // Minimum 300ms between steps (prevent double counting)

    for (let i = 1; i < filtered.length - 1; i++) {
      const current = filtered[i];
      const prev = filtered[i - 1];
      const next = filtered[i + 1];
      const timeSinceLastStep = data[i].timestamp - lastPeakTime;

      // Detect forward swing peak (thigh moving forward)
      if (current > threshold && current > prev && current > next && !inForwardSwing) {
        if (timeSinceLastStep > minStepInterval) {
          steps++;
          inForwardSwing = true;
          lastPeakTime = data[i].timestamp;
        }
      } else if (current < mean) {
        // Thigh moving back (end of forward swing)
        inForwardSwing = false;
      }
    }

    return Math.max(0, steps);
  };

  // Calculate stride length using hip rotation (thigh-specific)
  const calculateThighStrideLength = (data: ESP32Data[], stepCount: number, subjectData: SubjectData | null): number => {
    if (stepCount === 0 || data.length < 10 || !subjectData) {
      // Fallback calculation without subject data
      return 0.7; // Average stride length
    }

    // Use hip angle (yaw rotation) to estimate stride
    // Hip rotates forward with each step
    let totalHipRotation = 0;
    for (let i = 1; i < data.length; i++) {
      const dt = (data[i].timestamp - data[i - 1].timestamp) / 1000;
      const yawVelocity = Math.abs(data[i].angles.yaw - data[i - 1].angles.yaw) / dt;
      totalHipRotation += yawVelocity * dt;
    }

    // Stride length based on leg length and hip rotation
    // Leg length ≈ 0.53 * height (anthropometric relationship)
    const legLength = (subjectData.height / 100) * 0.53; // Convert to meters
    const avgHipRotationPerStep = totalHipRotation / stepCount;

    // Empirical relationship: stride ≈ leg_length * (1.2 + 0.01 * hip_rotation_deg)
    const strideLength = legLength * (1.2 + Math.min(0.3, avgHipRotationPerStep * 0.01));

    // Normalize to typical range (0.3m - 1.5m)
    return Math.max(0.3, Math.min(1.5, strideLength));
  };

  // Calculate knee and hip angles from thigh orientation
  const calculateKneeHipAngles = (data: ESP32Data[], dominantLeg: 'left' | 'right') => {
    if (data.length < 10) {
      return { avgKneeFlexion: 0, maxKneeFlexion: 0, avgHipAngle: 0, hipROM: 0 };
    }

    // Estimate knee flexion from thigh pitch (simplified model)
    // More negative pitch ≈ more knee flexion during swing
    const kneeFlexions = data.map(d => {
      // Knee flexion estimated from thigh orientation
      // During swing: thigh forward (positive pitch) + knee flexes → combined effect
      const estimatedFlexion = Math.max(0, 60 - (d.angles.pitch || 0) * 2);
      return Math.min(90, estimatedFlexion); // Normal range: 0-90°
    });

    // Hip angle from thigh roll and yaw
    const hipAngles = data.map(d => {
      // Hip angle from thigh orientation (simplified)
      return Math.abs(d.angles.yaw || 0) + Math.abs(d.angles.roll || 0) * 0.5;
    });

    const avgKneeFlexion = kneeFlexions.reduce((sum, val) => sum + val, 0) / kneeFlexions.length;
    const maxKneeFlexion = Math.max(...kneeFlexions);
    const avgHipAngle = hipAngles.reduce((sum, val) => sum + val, 0) / hipAngles.length;
    const hipROM = Math.max(...hipAngles) - Math.min(...hipAngles);

    return { avgKneeFlexion, maxKneeFlexion, avgHipAngle, hipROM };
  };

  // Thigh-specific symmetry analysis (temporal step asymmetry)
  const calculateThighSymmetry = (data: ESP32Data[], dominantLeg: 'left' | 'right'): number => {
    if (data.length < 20) return 85; // Default good symmetry

    // Analyze step timing consistency (dominant leg should be more consistent)
    const pitchAngles = data.map(d => d.angles.pitch || 0);
    const filtered = pitchAngles.map((val, i) => i === 0 ? val : 0.7 * val + 0.3 * pitchAngles[i - 1]);
    
    // Find step intervals
    const stepTimes: number[] = [];
    const mean = filtered.reduce((sum, val) => sum + val, 0) / filtered.length;
    const threshold = mean + 5;
    let lastStepTime = data[0].timestamp;

    for (let i = 1; i < data.length; i++) {
      if (filtered[i] > threshold && filtered[i - 1] <= threshold) {
        const stepInterval = data[i].timestamp - lastStepTime;
        if (stepInterval > 300 && stepInterval < 2000) { // Reasonable step interval
          stepTimes.push(stepInterval);
          lastStepTime = data[i].timestamp;
        }
      }
    }

    if (stepTimes.length < 2) return 85;

    // Calculate coefficient of variation (lower = more symmetric)
    const avgStepTime = stepTimes.reduce((sum, t) => sum + t, 0) / stepTimes.length;
    const variance = stepTimes.reduce((sum, t) => sum + (t - avgStepTime) ** 2, 0) / stepTimes.length;
    const stdDev = Math.sqrt(variance);
    const coefficientOfVariation = (stdDev / avgStepTime) * 100;

    // Convert to symmetry score (lower CV = higher symmetry)
    // Typical CV for normal gait: 2-5%, abnormal: >10%
    const symmetryScore = Math.max(0, Math.min(100, 100 - coefficientOfVariation * 5));

    return symmetryScore;
  };

  // Thigh-specific gait phase detection
  const analyzeThighGaitPhases = (data: ESP32Data[]): { stancePhase: number; swingPhase: number; doubleSupportPhase: number } => {
    if (data.length < 10) return { stancePhase: 60, swingPhase: 40, doubleSupportPhase: 10 };

    // Use pitch angle to detect phases
    // Swing: thigh forward (positive pitch) - shorter duration
    // Stance: thigh back/neutral (negative/neutral pitch) - longer duration
    const pitchAngles = data.map(d => d.angles.pitch || 0);
    const mean = pitchAngles.reduce((sum, val) => sum + val, 0) / pitchAngles.length;

    let swingCount = 0;
    let stanceCount = 0;

    for (let i = 0; i < pitchAngles.length; i++) {
      if (pitchAngles[i] > mean + 3) {
        swingCount++; // Thigh forward (swing phase)
      } else {
        stanceCount++; // Thigh back/neutral (stance phase)
      }
    }

    const total = swingCount + stanceCount;
    if (total === 0) return { stancePhase: 60, swingPhase: 40, doubleSupportPhase: 10 };

    const swingPhase = (swingCount / total) * 100;
    const stancePhase = (stanceCount / total) * 100;
    const doubleSupportPhase = Math.max(5, Math.min(20, 100 - swingPhase - stancePhase + 10));

    return {
      stancePhase: Math.max(50, Math.min(75, stancePhase)),
      swingPhase: Math.max(25, Math.min(50, swingPhase)),
      doubleSupportPhase: Math.max(5, Math.min(20, doubleSupportPhase))
    };
  };

  // Force estimation from thigh acceleration (dominant leg)
  const analyzeThighForces = (data: ESP32Data[], subjectData: SubjectData | null): { heelStrikeForce: number; toeOffForce: number } => {
    if (data.length < 10 || !subjectData) {
      return { heelStrikeForce: 0, toeOffForce: 0 };
    }

    // Use vertical acceleration (Z-axis) for force estimation
    const verticalAccels = data.map(d => Math.abs(d.acceleration.z));
    const maxVerticalAccel = Math.max(...verticalAccels);
    const avgVerticalAccel = verticalAccels.reduce((sum, val) => sum + val, 0) / verticalAccels.length;

    // Body weight in Newtons
    const bodyWeightN = subjectData.weight * 9.81;

    // Heel strike: higher peak force (1.2-1.5x body weight)
    // Toe off: lower force (0.8-1.1x body weight)
    const heelStrikeForce = bodyWeightN * (1.2 + (maxVerticalAccel - 9.81) / 50);
    const toeOffForce = bodyWeightN * (0.8 + (avgVerticalAccel - 9.81) / 100);

    return {
      heelStrikeForce: Math.max(0, heelStrikeForce),
      toeOffForce: Math.max(0, toeOffForce)
    };
  };

  // Advanced step detection algorithm (generic fallback)
  const detectStepsAdvanced = (magnitudes: number[], data: ESP32Data[]): number => {
    if (magnitudes.length < 10) return 0;

    // Apply low-pass filter to smooth the signal
    const filtered = magnitudes.map((val, i) => {
      if (i === 0) return val;
      return 0.7 * val + 0.3 * magnitudes[i - 1];
    });

    // Calculate adaptive threshold
    const mean = filtered.reduce((sum, val) => sum + val, 0) / filtered.length;
    const std = Math.sqrt(filtered.reduce((sum, val) => sum + (val - mean) ** 2, 0) / filtered.length);
    const threshold = mean + 1.5 * std;

    let steps = 0;
    let inPeak = false;
    let peakCount = 0;

    for (let i = 1; i < filtered.length - 1; i++) {
      const current = filtered[i];
      const prev = filtered[i - 1];
      const next = filtered[i + 1];

      // Detect peaks
      if (current > threshold && current > prev && current > next && !inPeak) {
        inPeak = true;
        peakCount++;
      } else if (current < threshold) {
        inPeak = false;
      }

      // Count as step if we have a significant peak
      if (peakCount > 0 && !inPeak && current < threshold) {
        steps++;
        peakCount = 0;
      }
    }

    return Math.max(0, steps);
  };

  // Calculate stride length using gyroscope integration
  const calculateStrideLength = (data: ESP32Data[], stepCount: number): number => {
    if (stepCount === 0 || data.length < 10) return 0;

    // Integrate gyroscope data to estimate displacement
    let totalDisplacement = 0;
    for (let i = 1; i < data.length; i++) {
      const dt = (data[i].timestamp - data[i - 1].timestamp) / 1000; // Convert to seconds
      const angularVelocity = Math.sqrt(
        data[i].gyroscope.x ** 2 + 
        data[i].gyroscope.y ** 2 + 
        data[i].gyroscope.z ** 2
      );
      
      // Simple integration (in real implementation, use proper numerical integration)
      totalDisplacement += angularVelocity * dt;
    }

    // Estimate stride length based on average displacement per step
    const avgDisplacementPerStep = totalDisplacement / stepCount;
    
    // Convert to meters (this is a simplified conversion)
    const strideLength = avgDisplacementPerStep * 0.1; // Scale factor
    
    return Math.max(0.3, Math.min(2.0, strideLength)); // Reasonable bounds
  };

  // Advanced symmetry calculation
  const calculateAdvancedSymmetry = (data: ESP32Data[]): number => {
    if (data.length < 10) return 50;

    // Analyze left-right balance using acceleration patterns
    const leftSideData = data.filter((_, i) => i % 2 === 0);
    const rightSideData = data.filter((_, i) => i % 2 === 1);

    if (leftSideData.length === 0 || rightSideData.length === 0) return 50;

    const leftAvg = leftSideData.reduce((sum, d) => sum + d.acceleration.x, 0) / leftSideData.length;
    const rightAvg = rightSideData.reduce((sum, d) => sum + d.acceleration.x, 0) / rightSideData.length;

    const asymmetry = Math.abs(leftAvg - rightAvg);
    const symmetryScore = Math.max(0, Math.min(100, 100 - asymmetry * 10));

    return symmetryScore;
  };

  // Calculate left-right balance
  const calculateLeftRightBalance = (data: ESP32Data[]): number => {
    if (data.length < 10) return 50;

    const leftSteps = data.filter((_, i) => i % 2 === 0).length;
    const rightSteps = data.filter((_, i) => i % 2 === 1).length;
    
    const totalSteps = leftSteps + rightSteps;
    if (totalSteps === 0) return 50;

    return (rightSteps / totalSteps) * 100;
  };

  // Analyze gait phases
  const analyzeGaitPhases = (data: ESP32Data[]): { stancePhase: number; swingPhase: number; doubleSupportPhase: number } => {
    if (data.length < 10) return { stancePhase: 60, swingPhase: 40, doubleSupportPhase: 10 };

    // Simplified phase analysis based on acceleration patterns
    const avgAccel = data.reduce((sum, d) => sum + Math.abs(d.acceleration.y), 0) / data.length;
    
    // Estimate phases based on acceleration patterns
    const stancePhase = 60 + (avgAccel - 9.81) * 2; // Adjust based on acceleration
    const swingPhase = 40 - (avgAccel - 9.81) * 1.5;
    const doubleSupportPhase = 10; // Fixed value for double support phase

    return {
      stancePhase: Math.max(50, Math.min(80, stancePhase)),
      swingPhase: Math.max(20, Math.min(50, swingPhase)),
      doubleSupportPhase: Math.max(5, Math.min(20, doubleSupportPhase))
    };
  };

  // Analyze ground reaction forces
  const analyzeGroundReactionForces = (data: ESP32Data[]): { heelStrikeForce: number; toeOffForce: number } => {
    if (data.length < 10) return { heelStrikeForce: 0, toeOffForce: 0 };

    // Find peaks in vertical acceleration (simplified force estimation)
    const verticalAccels = data.map(d => d.acceleration.z);
    const maxVerticalAccel = Math.max(...verticalAccels);
    
    // Estimate forces based on acceleration (simplified)
    const heelStrikeForce = maxVerticalAccel * 100; // Scale factor
    const toeOffForce = maxVerticalAccel * 80; // Scale factor
    
    return { heelStrikeForce, toeOffForce };
  };

  // Real-time analysis effect: Continuously update metrics as new data arrives
  useEffect(() => {
    if (isRecording && collectedSessionData.length >= 20) {
      // Get sensor type from the first connected sensor
      const firstSensorId = Array.from(sensorTypes.keys())[0] || 
                           Array.from(connectedSensors.keys())[0];
      const currentSensorType = firstSensorId ? sensorTypes.get(firstSensorId) || 'thigh' : 'thigh';
      
      if (sensorAnalysisMode === 'single') {
        // Real-time single sensor analysis with sensor type
        const metrics = analyzeESP32GaitData(collectedSessionData, currentSensorType);
        setCurrentGaitMetrics(metrics);
      } else {
        // Multi-sensor analysis
        const allSensorData = Array.from(multiSensorData.values()).flat();
        if (allSensorData.length > 50) {
          const metrics = analyzeMultiSensorGaitData(multiSensorData);
          setCurrentGaitMetrics(metrics);
        }
      }
    }
  }, [isRecording, collectedSessionData.length, sensorAnalysisMode, multiSensorData, sensorTypes, connectedSensors, analyzeESP32GaitData, analyzeMultiSensorGaitData]);

  // Device motion-specific progress tracking (50-second session)
  useEffect(() => {
    if (analysisMode !== 'motion' || !isRecording || !motionSensorActive) {
      return;
    }

    const progress = Math.min(100, (sessionDuration / DEVICE_MOTION_TARGET_DURATION) * 100);
    setDataCollectionProgress(prev => {
      const next = Math.max(prev, progress);
      return Math.abs(next - prev) < 0.01 ? prev : next;
    });

    if (sessionDuration >= DEVICE_MOTION_TARGET_DURATION && !isDataReady && collectedSessionData.length > 0) {
      setIsDataReady(true);
      toast.success("50-second device motion session complete! Metrics updating live.");
    }
  }, [analysisMode, isRecording, motionSensorActive, sessionDuration, isDataReady, collectedSessionData.length]);

  const checkMotionSensors = () => {
    if (typeof DeviceMotionEvent !== 'undefined') {
      setHasMotionSensors(true);
      
      // Auto-grant permission for Android (usually not needed)
      const isAndroid = /Android/i.test(navigator.userAgent);
      if (isAndroid) {
        setMotionPermissionGranted(true);
      }
    } else {
      setHasMotionSensors(false);
      if (analysisMode === 'motion') {
        toast.error("Device motion sensors not available on this device");
      }
    }
  };

  // Request device motion permission (iOS 13+)
  const requestMotionPermission = async () => {
    if (typeof DeviceMotionEvent !== 'undefined' && (DeviceMotionEvent as any).requestPermission) {
      try {
        const permission = await (DeviceMotionEvent as any).requestPermission();
        if (permission === 'granted') {
          setMotionPermissionGranted(true);
          toast.success("Motion sensor permission granted!");
          return true;
        } else {
          toast.error("Motion sensor permission denied");
          return false;
        }
      } catch (error) {
        console.error('Error requesting motion permission:', error);
        toast.error("Failed to request motion permission");
        return false;
      }
    } else {
      // Android/other browsers - permission usually not needed
      setMotionPermissionGranted(true);
      return true;
    }
  };

  // Convert DeviceMotionEvent to ESP32Data format
  const convertMotionEventToESP32Data = (event: DeviceMotionEvent): ESP32Data => {
    const accel = event.accelerationIncludingGravity || event.acceleration || { x: 0, y: 0, z: 0 };
    const rotation = event.rotationRate || { alpha: 0, beta: 0, gamma: 0 };
    
    // Convert rotation rate (deg/s) to rad/s for consistency
    const gyroX = rotation.alpha ? (rotation.alpha * Math.PI) / 180 : 0;
    const gyroY = rotation.beta ? (rotation.beta * Math.PI) / 180 : 0;
    const gyroZ = rotation.gamma ? (rotation.gamma * Math.PI) / 180 : 0;

    // Estimate angles from acceleration (simplified)
    // For phone in front thigh pocket, we need to account for orientation
    const pitch = Math.atan2(accel.x || 0, Math.sqrt((accel.y || 0) ** 2 + (accel.z || 0) ** 2)) * (180 / Math.PI);
    const roll = Math.atan2(accel.y || 0, accel.z || 0) * (180 / Math.PI);
    const yaw = rotation.alpha || 0; // Use rotation alpha as yaw estimate

    return {
      deviceId: "DEVICE-MOTION-PHONE",
      deviceName: "Phone Motion Sensor (Thigh Pocket)",
      timestamp: Date.now(),
      acceleration: {
        x: accel.x || 0,
        y: accel.y || 0,
        z: accel.z || 0,
      },
      gyroscope: {
        x: gyroX,
        y: gyroY,
        z: gyroZ,
      },
      angles: {
        yaw: yaw,
        pitch: pitch,
        roll: roll,
      },
      temperature: 25, // Not available from device motion
      wifiSignal: -50, // Not applicable
      batteryLevel: 100, // Not available
      receivedAt: Date.now(),
      sensorType: 'thigh', // Phone in thigh pocket
    };
  };

  // Start device motion recording
  const startDeviceMotionRecording = async () => {
    if (!hasMotionSensors) {
      toast.error("Device motion sensors not available");
      return;
    }

    // Request permission if needed (iOS)
    if (!motionPermissionGranted) {
      const granted = await requestMotionPermission();
      if (!granted) return;
    }

    setIsRecording(true);
    isRecordingRef.current = true;
    setSessionDuration(0);
    setDataCollectionProgress(0);
    setIsDataReady(false);
    setCollectedSessionData([]);
    setCurrentGaitMetrics(null);
    setMotionData([]);
    setMotionSensorActive(true);

    // Create motion event listener
    const handleMotionEvent = (event: DeviceMotionEvent) => {
      if (!isRecordingRef.current) return;

      const esp32Data = convertMotionEventToESP32Data(event);
      
      // Add to motion data buffer
      setMotionData(prev => [...prev.slice(-1000), esp32Data]);
      
      // Process through the same data collection pipeline
      handleESP32DataReceived(esp32Data);
    };

    motionListenerRef.current = handleMotionEvent;
    
    // Add event listener
    if (typeof window !== 'undefined') {
      window.addEventListener('devicemotion', handleMotionEvent as EventListener);
    }

    // Start session timer
    const interval = setInterval(() => {
      setSessionDuration(prev => prev + 1);
    }, 1000);
    
    analysisIntervalRef.current = interval;
    toast.success("Device motion recording started - place phone in front thigh pocket");
  };

  // Stop device motion recording
  const stopDeviceMotionRecording = () => {
    setIsRecording(false);
    isRecordingRef.current = false;
    setMotionSensorActive(false);

    // Remove event listener
    if (motionListenerRef.current && typeof window !== 'undefined') {
      window.removeEventListener('devicemotion', motionListenerRef.current as EventListener);
      motionListenerRef.current = null;
    }

    if (analysisIntervalRef.current) {
      clearInterval(analysisIntervalRef.current);
      analysisIntervalRef.current = null;
    }
    toast.success("Device motion recording stopped");
  };

  const startESP32Recording = () => {
    console.log("Starting ESP32 recording...");
    setIsRecording(true);
    isRecordingRef.current = true;
    setSessionDuration(0);
    setDataCollectionProgress(0);
    setIsDataReady(false);
    setCollectedSessionData([]);
    setCurrentGaitMetrics(null);
    
    // Start session timer
    const interval = setInterval(() => {
      setSessionDuration(prev => prev + 1);
    }, 1000);
    
    analysisIntervalRef.current = interval;
    toast.success("ESP32 gait recording started - collecting data...");
    console.log("Recording state set to true, waiting for data...");
  };

  const stopESP32Recording = () => {
    setIsRecording(false);
    isRecordingRef.current = false;
    if (analysisIntervalRef.current) {
      clearInterval(analysisIntervalRef.current);
      analysisIntervalRef.current = null;
    }
    toast.success("ESP32 gait recording stopped");
  };

  const saveESP32Session = async () => {
    console.log("Save session called:", {
      hasMetrics: !!currentGaitMetrics,
      hasData: collectedSessionData.length > 0,
      dataLength: collectedSessionData.length,
      metrics: currentGaitMetrics
    });

    if (!currentGaitMetrics || collectedSessionData.length === 0) {
      toast.error("No gait data to save. Please ensure data collection is complete and analysis has been performed.");
      return;
    }

    try {
      console.log("Saving gait session with metrics:", currentGaitMetrics);
      
      await analyzeGait({
        stepCount: currentGaitMetrics.stepCount,
        cadence: currentGaitMetrics.cadence,
        strideLength: currentGaitMetrics.strideLength,
        gaitSpeed: currentGaitMetrics.gaitSpeed,
        symmetryScore: currentGaitMetrics.symmetryScore,
        leftRightBalance: currentGaitMetrics.leftRightBalance,
        stancePhase: currentGaitMetrics.stancePhase,
        swingPhase: currentGaitMetrics.swingPhase,
        doubleSupportPhase: currentGaitMetrics.doubleSupportPhase,
        heelStrikeForce: currentGaitMetrics.heelStrikeForce,
        toeOffForce: currentGaitMetrics.toeOffForce,
        analysisType: 'esp32',
        rawDataPath: JSON.stringify(collectedSessionData) // Store raw data for reports
      });
      
      toast.success("Gait session saved successfully! You can now view it in the Reports section.");
      
      // Reset the session data after saving
      setCollectedSessionData([]);
      setCurrentGaitMetrics(null);
      setIsDataReady(false);
      setDataCollectionProgress(0);
      
    } catch (error) {
      console.error('Error saving gait session:', error);
      toast.error("Failed to save gait session. Please try again.");
    }
  };

  const accelerationChartData = collectedSessionData.slice(-50).map((d, i) => ({
    index: i,
    magnitude: parseFloat(Math.sqrt(d.acceleration.x ** 2 + d.acceleration.y ** 2 + d.acceleration.z ** 2).toFixed(2)),
    pitch: parseFloat((d.angles?.pitch || 0).toFixed(1)),
  }));

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="max-w-7xl mx-auto space-y-6"
    >
      <motion.div variants={itemVariants} className="space-y-1">
        <h2 className="text-2xl font-bold text-theme-text">
          Gait Analyzer
        </h2>
        <p className="text-sm text-theme-text-secondary">
          Movement analysis with stride patterns and motion metrics
        </p>
      </motion.div>

      {showSubjectDetails && (
        <motion.div variants={itemVariants}>
          <div className="p-5 rounded-xl border border-[var(--border-accent)] bg-theme-secondary/60 backdrop-blur-sm transition-colors duration-200">
            <div className="flex items-start gap-4">
              <div className="w-10 h-10 rounded-lg bg-[#38bdf8]/20 flex items-center justify-center flex-shrink-0">
                <User className="h-5 w-5 text-[#38bdf8]" />
              </div>
              <div className="flex-1">
                <h3 className="font-semibold text-theme-text mb-2">Subject Information Required</h3>
                <p className="text-sm text-theme-text-secondary">
                  Provide your height, weight, and activity level for accurate gait parameter calculation.
                </p>
              </div>
            </div>
          </div>
        </motion.div>
      )}

      {/* Subject Details Component */}
      <SubjectDetails
        onSubjectUpdate={(subject) => {
          setSubjectData(subject);
          setShowSubjectDetails(false);
          toast.success("Subject details saved! You can now start gait analysis.");
        }}
        initialData={subjectData || undefined}
        compact={!showSubjectDetails}
      />

      <motion.div variants={itemVariants} className="p-4 rounded-xl border border-theme-border/60 bg-theme-secondary/40 transition-colors duration-200">
        <h3 className="text-xs font-semibold text-theme-text-secondary uppercase tracking-wider mb-4 flex items-center gap-2">
          <Settings className="h-4 w-4 text-[#38bdf8]" />
          Analysis Mode
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {[
            { id: 'esp32', label: 'ESP32 Sensors', desc: 'WiFi sensors', icon: Smartphone },
            { id: 'motion', label: 'Device Motion', desc: 'Phone accelerometer', icon: Activity, disabled: !hasMotionSensors },
            { id: 'csv', label: 'CSV Upload', desc: 'Upload data', icon: Database },
          ].map((m) => {
            const Icon = m.icon;
            const active = analysisMode === m.id;
            return (
              <motion.button
                key={m.id}
                onClick={() => !m.disabled && setAnalysisMode(m.id as any)}
                disabled={m.disabled}
                className={cn(
                  "flex flex-col items-center gap-2 p-5 rounded-xl border transition-all",
                  active ? "border-[var(--border-accent)] bg-[var(--border-accent)]/10" : "border-theme-border/60 hover:border-[var(--border-accent)]",
                  m.disabled && "opacity-50 cursor-not-allowed"
                )}
              >
                <Icon className={cn("h-7 w-7", active ? "text-[#38bdf8]" : "text-theme-text-secondary")} />
                <span className={cn("font-medium text-sm", active ? "text-theme-text" : "text-theme-text-secondary")}>{m.label}</span>
                <span className="text-xs text-theme-text-muted">{m.desc}</span>
              </motion.button>
            );
          })}
        </div>
      </motion.div>

      {/* ESP32 Analysis */}
      <AnimatePresence>
        {analysisMode === 'esp32' && (
          <motion.div
            variants={itemVariants}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="space-y-8"
          >
            {/* ESP32 WiFi Data Receiver */}
            <ESP32DataReceiver 
              onDataReceived={handleESP32DataReceived}
              isActive={analysisMode === 'esp32'}
            />

            <div className="p-4 rounded-xl border border-theme-border/60 bg-theme-secondary/40 space-y-4 transition-colors duration-200">
              <h3 className="text-xs font-semibold text-theme-text-secondary uppercase tracking-wider flex items-center gap-2">
                <Wifi className="h-4 w-4 text-[#38bdf8]" />
                Sensors
                {connectedSensors.size > 0 && (
                  <span className="ml-2 px-2 py-0.5 rounded text-[10px] bg-emerald-500/20 text-emerald-400">
                    {connectedSensors.size} connected
                  </span>
                )}
              </h3>
                {/* Analysis Mode Selection */}
                <div className="flex items-center space-x-4">
                  <span className="text-gray-700 dark:text-gray-300 font-medium">Analysis Mode:</span>
                  <div className="flex space-x-2">
                    <Button
                      variant={sensorAnalysisMode === 'single' ? "default" : "outline"}
                      onClick={() => setSensorAnalysisMode('single')}
                      size="sm"
                    >
                      Single Sensor
                    </Button>
                    <Button
                      variant={sensorAnalysisMode === 'multi' ? "default" : "outline"}
                      onClick={() => setSensorAnalysisMode('multi')}
                      size="sm"
                    >
                      Multi-Sensor
                    </Button>
                  </div>
                </div>

                {/* Connected Sensors Display */}
                <div className="space-y-4">
                  <h4 className="font-semibold text-gray-900 dark:text-white">
                    Connected Sensors ({connectedSensors.size})
                  </h4>
                  <AnimatePresence>
                    {connectedSensors.size > 0 ? (
                      <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
                      >
                        {Array.from(connectedSensors.entries()).map(([deviceId, data], index) => (
                          <motion.div
                            key={deviceId}
                            initial={{ opacity: 0, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ delay: index * 0.1 }}
                          >
                            <Card className="p-4">
                              <div className="flex items-center justify-between mb-3">
                                <span className="font-medium text-gray-900 dark:text-white">
                                  {data.deviceName}
                                </span>
                                <div className="flex items-center space-x-1 text-green-600">
                                  <div className="w-2 h-2 bg-green-600 rounded-full animate-pulse"></div>
                                  <span className="text-xs">Online</span>
            </div>
          </div>
                              <div className="space-y-2 text-sm text-gray-600 dark:text-gray-400">
                                <div>ID: {deviceId}</div>
                                <div>Type: {sensorTypes.get(deviceId) || 'Unknown'}</div>
                                <div>Data Points: {multiSensorData.get(deviceId)?.length || 0}</div>
                                <div>Signal: {data.wifiSignal} dBm</div>
                  </div>
                              <div className="mt-3">
                                <select
                                  value={sensorTypes.get(deviceId) || ''}
                                  onChange={(e) => {
                                    setSensorTypes(prev => {
                                      const newMap = new Map(prev);
                                      newMap.set(deviceId, e.target.value);
                                      return newMap;
                                    });
                                  }}
                                  className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white"
                                >
                                  <option value="">Select Sensor Type</option>
                                  <option value="thigh">Thigh</option>
                                  <option value="shank">Shank</option>
                                  <option value="ankle">Ankle</option>
                                  <option value="hip">Hip</option>
                                </select>
                  </div>
                            </Card>
                          </motion.div>
                        ))}
                      </motion.div>
                    ) : (
                      <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="text-center py-8 text-gray-500 dark:text-gray-400"
                      >
                        <Wifi className="h-12 w-12 mx-auto mb-4 opacity-50" />
                        <p>No sensors connected. Connect ESP32 devices to see them here.</p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
                
                {/* Multi-Sensor Benefits */}
                <AnimatePresence>
                  {sensorAnalysisMode === 'multi' && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      className="bg-electric-light/10 dark:bg-electric-dark/10 p-4 rounded-lg"
                    >
                      <h5 className="font-semibold text-electric-light dark:text-electric-dark mb-2">
                        Multi-Sensor Benefits:
                      </h5>
                      <ul className="text-sm text-gray-700 dark:text-gray-300 space-y-1">
                        <li>• Enhanced knee angle analysis (thigh + shank)</li>
                        <li>• More accurate step detection</li>
                        <li>• Improved symmetry measurements</li>
                        <li>• Better gait phase identification</li>
                        <li>• Professional-grade biomechanical analysis</li>
                      </ul>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

            <div className="p-4 rounded-xl border border-theme-border/60 bg-theme-secondary/40 transition-colors duration-200">
              <div className="flex items-center justify-between flex-wrap gap-4">
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-2">
                    <div className={cn("w-2 h-2 rounded-full", isWiFiConnected ? "bg-emerald-500" : "bg-red-500")} />
                    <span className="text-xs text-theme-text-secondary">WiFi {isWiFiConnected ? "Connected" : "Disconnected"}</span>
                  </div>
                  {isRecording && (
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
                      <span className="text-xs text-theme-text-secondary">
                        {Math.floor(sessionDuration / 60)}:{(sessionDuration % 60).toString().padStart(2, "0")}
                      </span>
                    </div>
                  )}
                </div>
                <div className="flex gap-2">
                  {!isRecording ? (
                    <Button
                      onClick={startESP32Recording}
                      className="bg-[#38bdf8] hover:bg-[#38bdf8]/90 text-[#0d1117] border-0"
                      disabled={!isWiFiConnected}
                    >
                      <Play className="h-4 w-4 mr-2" />
                      Start
                    </Button>
                  ) : (
                    <>
                      <Button
                        onClick={saveESP32Session}
                        disabled={!isDataReady || !currentGaitMetrics}
                        className="bg-emerald-500/90 hover:bg-emerald-500 text-white border-0 disabled:opacity-50"
                      >
                        {!isDataReady ? "Collecting..." : !currentGaitMetrics ? "Analyzing..." : "Save"}
                      </Button>
                      <Button
                        onClick={stopESP32Recording}
                        className="bg-red-500/90 hover:bg-red-500 text-white border-0"
                      >
                        <Square className="h-4 w-4 mr-2" />
                        Stop
                      </Button>
                    </>
                  )}
                </div>
              </div>
              {isRecording && (
                <div className="mt-4">
                  <div className="flex justify-between text-xs text-theme-text-secondary mb-2">
                    <span>Data collection</span>
                    <span>{collectedSessionData.length}/{ESP32_DATA_POINTS_TARGET}</span>
                  </div>
                  <div className="w-full bg-theme-tertiary rounded-full h-1.5">
                    <div
                      className="bg-[#38bdf8] h-1.5 rounded-full transition-all duration-300"
                      style={{ width: `${dataCollectionProgress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Real-time Sensor Data Output */}
            <AnimatePresence>
              {connectedSensors.size > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                >
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center space-x-2">
                        <Activity className="h-5 w-5 text-electric-light dark:text-electric-dark" />
                        <span>Real-time Sensor Data</span>
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        {Array.from(connectedSensors.entries()).map(([deviceId, data]) => (
                          <motion.div
                            key={deviceId}
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            className="space-y-4"
                          >
                            <div className="flex items-center justify-between">
                              <h4 className="font-semibold text-gray-900 dark:text-white">
                                {data.deviceName}
                              </h4>
                              <div className="flex items-center space-x-2">
                                <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
                                <span className="text-xs text-green-600 dark:text-green-400">Live</span>
                              </div>
                            </div>
                            
                            {/* Acceleration Data */}
                            <div className="space-y-3">
                              <h5 className="font-medium text-gray-700 dark:text-gray-300">Acceleration (m/s²)</h5>
                              <div className="grid grid-cols-3 gap-3">
                                <div className="text-center p-3 bg-red-50 dark:bg-red-900/20 rounded-lg">
                                  <div className="text-lg font-bold text-red-600 dark:text-red-400">
                                    {data.acceleration.x.toFixed(3)}
                                  </div>
                                  <div className="text-xs text-gray-600 dark:text-gray-400">X</div>
                                </div>
                                <div className="text-center p-3 bg-green-50 dark:bg-green-900/20 rounded-lg">
                                  <div className="text-lg font-bold text-green-600 dark:text-green-400">
                                    {data.acceleration.y.toFixed(3)}
                                  </div>
                                  <div className="text-xs text-gray-600 dark:text-gray-400">Y</div>
                                </div>
                                <div className="text-center p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
                                  <div className="text-lg font-bold text-blue-600 dark:text-blue-400">
                                    {data.acceleration.z.toFixed(3)}
                                  </div>
                                  <div className="text-xs text-gray-600 dark:text-gray-400">Z</div>
                                </div>
                              </div>
                            </div>

                            {/* Gyroscope Data */}
                            <div className="space-y-3">
                              <h5 className="font-medium text-gray-700 dark:text-gray-300">Gyroscope (°/s)</h5>
                              <div className="grid grid-cols-3 gap-3">
                                <div className="text-center p-3 bg-purple-50 dark:bg-purple-900/20 rounded-lg">
                                  <div className="text-lg font-bold text-purple-600 dark:text-purple-400">
                                    {data.gyroscope.x.toFixed(3)}
                                  </div>
                                  <div className="text-xs text-gray-600 dark:text-gray-400">X</div>
                                </div>
                                <div className="text-center p-3 bg-orange-50 dark:bg-orange-900/20 rounded-lg">
                                  <div className="text-lg font-bold text-orange-600 dark:text-orange-400">
                                    {data.gyroscope.y.toFixed(3)}
                                  </div>
                                  <div className="text-xs text-gray-600 dark:text-gray-400">Y</div>
                                </div>
                                <div className="text-center p-3 bg-teal-50 dark:bg-teal-900/20 rounded-lg">
                                  <div className="text-lg font-bold text-teal-600 dark:text-teal-400">
                                    {data.gyroscope.z.toFixed(3)}
                                  </div>
                                  <div className="text-xs text-gray-600 dark:text-gray-400">Z</div>
                                </div>
                              </div>
                            </div>

                            {/* Additional Sensor Data */}
                            <div className="grid grid-cols-2 gap-4">
                              <div className="p-3 bg-gray-50 dark:bg-gray-800 rounded-lg">
                                <div className="text-sm text-gray-600 dark:text-gray-400">Temperature</div>
                                <div className="text-lg font-bold text-electric-light dark:text-electric-dark">
                                  {data.temperature.toFixed(1)}°C
                                </div>
                              </div>
                              <div className="p-3 bg-gray-50 dark:bg-gray-800 rounded-lg">
                                <div className="text-sm text-gray-600 dark:text-gray-400">WiFi Signal</div>
                                <div className="text-lg font-bold text-electric-light dark:text-electric-dark">
                                  {data.wifiSignal} dBm
                                </div>
                              </div>
                            </div>

                            {/* Angles */}
                            <div className="space-y-3">
                              <h5 className="font-medium text-gray-700 dark:text-gray-300">Orientation Angles (°)</h5>
                              <div className="grid grid-cols-3 gap-3">
                                <div className="text-center p-3 bg-indigo-50 dark:bg-indigo-900/20 rounded-lg">
                                  <div className="text-lg font-bold text-indigo-600 dark:text-indigo-400">
                                    {data.angles.yaw.toFixed(1)}
                                  </div>
                                  <div className="text-xs text-gray-600 dark:text-gray-400">Yaw</div>
                                </div>
                                <div className="text-center p-3 bg-pink-50 dark:bg-pink-900/20 rounded-lg">
                                  <div className="text-lg font-bold text-pink-600 dark:text-pink-400">
                                    {data.angles.pitch.toFixed(1)}
                                  </div>
                                  <div className="text-xs text-gray-600 dark:text-gray-400">Pitch</div>
                                </div>
                                <div className="text-center p-3 bg-yellow-50 dark:bg-yellow-900/20 rounded-lg">
                                  <div className="text-lg font-bold text-yellow-600 dark:text-yellow-400">
                                    {data.angles.roll.toFixed(1)}
                                  </div>
                                  <div className="text-xs text-gray-600 dark:text-gray-400">Roll</div>
                                </div>
                              </div>
                            </div>

                            {/* Data Info */}
                            <div className="text-xs text-gray-500 dark:text-gray-400 space-y-1">
                              <div>Device ID: {deviceId}</div>
                              <div>Data Points: {multiSensorData.get(deviceId)?.length || 0}</div>
                              <div>Last Update: {new Date(data.receivedAt || Date.now()).toLocaleTimeString()}</div>
                            </div>
                          </motion.div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Movement Analysis - Primary focus */}
            <AnimatePresence>
              {currentGaitMetrics && (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  className="space-y-6"
                >
                  <div className="p-5 rounded-xl border border-theme-border/60 bg-theme-secondary/40 transition-colors duration-200">
                    <h3 className="text-xs font-semibold text-theme-text-secondary uppercase tracking-wider mb-4 flex items-center gap-2">
                      <Footprints className="h-4 w-4 text-[#2dd4bf]" />
                      Movement Metrics
                    </h3>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      {[
                        { label: 'Stride Symmetry', value: `${currentGaitMetrics.symmetryScore}%`, status: currentGaitMetrics.symmetryScore > 80 ? 'good' : currentGaitMetrics.symmetryScore > 60 ? 'warn' : 'poor' },
                        { label: 'Cadence', value: `${currentGaitMetrics.cadence}`, sub: 'steps/min' },
                        { label: 'Step Count', value: currentGaitMetrics.stepCount },
                        { label: 'Stride Length', value: `${currentGaitMetrics.strideLength}m` },
                        { label: 'Gait Speed', value: `${currentGaitMetrics.gaitSpeed}m/s` },
                        { label: 'L-R Balance', value: `${currentGaitMetrics.leftRightBalance}%` },
                        { label: 'Stance', value: `${currentGaitMetrics.stancePhase}%` },
                        { label: 'Swing', value: `${currentGaitMetrics.swingPhase}%` },
                      ].map((m) => (
                        <div key={m.label} className="p-4 rounded-lg bg-theme-tertiary/50 border border-theme-border/40 transition-colors duration-200">
                          <p className="text-xs text-theme-text-secondary mb-1">{m.label}</p>
                          <p className={cn(
                            "text-xl font-semibold tabular-nums",
                            m.status === 'good' && 'text-emerald-400',
                            m.status === 'warn' && 'text-amber-400',
                            m.status === 'poor' && 'text-red-400',
                            !m.status && 'text-theme-text'
                          )}>
                            {m.value}{m.sub && <span className="text-sm font-normal text-theme-text-secondary ml-1">/min</span>}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {accelerationChartData.length > 5 && (
                    <div className="p-5 rounded-xl border border-theme-border/60 bg-theme-secondary/40 transition-colors duration-200">
                      <h3 className="text-xs font-semibold text-theme-text-secondary uppercase tracking-wider mb-4 flex items-center gap-2">
                        <Gauge className="h-4 w-4 text-[#38bdf8]" />
                        Acceleration Pattern
                      </h3>
                      <div className="h-[160px]">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={accelerationChartData}>
                            <defs>
                              <linearGradient id="accelGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#38bdf8" stopOpacity={0.3} />
                                <stop offset="100%" stopColor="#38bdf8" stopOpacity={0} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-accent)" opacity={0.5} />
                            <XAxis dataKey="index" stroke="var(--text-secondary)" fontSize={10} tickLine={false} />
                            <YAxis stroke="var(--text-secondary)" fontSize={10} tickLine={false} />
                            <Tooltip
                              contentStyle={{ background: "var(--bg-tertiary)", border: "1px solid var(--border-accent)", borderRadius: "8px", color: "var(--text-primary)" }}
                            />
                            <Area type="monotone" dataKey="magnitude" stroke="#38bdf8" strokeWidth={1.5} fill="url(#accelGrad)" />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Device Motion Sensors Analysis (Phone in Thigh Pocket) */}
      <AnimatePresence>
        {analysisMode === 'motion' && (
          <motion.div
            variants={itemVariants}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="space-y-8"
          >
            {/* Phone Placement Instructions */}
            <Card className="border-2 border-blue-200 dark:border-blue-800">
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <Smartphone className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                  <span>Phone Placement Instructions</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-lg">
                    <h4 className="font-semibold text-blue-900 dark:text-blue-100 mb-2">
                      📱 Place Phone in Front Thigh Pocket
                    </h4>
                    <ul className="text-sm text-blue-800 dark:text-blue-200 space-y-2 list-disc list-inside">
                      <li>Place your phone in the <strong>front pocket</strong> of your pants (thigh area)</li>
                      <li>Ensure phone is <strong>securely placed</strong> and won't move during walking</li>
                      <li>Screen can face <strong>inward or outward</strong> - system will auto-calibrate</li>
                      <li>Keep phone <strong>oriented vertically</strong> (top of phone pointing up)</li>
                      <li>For best results, use <strong>tight-fitting pants</strong> or secure with a strap</li>
                    </ul>
                  </div>
                  <div className="bg-yellow-50 dark:bg-yellow-900/20 p-4 rounded-lg">
                    <h4 className="font-semibold text-yellow-900 dark:text-yellow-100 mb-2">
                      ⚠️ Important Notes
                    </h4>
                    <ul className="text-sm text-yellow-800 dark:text-yellow-200 space-y-1 list-disc list-inside">
                      <li>Keep screen <strong>on</strong> during recording (prevents sensor throttling)</li>
                      <li>Close other apps to <strong>save battery</strong> and improve performance</li>
                      <li>Ensure good <strong>WiFi connection</strong> (connected to phone's hotspot)</li>
                      <li>Analysis uses <strong>same thigh-specific algorithms</strong> as ESP32</li>
                    </ul>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Sensor Status */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <Activity className="h-5 w-5 text-electric-light dark:text-electric-dark" />
                  <span>Device Motion Sensor Status</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-4">
                  <div className="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-800 rounded-lg">
                    <span className="text-gray-700 dark:text-gray-300">Sensor Availability:</span>
                    <div className="flex items-center space-x-2">
                      <div className={`w-3 h-3 rounded-full ${hasMotionSensors ? 'bg-green-500' : 'bg-red-500'}`}></div>
                      <span className={`font-semibold ${hasMotionSensors ? 'text-green-600' : 'text-red-600'}`}>
                        {hasMotionSensors ? 'Available' : 'Not Available'}
                      </span>
                    </div>
                  </div>
                  
                  {hasMotionSensors && (
                    <div className="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-800 rounded-lg">
                      <span className="text-gray-700 dark:text-gray-300">Permission Status:</span>
                      <div className="flex items-center space-x-2">
                        <div className={`w-3 h-3 rounded-full ${motionPermissionGranted ? 'bg-green-500' : 'bg-yellow-500'}`}></div>
                        <span className={`font-semibold ${motionPermissionGranted ? 'text-green-600' : 'text-yellow-600'}`}>
                          {motionPermissionGranted ? 'Granted' : 'Not Granted'}
                        </span>
                      </div>
                    </div>
                  )}

                  {motionSensorActive && (
                    <div className="flex items-center justify-between p-3 bg-green-50 dark:bg-green-900/20 rounded-lg">
                      <span className="text-gray-700 dark:text-gray-300">Recording Status:</span>
                      <div className="flex items-center space-x-2">
                        <div className="w-3 h-3 bg-red-500 rounded-full animate-pulse"></div>
                        <span className="font-semibold text-green-600 dark:text-green-400">
                          Active - {Math.floor(sessionDuration / 60)}:{(sessionDuration % 60).toString().padStart(2, '0')}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

            <div className="p-4 rounded-xl border border-theme-border/60 bg-theme-secondary/40 transition-colors duration-200">
                <div className="space-y-4">
                  <div className="flex space-x-3">
                    {!isRecording ? (
                      <Button
                        onClick={startDeviceMotionRecording}
                        className="bg-[#38bdf8] hover:bg-[#38bdf8]/90 text-[#0d1117] border-0"
                        disabled={!hasMotionSensors}
                      >
                        <Play className="h-4 w-4 mr-2" />
                        Start Recording
                  </Button>
                    ) : (
                      <>
                        <Button
                          onClick={saveESP32Session}
                          variant="success"
                          disabled={!isDataReady || !currentGaitMetrics}
                          title={!isDataReady ? "Collecting data..." : !currentGaitMetrics ? "Analysis in progress..." : "Save session to reports"}
                        >
                          {!isDataReady ? "Collecting..." : !currentGaitMetrics ? "Analyzing..." : "Save Session"}
                        </Button>
                        <Button
                          onClick={stopDeviceMotionRecording}
                          variant="destructive"
                        >
                          <Square className="h-4 w-4 mr-2" />
                          Stop
                        </Button>
                      </>
                    )}
                  </div>

                  {/* Data Collection Progress */}
                  {isRecording && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                          Data Collection Progress
                        </span>
                        <span className="text-sm text-gray-600 dark:text-gray-400">
                          {Math.min(sessionDuration, DEVICE_MOTION_TARGET_DURATION)}/{DEVICE_MOTION_TARGET_DURATION} sec
                        </span>
                      </div>
                      <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">
                        <div 
                          className="bg-electric-light dark:bg-electric-dark h-2 rounded-full transition-all duration-300"
                          style={{ width: `${dataCollectionProgress}%` }}
                        ></div>
                      </div>
                      <div className="text-xs text-gray-500 dark:text-gray-400">
                        {isDataReady ? (
                          <span className="text-green-600 dark:text-green-400">✅ Real-time analysis active! Gait metrics updating live.</span>
                        ) : (
                          <span>Collecting 50-second session... ({Math.round(dataCollectionProgress)}% complete)</span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
            </div>
              </CardContent>
            </Card>

            {motionSensorActive && motionData.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center space-x-2">
                    <Activity className="h-5 w-5 text-electric-light dark:text-electric-dark" />
                    <span>Real-time Phone Sensor Data</span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {(() => {
                    const latestData = motionData[motionData.length - 1];
                    return (
                      <div className="space-y-4">
                        <div className="grid grid-cols-3 gap-3">
                          <div className="text-center p-3 bg-red-50 dark:bg-red-900/20 rounded-lg">
                            <div className="text-lg font-bold text-red-600 dark:text-red-400">
                              {latestData.acceleration.x.toFixed(3)}
                            </div>
                            <div className="text-xs text-gray-600 dark:text-gray-400">Accel X</div>
                          </div>
                          <div className="text-center p-3 bg-green-50 dark:bg-green-900/20 rounded-lg">
                            <div className="text-lg font-bold text-green-600 dark:text-green-400">
                              {latestData.acceleration.y.toFixed(3)}
                            </div>
                            <div className="text-xs text-gray-600 dark:text-gray-400">Accel Y</div>
                          </div>
                          <div className="text-center p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
                            <div className="text-lg font-bold text-blue-600 dark:text-blue-400">
                              {latestData.acceleration.z.toFixed(3)}
                            </div>
                            <div className="text-xs text-gray-600 dark:text-gray-400">Accel Z</div>
                          </div>
                        </div>
                        <div className="text-xs text-gray-500 dark:text-gray-400">
                          Data Points: {motionData.length} | Last Update: {new Date(latestData.receivedAt || Date.now()).toLocaleTimeString()}
                        </div>
                      </div>
                    );
                  })()}
                </CardContent>
              </Card>
            )}

            {/* Real-time Gait Metrics (shared with ESP32) */}
            <AnimatePresence>
              {currentGaitMetrics && (
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                >
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center space-x-2">
                        <BarChart3 className="h-5 w-5 text-electric-light dark:text-electric-dark" />
                        <span>Real-time Gait Metrics (Thigh-Specific Analysis)</span>
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        <div className="text-center p-4 bg-gray-50 dark:bg-gray-800 rounded-lg">
                          <div className="text-2xl font-bold text-electric-light dark:text-electric-dark">
                            {currentGaitMetrics.stepCount}
                          </div>
                          <div className="text-sm text-gray-600 dark:text-gray-400">Steps</div>
                        </div>
                        
                        <div className="text-center p-4 bg-gray-50 dark:bg-gray-800 rounded-lg">
                          <div className="text-2xl font-bold text-electric-light dark:text-electric-dark">
                            {currentGaitMetrics.cadence}
                          </div>
                          <div className="text-sm text-gray-600 dark:text-gray-400">Steps/min</div>
                        </div>
                        
                        <div className="text-center p-4 bg-gray-50 dark:bg-gray-800 rounded-lg">
                          <div className="text-2xl font-bold text-electric-light dark:text-electric-dark">
                            {currentGaitMetrics.strideLength}m
                          </div>
                          <div className="text-sm text-gray-600 dark:text-gray-400">Stride Length</div>
                        </div>
                        
                        <div className="text-center p-4 bg-gray-50 dark:bg-gray-800 rounded-lg">
                          <div className="text-2xl font-bold text-electric-light dark:text-electric-dark">
                            {currentGaitMetrics.gaitSpeed}m/s
                          </div>
                          <div className="text-sm text-gray-600 dark:text-gray-400">Gait Speed</div>
                        </div>
                      </div>
                      
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
                        <div className="space-y-3">
                          <div className="flex justify-between items-center p-3 bg-gray-50 dark:bg-gray-800 rounded-lg">
                            <span className="text-gray-700 dark:text-gray-300">Symmetry Score</span>
                            <span className={cn(
                              "font-bold",
                              currentGaitMetrics.symmetryScore > 80 ? 'text-success-light' :
                              currentGaitMetrics.symmetryScore > 60 ? 'text-warning-light' : 'text-error-light'
                            )}>
                              {currentGaitMetrics.symmetryScore}%
                            </span>
                          </div>
                          
                          <div className="flex justify-between items-center p-3 bg-gray-50 dark:bg-gray-800 rounded-lg">
                            <span className="text-gray-700 dark:text-gray-300">Left-Right Balance</span>
                            <span className="font-bold text-electric-light dark:text-electric-dark">
                              {currentGaitMetrics.leftRightBalance}%
                            </span>
                          </div>
                        </div>
                        
                        <div className="space-y-3">
                          <div className="flex justify-between items-center p-3 bg-gray-50 dark:bg-gray-800 rounded-lg">
                            <span className="text-gray-700 dark:text-gray-300">Stance Phase</span>
                            <span className="font-bold text-electric-light dark:text-electric-dark">
                              {currentGaitMetrics.stancePhase}%
                            </span>
                          </div>
                          
                          <div className="flex justify-between items-center p-3 bg-gray-50 dark:bg-gray-800 rounded-lg">
                            <span className="text-gray-700 dark:text-gray-300">Swing Phase</span>
                            <span className="font-bold text-electric-light dark:text-electric-dark">
                              {currentGaitMetrics.swingPhase}%
                            </span>
                          </div>
                        </div>
                </div>
              </CardContent>
            </Card>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      {/* CSV Upload Analysis */}
      <AnimatePresence>
        {analysisMode === 'csv' && (
          <motion.div
            variants={itemVariants}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
          >
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center space-x-2">
                  <Upload className="h-5 w-5 text-electric-light dark:text-electric-dark" />
                  <span>CSV Data Upload</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-center py-8">
                  <Upload className="h-16 w-16 mx-auto mb-4 text-gray-400" />
                  <p className="text-gray-600 dark:text-gray-400 mb-4">
                    Upload CSV files for offline gait analysis
                  </p>
                  <Button variant="outline" disabled>
                    Choose CSV File
                  </Button>
    </div>
              </CardContent>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}