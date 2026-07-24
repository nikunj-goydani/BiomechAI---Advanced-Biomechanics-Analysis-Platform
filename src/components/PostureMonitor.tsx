import { useState, useRef, useEffect, useCallback } from "react";
import { useMutation } from "convex/react";
import { motion, AnimatePresence } from "framer-motion";
import { Camera, Video, Play, Square, Maximize2, Activity, AlertCircle, User } from "lucide-react";
import { api } from "../../convex/_generated/api";
import { toast } from "sonner";
import { Pose, POSE_CONNECTIONS } from "@mediapipe/pose";
import { Camera as MediaPipeCamera } from "@mediapipe/camera_utils";
import { drawConnectors, drawLandmarks } from "@mediapipe/drawing_utils";
import { Button } from "./ui/button";
import { cn } from "../lib/utils";
import SubjectDetails, { SubjectData } from "./SubjectDetails";
import { analyzePostureWithSubjectData, getStoredSubjectData, isSubjectDataComplete } from "../lib/biomechanics";

interface PostureData {
  forwardHeadAngle: number;
  shoulderTilt: number;
  neckAngle: number;
  spineAlignment: number;
  leftShoulderHeight: number;
  rightShoulderHeight: number;
  headTilt: number;
  sittingPosition: 'straight' | 'hunchback' | 'reclined' | 'unknown';
  handFolding: boolean;
  kneeling: boolean;
  spineAngle: number;
  earToHipAngle: number;
  postureScore: number;
  keypointConfidence: number;
  // Enhanced arm and shoulder tracking
  leftArmAngle: number;
  rightArmAngle: number;
  armSymmetry: number;
  armRelaxation: number;
  postureType: 'sitting' | 'standing';
  // YOLOv5-inspired binary classification
  isGoodPosture: boolean;
  binaryConfidence: number;
  binaryReasoning: string[];
}

interface PostureCorrection {
  type: 'warning' | 'error' | 'success';
  message: string;
  instruction: string;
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

export default function PostureMonitor() {
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [currentPosture, setCurrentPosture] = useState<PostureData | null>(null);
  const [sessionDuration, setSessionDuration] = useState(0);
  const [hasCamera, setHasCamera] = useState(false);
  const [corrections, setCorrections] = useState<PostureCorrection[]>([]);
  const [isMediaPipeLoaded, setIsMediaPipeLoaded] = useState(false);
  const [videoPlayerSize, setVideoPlayerSize] = useState<'half' | 'full'>('half');
  const [recordedSessionData, setRecordedSessionData] = useState<PostureData[]>([]);
  const [recordingStartTime, setRecordingStartTime] = useState<number>(0);
  const [subjectData, setSubjectData] = useState<SubjectData | null>(null);
  const [showSubjectDetails, setShowSubjectDetails] = useState(false);
  
  // Landmark smoothing for more stable pose detection
  const [landmarkHistory, setLandmarkHistory] = useState<any[][]>([]);
  const [smoothedLandmarks, setSmoothedLandmarks] = useState<any[]>([]);
  
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const startTimeRef = useRef<number>(0);
  const poseRef = useRef<Pose | null>(null);
  const cameraRef = useRef<MediaPipeCamera | null>(null);
  const isRecordingRef = useRef<boolean>(false);
  const notificationsReadyRef = useRef(false);
  const lowPostureStartRef = useRef<number | null>(null);
  const lowPostureNotifiedRef = useRef(false);
  const isAnalyzingRef = useRef(false);

  const analyzePosture = useMutation(api.posture.analyzePosture);

  // Landmark smoothing function for more stable pose detection
  const smoothLandmarks = (landmarks: any[]): any[] => {
    const historyLength = 5; // Keep last 5 frames for smoothing
    
    // Add current landmarks to history
    setLandmarkHistory(prev => {
      const newHistory = [...prev, landmarks];
      return newHistory.slice(-historyLength);
    });
    
    // Calculate smoothed landmarks using weighted average
    const smoothed = landmarks.map((landmark, index) => {
      if (!landmark || landmark.visibility < 0.5) return landmark;
      
      const history = landmarkHistory.slice(-historyLength);
      if (history.length < 2) return landmark;
      
      // Weighted average with more weight on recent frames
      let weightedX = 0;
      let weightedY = 0;
      let totalWeight = 0;
      
      history.forEach((frame, frameIndex) => {
        if (frame[index] && frame[index].visibility > 0.5) {
          const weight = frameIndex + 1; // More weight on recent frames
          weightedX += frame[index].x * weight;
          weightedY += frame[index].y * weight;
          totalWeight += weight;
        }
      });
      
      if (totalWeight > 0) {
        return {
          ...landmark,
          x: weightedX / totalWeight,
          y: weightedY / totalWeight,
          visibility: Math.min(landmark.visibility, 0.95) // Slightly reduce confidence for smoothed points
        };
      }
      
      return landmark;
    });
    
    return smoothed;
  };

  const startAnalysis = async () => {
    await ensureNotificationPermission();
    startCamera();
  };

  const stopAnalysis = () => {
    setIsAnalyzing(false);
    stopCamera();
    setCurrentPosture(null);
    setCorrections([]);
  };

  useEffect(() => {
    checkCameraAvailability();
    initializeMediaPipe();
    // Load stored subject data
    const storedSubjectData = getStoredSubjectData();
    if (storedSubjectData) {
      setSubjectData(storedSubjectData);
    } else {
      setShowSubjectDetails(true);
    }
    return () => {
      stopCamera();
    };
  }, []);

  useEffect(() => {
    isAnalyzingRef.current = isAnalyzing;
    if (!isAnalyzing) {
      lowPostureStartRef.current = null;
      lowPostureNotifiedRef.current = false;
    }
  }, [isAnalyzing]);

  const ensureNotificationPermission = useCallback(async (): Promise<boolean> => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      console.warn("Notifications are not supported in this environment.");
      notificationsReadyRef.current = false;
      return false;
    }

    if (Notification.permission === 'granted') {
      notificationsReadyRef.current = true;
      return true;
    }

    if (Notification.permission === 'denied') {
      toast.info("Desktop notifications are blocked. Enable them in browser settings for posture alerts.");
      notificationsReadyRef.current = false;
      return false;
    }

    try {
      const permission = await Notification.requestPermission();
      const granted = permission === 'granted';
      notificationsReadyRef.current = granted;
      if (granted) {
        toast.success("Desktop notifications enabled for posture alerts.");
      } else {
        toast.info("We'll fall back to in-app alerts if posture deteriorates.");
      }
      return granted;
    } catch (error) {
      console.error("Failed to request notification permission:", error);
      notificationsReadyRef.current = false;
      return false;
    }
  }, []);

  const sendPostureNotification = useCallback((posture: PostureData) => {
    if (typeof window === 'undefined') return;

    const title = "Time to reset your posture";
    const body = `Your posture score has stayed near ${Math.round(posture.postureScore)} for over a minute. Sit upright and align your spine.`;

    let notificationShown = false;
    if ('Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(title, {
          body,
          tag: 'posture-alert',
          renotify: true,
        } as any);
        notificationShown = true;
      } catch (error) {
        console.error("Unable to show desktop notification:", error);
      }
    }

    if (!notificationShown) {
      toast.warning("Posture alert: maintain an upright posture. Score has been low for over a minute.");
    }
  }, []);

  const handleLowPostureMonitoring = useCallback((posture: PostureData) => {
    if (!isAnalyzingRef.current || !posture) return;

    const threshold = 80;
    const now = Date.now();

    if (posture.postureScore < threshold) {
      if (lowPostureStartRef.current === null) {
        lowPostureStartRef.current = now;
        lowPostureNotifiedRef.current = false;
      }

      const elapsed = now - (lowPostureStartRef.current ?? now);
      if (!lowPostureNotifiedRef.current && elapsed >= 60000) {
        if (!notificationsReadyRef.current && typeof window !== 'undefined' && 'Notification' in window) {
          ensureNotificationPermission().finally(() => {
            sendPostureNotification(posture);
          });
        } else {
          sendPostureNotification(posture);
        }
        lowPostureNotifiedRef.current = true;
      }
    } else {
      lowPostureStartRef.current = null;
      lowPostureNotifiedRef.current = false;
    }
  }, [ensureNotificationPermission, sendPostureNotification]);

  const checkCameraAvailability = async () => {
    try {
      // First check if getUserMedia is available
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        console.error('getUserMedia is not supported');
        setHasCamera(false);
        return;
      }

      // Try to get camera permission first
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        // If we get here, camera is available
        stream.getTracks().forEach(track => track.stop()); // Stop the test stream
        setHasCamera(true);
        console.log('Camera is available');
      } catch (permissionError) {
        console.log('Camera permission not granted or camera not available:', permissionError);
        // Even if permission is denied, we might still have a camera
        // So we'll set it to true and let the user try to start it
        setHasCamera(true);
      }
    } catch (error) {
      console.error('Error checking camera:', error);
      setHasCamera(false);
    }
  };

  const initializeMediaPipe = async () => {
    try {
      console.log('Initializing Enhanced MediaPipe...');
      toast.info("Loading high-accuracy AI pose detection...");
      
      const pose = new Pose({
        locateFile: (file) => {
          return `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`;
        }
      });

      // Enhanced configuration for medical-grade accuracy
      pose.setOptions({
        modelComplexity: 2, // Highest complexity for best accuracy
        smoothLandmarks: true,
        enableSegmentation: true, // Enable for better landmark detection
        smoothSegmentation: true,
        minDetectionConfidence: 0.7, // Higher threshold for more reliable detection
        minTrackingConfidence: 0.7 // Higher threshold for stable tracking
      });

      pose.onResults(onPoseResults);
      poseRef.current = pose;
      setIsMediaPipeLoaded(true);
      
      console.log('Enhanced MediaPipe initialized successfully');
      toast.success("High-accuracy AI pose detection ready!");
    } catch (error) {
      console.error('Error initializing MediaPipe:', error);
      toast.error("Failed to initialize pose detection. Please refresh the page and try again.");
      setIsMediaPipeLoaded(false);
    }
  };

  const onPoseResults = useCallback((results: any) => {
    if (!canvasRef.current || !results.poseLandmarks) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Draw pose landmarks and connections
    drawConnectors(ctx, results.poseLandmarks, POSE_CONNECTIONS, {
      color: '#00FF00',
      lineWidth: 2
    });
    drawLandmarks(ctx, results.poseLandmarks, {
      color: '#FF0000',
      lineWidth: 1,
      radius: 3
    });

    // Smooth landmarks for more stable pose detection
    const smoothedLandmarks = smoothLandmarks(results.poseLandmarks);
    
    // Debug: Log landmark count and visibility
    console.log(`Processing ${smoothedLandmarks.length} landmarks`);
    const visibleLandmarks = smoothedLandmarks.filter(l => l.visibility > 0.3);
    console.log(`${visibleLandmarks.length} landmarks visible`);
    
    // Analyze posture using smoothed landmarks
    const postureData = analyzePostureFromLandmarks(smoothedLandmarks);
    console.log('Posture data:', postureData);
    setCurrentPosture(postureData);
    handleLowPostureMonitoring(postureData);

    // Collect data during recording
    if (isRecordingRef.current) {
      console.log('Recording data point:', postureData);
      setRecordedSessionData(prev => {
        const newData = [...prev, postureData];
        console.log(`Total recorded points: ${newData.length}`);
        // Keep only last 1000 data points to prevent memory issues
        return newData.slice(-1000);
      });
    }

    // Generate corrections
    const newCorrections = generatePostureCorrections(postureData);
    setCorrections(newCorrections);
  }, []);

  const analyzePostureFromLandmarks = (landmarks: any[]): PostureData => {
    // Enhanced landmark extraction with better confidence checking
    const nose = landmarks[0];
    const leftEye = landmarks[2];
    const rightEye = landmarks[5];
    const leftEar = landmarks[7];
    const rightEar = landmarks[8];
    const leftShoulder = landmarks[11];
    const rightShoulder = landmarks[12];
    const leftElbow = landmarks[13];
    const rightElbow = landmarks[14];
    const leftWrist = landmarks[15];
    const rightWrist = landmarks[16];
    const leftHip = landmarks[23];
    const rightHip = landmarks[24];
    const leftKnee = landmarks[25];
    const rightKnee = landmarks[26];
    const leftAnkle = landmarks[27];
    const rightAnkle = landmarks[28];

    // Simplified confidence checking - more lenient for better detection
    const isPointVisible = (point: any) => point && point.visibility > 0.5; // More lenient threshold
    const isPointReliable = (point: any) => point && point.visibility > 0.7; // Reliable threshold
    
    // Check critical points for posture analysis - simplified approach
    const criticalPoints = [nose, leftShoulder, rightShoulder];
    const visibleCriticalPoints = criticalPoints.filter(isPointVisible);
    
    // Require at least 2 critical points (nose + at least one shoulder)
    if (visibleCriticalPoints.length < 2) {
      console.warn("Insufficient key posture points visible for analysis");
      return getDefaultPostureData();
    }
    
    console.log(`Analysis mode: ${visibleCriticalPoints.length} critical points visible`);

    // Additional validation for head/neck analysis
    if (!isPointVisible(leftEar) || !isPointVisible(rightEar)) {
      console.warn("Ear landmarks not visible - head posture analysis may be inaccurate");
    }

    // Calculate midpoints for more accurate analysis
    const earMidpoint = {
      x: (leftEar.x + rightEar.x) / 2,
      y: (leftEar.y + rightEar.y) / 2,
      visibility: Math.min(leftEar.visibility || 0, rightEar.visibility || 0)
    };
    
    const shoulderMidpoint = {
      x: (leftShoulder.x + rightShoulder.x) / 2,
      y: (leftShoulder.y + rightShoulder.y) / 2,
      visibility: Math.min(leftShoulder.visibility || 0, rightShoulder.visibility || 0)
    };
    
    const hipMidpoint = {
      x: (leftHip.x + rightHip.x) / 2,
      y: (leftHip.y + rightHip.y) / 2,
      visibility: Math.min(leftHip.visibility || 0, rightHip.visibility || 0)
    };

    // Detect if person is sitting or standing
    let postureType = detectPostureType(landmarks);
    
    // For desk scenarios, if we have good upper body detection but poor lower body detection, assume sitting
    const upperBodyPoints = [landmarks[7], landmarks[8], landmarks[11], landmarks[12]]; // ears, shoulders
    const lowerBodyPoints = [landmarks[23], landmarks[24], landmarks[25], landmarks[26]]; // hips, knees
    
    const visibleUpperBody = upperBodyPoints.filter(p => p && p.visibility > 0.3).length;
    const visibleLowerBody = lowerBodyPoints.filter(p => p && p.visibility > 0.3).length;
    
    // If we have good upper body visibility but poor lower body visibility, force sitting detection
    if (visibleUpperBody >= 3 && visibleLowerBody < 3) {
      postureType = 'sitting';
      console.log('Forced sitting detection - good upper body, poor lower body visibility');
    }
    
    console.log('Final detected posture type:', postureType, {
      visibleUpperBody,
      visibleLowerBody
    });
    
    // Calculate medically accurate posture metrics
    const forwardHeadAngle = calculateForwardHeadAngle(earMidpoint, shoulderMidpoint, postureType);
    const shoulderTilt = calculateShoulderTilt(leftShoulder, rightShoulder);
    const spineAlignment = calculateSpineAlignment(shoulderMidpoint, hipMidpoint, postureType);
    const headTilt = calculateHeadTilt(leftEye, rightEye);
    const pelvicTilt = calculatePelvicTilt(leftHip, rightHip, leftKnee, rightKnee, postureType);
    
    // Enhanced arm and shoulder tracking
    const armPosition = calculateArmPosition(landmarks, postureType);

    // Advanced posture analysis
    const sittingPosition = classifySittingPosition(earMidpoint, shoulderMidpoint, hipMidpoint, postureType);
    const handFolding = detectHandFolding(landmarks);
    const kneeling = detectKneeling(landmarks);
    const earToHipAngle = calculateEarToHipAngle(earMidpoint, leftHip, rightHip);
    
    console.log('Calculated metrics:', {
      postureType,
      forwardHeadAngle,
      shoulderTilt,
      spineAlignment,
      headTilt,
      armSymmetry: armPosition.armSymmetry,
      armRelaxation: armPosition.armRelaxation
    });
    
    // Calculate posture-specific scores
    let postureScore = 0;
    if (postureType === 'sitting') {
      // Simple formula for desktop sitting: Only Head Angle + Shoulder Tilt
      console.log('Using simple sitting score calculation');
      postureScore = calculateSimpleSittingScore(forwardHeadAngle, shoulderTilt);
    } else {
      // Full analysis for standing position
      console.log('Using full standing score calculation');
      postureScore = calculateStandingPostureScore(
        forwardHeadAngle, shoulderTilt, spineAlignment, headTilt,
        armPosition.armSymmetry, armPosition.armRelaxation
      );
    }
    
    console.log('Final posture score:', postureScore);

    // Calculate keypoint confidence
    const keypointConfidence = calculateKeypointConfidence(landmarks);

    // YOLOv5-inspired binary classification
    const binaryClassification = classifyPostureBinary({
      forwardHeadAngle,
      shoulderTilt,
      neckAngle: forwardHeadAngle,
      spineAlignment,
      leftShoulderHeight: leftShoulder.y * 100,
      rightShoulderHeight: rightShoulder.y * 100,
      headTilt,
      sittingPosition,
      handFolding,
      kneeling,
      spineAngle: spineAlignment,
      earToHipAngle,
      postureScore,
      keypointConfidence,
      leftArmAngle: armPosition.leftArmAngle,
      rightArmAngle: armPosition.rightArmAngle,
      armSymmetry: armPosition.armSymmetry,
      armRelaxation: armPosition.armRelaxation,
      postureType,
      isGoodPosture: false,
      binaryConfidence: 0,
      binaryReasoning: []
    });

    // Create posture data object
    const postureData: PostureData = {
      forwardHeadAngle,
      shoulderTilt,
      neckAngle: forwardHeadAngle,
      spineAlignment,
      leftShoulderHeight: leftShoulder.y * 100,
      rightShoulderHeight: rightShoulder.y * 100,
      headTilt,
      sittingPosition,
      handFolding,
      kneeling,
      spineAngle: spineAlignment,
      earToHipAngle,
      postureScore,
      keypointConfidence,
      // Enhanced arm and shoulder tracking
      leftArmAngle: armPosition.leftArmAngle,
      rightArmAngle: armPosition.rightArmAngle,
      armSymmetry: armPosition.armSymmetry,
      armRelaxation: armPosition.armRelaxation,
      postureType,
      // YOLOv5-inspired binary classification
      isGoodPosture: binaryClassification.isGoodPosture,
      binaryConfidence: binaryClassification.confidence,
      binaryReasoning: binaryClassification.reasoning
    };

    return postureData;
  };

  // Medically accurate posture detection functions
  
  const getDefaultPostureData = (): PostureData => ({
    forwardHeadAngle: 0,
    shoulderTilt: 0,
    neckAngle: 0,
    spineAlignment: 0,
    leftShoulderHeight: 0,
    rightShoulderHeight: 0,
    headTilt: 0,
    sittingPosition: 'unknown',
    handFolding: false,
    kneeling: false,
    spineAngle: 0,
    earToHipAngle: 0,
    postureScore: 0,
    keypointConfidence: 0,
    // Enhanced arm and shoulder tracking
    leftArmAngle: 0,
    rightArmAngle: 0,
    armSymmetry: 0,
    armRelaxation: 0,
    postureType: 'standing',
    // YOLOv5-inspired binary classification
    isGoodPosture: false,
    binaryConfidence: 0,
    binaryReasoning: []
  });

  const detectPostureType = (landmarks: any[]): 'sitting' | 'standing' => {
    const leftKnee = landmarks[25];
    const rightKnee = landmarks[26];
    const leftAnkle = landmarks[27];
    const rightAnkle = landmarks[28];
    const leftHip = landmarks[23];
    const rightHip = landmarks[24];
    const leftShoulder = landmarks[11];
    const rightShoulder = landmarks[12];

    // Enhanced detection using multiple criteria
    const isPointVisible = (point: any) => point && point.visibility > 0.5;
    
    // Method 1: Knee-ankle vs hip-knee ratio
    let sittingRatio = 0;
    if (isPointVisible(leftKnee) && isPointVisible(leftAnkle) && isPointVisible(leftHip)) {
      const leftKneeAnkleDistance = Math.abs(leftKnee.y - leftAnkle.y);
      const leftHipKneeDistance = Math.abs(leftHip.y - leftKnee.y);
      sittingRatio = leftKneeAnkleDistance / leftHipKneeDistance;
    }

    // Method 2: Overall body height ratio (shoulder to ankle)
    let heightRatio = 0;
    if (isPointVisible(leftShoulder) && isPointVisible(leftAnkle)) {
      const shoulderAnkleDistance = Math.abs(leftShoulder.y - leftAnkle.y);
      const hipAnkleDistance = Math.abs(leftHip.y - leftAnkle.y);
      heightRatio = shoulderAnkleDistance / hipAnkleDistance;
    }

    // Method 3: Hip position relative to knees
    let hipKneePosition = 0;
    if (isPointVisible(leftHip) && isPointVisible(leftKnee)) {
      hipKneePosition = leftHip.y - leftKnee.y; // Positive means hip is above knee
    }

    // Combined decision logic
    const sittingScore = 
      (sittingRatio < 0.4 ? 1 : 0) +           // Knee-ankle ratio
      (heightRatio < 1.8 ? 1 : 0) +            // Body height ratio
      (hipKneePosition > 0.1 ? 1 : 0);         // Hip above knee

    console.log('Posture detection:', {
      sittingRatio,
      heightRatio,
      hipKneePosition,
      sittingScore
    });

    return sittingScore >= 2 ? 'sitting' : 'standing';
  };

  const calculateForwardHeadAngle = (ear: any, shoulder: any, postureType: 'sitting' | 'standing'): number => {
    // Calculate horizontal displacement (forward head posture)
    const horizontalDisplacement = Math.abs(ear.x - shoulder.x);
    
    // Convert to degrees based on medical standards
    // Normal range: 0-15 degrees, concerning: 15-30 degrees, severe: >30 degrees
    let angle = horizontalDisplacement * 60; // Scale factor for pixel to degree conversion
    
    // Adjust thresholds based on posture type
    if (postureType === 'sitting') {
      // Sitting allows slightly more forward head posture
      angle = Math.min(angle, 35);
    } else {
      // Standing should be more strict
      angle = Math.min(angle, 30);
    }
    
    return Math.max(0, angle);
  };

  const calculateShoulderTilt = (leftShoulder: any, rightShoulder: any): number => {
    // Enhanced shoulder tilt calculation with better accuracy
    if (!leftShoulder || !rightShoulder || 
        leftShoulder.visibility < 0.7 || rightShoulder.visibility < 0.7) {
      return 0; // Return 0 if shoulders not clearly visible
    }

    // Calculate vertical difference between shoulders
    const verticalDifference = Math.abs(leftShoulder.y - rightShoulder.y);
    
    // Convert to degrees using more accurate scaling
    // Medical standard: <5° is normal, 5-10° is mild, >10° is significant
    const tiltAngle = verticalDifference * 50; // More accurate scale factor
    
    return Math.min(tiltAngle, 25); // Cap at 25 degrees
  };

  const calculateArmPosition = (landmarks: any[], postureType: 'sitting' | 'standing'): {
    leftArmAngle: number;
    rightArmAngle: number;
    armSymmetry: number;
    armRelaxation: number;
  } => {
    const leftShoulder = landmarks[11];
    const rightShoulder = landmarks[12];
    const leftElbow = landmarks[13];
    const rightElbow = landmarks[14];
    const leftWrist = landmarks[15];
    const rightWrist = landmarks[16];

    const isPointVisible = (point: any) => point && point.visibility > 0.6;

    // Calculate arm angles (shoulder to elbow to wrist)
    let leftArmAngle = 0;
    let rightArmAngle = 0;

    if (isPointVisible(leftShoulder) && isPointVisible(leftElbow) && isPointVisible(leftWrist)) {
      // Calculate angle at elbow
      const shoulderToElbow = {
        x: leftElbow.x - leftShoulder.x,
        y: leftElbow.y - leftShoulder.y
      };
      const elbowToWrist = {
        x: leftWrist.x - leftElbow.x,
        y: leftWrist.y - leftElbow.y
      };
      
      const dotProduct = shoulderToElbow.x * elbowToWrist.x + shoulderToElbow.y * elbowToWrist.y;
      const magnitude1 = Math.sqrt(shoulderToElbow.x ** 2 + shoulderToElbow.y ** 2);
      const magnitude2 = Math.sqrt(elbowToWrist.x ** 2 + elbowToWrist.y ** 2);
      
      if (magnitude1 > 0 && magnitude2 > 0) {
        leftArmAngle = Math.acos(Math.max(-1, Math.min(1, dotProduct / (magnitude1 * magnitude2)))) * (180 / Math.PI);
      }
    }

    if (isPointVisible(rightShoulder) && isPointVisible(rightElbow) && isPointVisible(rightWrist)) {
      // Calculate angle at elbow
      const shoulderToElbow = {
        x: rightElbow.x - rightShoulder.x,
        y: rightElbow.y - rightShoulder.y
      };
      const elbowToWrist = {
        x: rightWrist.x - rightElbow.x,
        y: rightWrist.y - rightElbow.y
      };
      
      const dotProduct = shoulderToElbow.x * elbowToWrist.x + shoulderToElbow.y * elbowToWrist.y;
      const magnitude1 = Math.sqrt(shoulderToElbow.x ** 2 + shoulderToElbow.y ** 2);
      const magnitude2 = Math.sqrt(elbowToWrist.x ** 2 + elbowToWrist.y ** 2);
      
      if (magnitude1 > 0 && magnitude2 > 0) {
        rightArmAngle = Math.acos(Math.max(-1, Math.min(1, dotProduct / (magnitude1 * magnitude2)))) * (180 / Math.PI);
      }
    }

    // Calculate arm symmetry
    const armSymmetry = Math.abs(leftArmAngle - rightArmAngle);

    // Calculate arm relaxation (ideal angle is around 90-120 degrees for relaxed position)
    const idealAngle = postureType === 'sitting' ? 110 : 120;
    const leftRelaxation = Math.abs(leftArmAngle - idealAngle);
    const rightRelaxation = Math.abs(rightArmAngle - idealAngle);
    const armRelaxation = (leftRelaxation + rightRelaxation) / 2;

    return {
      leftArmAngle,
      rightArmAngle,
      armSymmetry,
      armRelaxation
    };
  };

  const calculateSpineAlignment = (shoulder: any, hip: any, postureType: 'sitting' | 'standing'): number => {
    // Calculate spine angle from vertical
    const horizontalDisplacement = Math.abs(shoulder.x - hip.x);
    const verticalDistance = Math.abs(shoulder.y - hip.y);
    
    // Calculate angle from vertical (0° = perfectly straight)
    const spineAngle = Math.atan(horizontalDisplacement / verticalDistance) * (180 / Math.PI);
    
    // Convert to alignment percentage (0-100%)
    let alignment = Math.max(0, 100 - (spineAngle * 2));
    
    // Adjust for posture type
    if (postureType === 'sitting') {
      // Sitting allows slightly more lateral deviation
      alignment = Math.max(0, 100 - (spineAngle * 1.5));
    }
    
    return Math.min(100, alignment);
  };

  const calculateHeadTilt = (leftEye: any, rightEye: any): number => {
    // Calculate head tilt from eye level
    const eyeLevelDifference = Math.abs(leftEye.y - rightEye.y);
    
    // Convert to degrees (medical standard: <5° is normal)
    const tiltAngle = eyeLevelDifference * 30;
    
    return Math.min(tiltAngle, 15);
  };

  const calculatePelvicTilt = (leftHip: any, rightHip: any, leftKnee: any, rightKnee: any, postureType: 'sitting' | 'standing'): number => {
    if (postureType === 'sitting') {
      // For sitting, calculate pelvic tilt from hip to knee angle
      const leftHipKneeAngle = Math.abs(Math.atan2(leftKnee.y - leftHip.y, leftKnee.x - leftHip.x) * (180 / Math.PI));
      const rightHipKneeAngle = Math.abs(Math.atan2(rightKnee.y - rightHip.y, rightKnee.x - rightHip.x) * (180 / Math.PI));
      const avgHipKneeAngle = (leftHipKneeAngle + rightHipKneeAngle) / 2;
      
      // Normal sitting angle is around 90°, deviation indicates pelvic tilt
      return Math.abs(90 - avgHipKneeAngle);
    } else {
      // For standing, calculate from hip level difference
      const hipLevelDifference = Math.abs(leftHip.y - rightHip.y);
      return hipLevelDifference * 30; // Convert to degrees
    }
  };

  const classifySittingPosition = (ear: any, shoulder: any, hip: any, postureType: 'sitting' | 'standing'): 'straight' | 'hunchback' | 'reclined' | 'unknown' => {
    if (postureType === 'standing') {
      return 'straight'; // Default for standing
    }

    // Calculate forward head posture (hunchback indicator)
    const forwardHeadDisplacement = Math.abs(ear.x - shoulder.x);
    
    // Calculate spine angle (reclined indicator)
    const spineAngle = Math.abs(Math.atan2(shoulder.x - hip.x, shoulder.y - hip.y) * (180 / Math.PI));
    
    // Medical thresholds for sitting posture classification
    if (forwardHeadDisplacement > 0.08) {
      return 'hunchback';
    } else if (spineAngle > 15) {
      return 'reclined';
    } else {
    return 'straight';
    }
  };

  const detectHandFolding = (landmarks: any[]): boolean => {
    const leftWrist = landmarks[15];
    const rightWrist = landmarks[16];
    const leftElbow = landmarks[13];
    const rightElbow = landmarks[14];
    
    const distance = Math.sqrt(
      Math.pow(leftWrist.x - rightWrist.x, 2) + Math.pow(leftWrist.y - rightWrist.y, 2)
    );
    
    return distance < 0.1;
  };

  const detectKneeling = (landmarks: any[]): boolean => {
    const leftKnee = landmarks[25];
    const rightKnee = landmarks[26];
    const leftAnkle = landmarks[27];
    const rightAnkle = landmarks[28];
    
    const leftKneeHeight = leftKnee.y;
    const rightKneeHeight = rightKnee.y;
    const leftAnkleHeight = leftAnkle.y;
    const rightAnkleHeight = rightAnkle.y;
    
    return (leftKneeHeight > leftAnkleHeight && rightKneeHeight > rightAnkleHeight);
  };

  const calculateEarToHipAngle = (ear: any, leftHip: any, rightHip: any): number => {
    const hipMidpoint = { x: (leftHip.x + rightHip.x) / 2, y: (leftHip.y + rightHip.y) / 2 };
    return Math.abs(Math.atan2(ear.x - hipMidpoint.x, ear.y - hipMidpoint.y)) * 180 / Math.PI;
  };

  const calculateSimpleSittingScore = (
    forwardHeadAngle: number,
    shoulderTilt: number
  ): number => {
    // Simple formula for desktop sitting: Only Head Angle + Shoulder Tilt
    let score = 100;
    
    console.log('Simple sitting calculation:', {
      forwardHeadAngle,
      shoulderTilt,
      initialScore: score
    });
    
    // Forward head posture (70% weight for desk sitting - most critical)
    if (forwardHeadAngle > 5) {
      const headPenalty = (forwardHeadAngle - 5) * 8; // 8 points per degree over 5
      score -= headPenalty;
      console.log('Head penalty:', headPenalty);
    }
    if (forwardHeadAngle > 15) {
      score -= 20; // Additional severe penalty
      console.log('Additional head penalty: -20');
    }
    
    // Shoulder tilt (30% weight for desk sitting)
    if (shoulderTilt > 2) {
      const shoulderPenalty = (shoulderTilt - 2) * 6; // 6 points per degree over 2
      score -= shoulderPenalty;
      console.log('Shoulder penalty:', shoulderPenalty);
    }
    if (shoulderTilt > 8) {
      score -= 15; // Additional severe penalty
      console.log('Additional shoulder penalty: -15');
    }
    
    const finalScore = Math.max(0, Math.min(100, Math.round(score)));
    console.log('Final sitting score:', finalScore);
    
    return finalScore;
  };

  const calculateStandingPostureScore = (
    forwardHeadAngle: number,
    shoulderTilt: number,
    spineAlignment: number,
    headTilt: number,
    armSymmetry: number,
    armRelaxation: number
  ): number => {
    // Specialized scoring system for standing posture
    let score = 100;
    
    // Forward head posture (25% weight for standing)
    if (forwardHeadAngle > 8) {
      score -= (forwardHeadAngle - 8) * 5; // Very severe penalty for forward head
    }
    if (forwardHeadAngle > 15) {
      score -= 25; // Additional penalty for severe forward head
    }
    
    // Shoulder asymmetry (25% weight)
    if (shoulderTilt > 2) {
      score -= (shoulderTilt - 2) * 4;
    }
    if (shoulderTilt > 6) {
      score -= 20; // Additional penalty for significant shoulder tilt
    }
    
    // Spine alignment (30% weight) - very strict for standing
    if (spineAlignment < 95) {
      score -= (95 - spineAlignment) * 1.5;
    }
    if (spineAlignment < 80) {
      score -= 30; // Additional penalty for poor spine alignment
    }
    
    // Arm symmetry (10% weight for standing)
    if (armSymmetry > 6) {
      score -= (armSymmetry - 6) * 2.5;
    }
    
    // Arm relaxation (5% weight for standing)
    if (armRelaxation > 15) {
      score -= (armRelaxation - 15) * 1.5;
    }
    
    // Head tilt (5% weight)
    if (headTilt > 2) {
      score -= (headTilt - 2) * 3;
    }
    
    return Math.max(0, Math.min(100, Math.round(score)));
  };

  // YOLOv5-inspired binary posture classification
  const classifyPostureBinary = (postureData: PostureData): {
    isGoodPosture: boolean;
    confidence: number;
    reasoning: string[];
  } => {
    const reasoning: string[] = [];
    let goodFactors = 0;
    let totalFactors = 0;

    // Posture-specific thresholds - simplified for desk sitting
    const isSitting = postureData.postureType === 'sitting';
    
    if (isSitting) {
      // Simple binary classification for sitting: Only head and shoulder
      totalFactors = 2;
      
      // Head posture (most critical for desk work)
      if (postureData.forwardHeadAngle <= 5) {
        goodFactors += 1;
        reasoning.push("✓ Head position is good");
      } else {
        reasoning.push(`✗ Forward head posture detected (${postureData.forwardHeadAngle.toFixed(1)}°)`);
      }
      
      // Shoulder alignment
      if (postureData.shoulderTilt <= 2) {
        goodFactors += 1;
        reasoning.push("✓ Shoulders are level");
      } else {
        reasoning.push(`✗ Shoulder asymmetry detected (${postureData.shoulderTilt.toFixed(1)}°)`);
      }
      
      const confidence = (goodFactors / totalFactors) * 100;
      const isGoodPosture = confidence >= 75 && postureData.postureScore >= 70;
      
      return {
        isGoodPosture,
        confidence,
        reasoning
      };
    }
    
    // Full analysis for standing position
    const headThreshold = 8;
    const shoulderThreshold = 2;
    const spineThreshold = 95;
    const armThreshold = 6;

    // Forward head posture check (most critical factor)
    totalFactors += 2; // Double weight for head posture
    if (postureData.forwardHeadAngle <= headThreshold) {
      goodFactors += 2;
      reasoning.push("✓ Head position is good");
    } else {
      reasoning.push(`✗ Forward head posture detected (${postureData.forwardHeadAngle.toFixed(1)}°)`);
    }

    // Shoulder alignment check
    totalFactors++;
    if (postureData.shoulderTilt <= shoulderThreshold) {
      goodFactors++;
      reasoning.push("✓ Shoulders are level");
    } else {
      reasoning.push(`✗ Shoulder asymmetry detected (${postureData.shoulderTilt.toFixed(1)}°)`);
    }

    // Spine alignment check (critical for posture)
    totalFactors += 2; // Double weight for spine alignment
    if (postureData.spineAlignment >= spineThreshold) {
      goodFactors += 2;
      reasoning.push("✓ Spine is well aligned");
    } else {
      reasoning.push(`✗ Spine misalignment detected (${postureData.spineAlignment.toFixed(1)}%)`);
    }

    // Arm symmetry check
    totalFactors++;
    if (postureData.armSymmetry <= armThreshold) {
      goodFactors++;
      reasoning.push("✓ Arms are symmetrical");
    } else {
      reasoning.push(`✗ Arm asymmetry detected (${postureData.armSymmetry.toFixed(1)}°)`);
    }

    // Head tilt check
    totalFactors++;
    const headTiltThreshold = 2;
    if (postureData.headTilt <= headTiltThreshold) {
      goodFactors++;
      reasoning.push("✓ Head is level");
    } else {
      reasoning.push(`✗ Head tilt detected (${postureData.headTilt.toFixed(1)}°)`);
    }

    const confidence = (goodFactors / totalFactors) * 100;
    // Higher threshold for good posture classification
    const isGoodPosture = confidence >= 75 && postureData.postureScore >= 70;

    return {
      isGoodPosture,
      confidence,
      reasoning
    };
  };

  const calculateKeypointConfidence = (landmarks: any[]): number => {
    const totalConfidence = landmarks.reduce((sum, landmark) => sum + (landmark.visibility || 0), 0);
    return (totalConfidence / landmarks.length) * 100;
  };


  const generatePostureCorrections = (posture: PostureData): PostureCorrection[] => {
    const corrections: PostureCorrection[] = [];

    // Adjust thresholds based on posture type
    const headThreshold = posture.postureType === 'sitting' ? 5 : 15;
    const shoulderThreshold = posture.postureType === 'sitting' ? 2 : 10;
    
    if (posture.forwardHeadAngle > headThreshold + 10) {
      corrections.push({
        type: 'error',
        message: 'Forward head posture detected',
        instruction: 'Pull your head back and align your ears over your shoulders'
      });
    } else if (posture.forwardHeadAngle > headThreshold) {
      corrections.push({
        type: 'warning',
        message: 'Slight forward head posture',
        instruction: 'Gently pull your head back to improve alignment'
      });
    }

    if (posture.shoulderTilt > shoulderThreshold + 6) {
      corrections.push({
        type: 'error',
        message: 'Significant shoulder asymmetry detected',
        instruction: 'Focus on keeping both shoulders level'
      });
    } else if (posture.shoulderTilt > shoulderThreshold) {
      corrections.push({
        type: 'warning',
        message: 'Uneven shoulders detected',
        instruction: 'Relax your shoulders and try to level them'
      });
    }

    if (posture.spineAlignment > 15) {
      corrections.push({
        type: 'error',
        message: 'Spine misalignment detected',
        instruction: 'Sit up straight and align your spine'
      });
    }

    if (posture.sittingPosition === 'hunchback') {
      corrections.push({
        type: 'error',
        message: 'Hunched posture detected',
        instruction: 'Straighten your back and pull your shoulders back'
      });
    } else if (posture.sittingPosition === 'reclined') {
      corrections.push({
        type: 'warning',
        message: 'Reclined posture detected',
        instruction: 'Sit up more upright for better posture'
      });
    }

    if (posture.handFolding) {
      corrections.push({
        type: 'warning',
        message: 'Hands folded/crossed',
        instruction: 'Keep your hands relaxed at your sides'
      });
    }

    if (posture.kneeling) {
      corrections.push({
        type: 'warning',
        message: 'Kneeling position detected',
        instruction: 'Sit normally with feet flat on the ground'
      });
    }

    // Arm and shoulder specific corrections
    if (posture.armSymmetry > 20) {
      corrections.push({
        type: 'error',
        message: 'Significant arm asymmetry detected',
        instruction: 'Try to keep both arms in similar positions. This may indicate muscle imbalance or postural compensation.'
      });
    } else if (posture.armSymmetry > 10) {
      corrections.push({
        type: 'warning',
        message: 'Mild arm asymmetry detected',
        instruction: 'Adjust your arm positions to be more symmetrical. Check if you\'re leaning to one side.'
      });
    }

    if (posture.armRelaxation > 30) {
      corrections.push({
        type: 'warning',
        message: 'Arms in tense position',
        instruction: `Relax your arms. ${posture.postureType === 'sitting' ? 'For sitting, arms should be at 90-120° angles.' : 'For standing, arms should hang naturally at your sides.'}`
      });
    }

    // Posture type specific recommendations
    if (posture.postureType === 'sitting') {
      if (posture.leftArmAngle < 90 || posture.rightArmAngle < 90) {
        corrections.push({
          type: 'warning',
          message: 'Arms too close to body',
          instruction: 'Keep your arms at comfortable angles (90-120°) to prevent shoulder tension.'
        });
      }
    } else if (posture.postureType === 'standing') {
      if (posture.leftArmAngle > 150 || posture.rightArmAngle > 150) {
        corrections.push({
          type: 'warning',
          message: 'Arms raised too high',
          instruction: 'Lower your arms to a more natural position to reduce shoulder strain.'
        });
      }
    }

    if (posture.postureScore < 60) {
      corrections.push({
        type: 'error',
        message: 'Overall posture needs improvement',
        instruction: 'Focus on maintaining a straight back, aligned head, and balanced arm positions'
      });
    } else if (posture.postureScore < 80) {
      corrections.push({
        type: 'warning',
        message: 'Good posture with room for improvement',
        instruction: 'Continue working on maintaining proper alignment and arm positioning'
      });
    } else {
      corrections.push({
        type: 'success',
        message: 'Excellent posture!',
        instruction: 'Keep up the great work maintaining good posture and balanced arm positions'
      });
    }

    if (posture.keypointConfidence < 60) {
      corrections.push({
        type: 'warning',
        message: 'Low detection confidence',
        instruction: 'Ensure you are fully visible in the camera frame'
      });
    }

    return corrections;
  };

  const startCamera = async () => {
    // Check if subject data is available
    if (!subjectData || !isSubjectDataComplete(subjectData)) {
      toast.error("Please complete subject details before starting analysis");
      setShowSubjectDetails(true);
      return;
    }

    if (!isMediaPipeLoaded) {
      toast.error("Pose detection not ready yet. Please wait a moment and try again.");
      return;
    }

    try {
      console.log('Requesting camera access...');
      toast.info("Requesting camera permission...");
      
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { 
          width: { ideal: 720, min: 480 }, // Portrait-oriented width
          height: { ideal: 1280, min: 640 }, // Portrait-oriented height
          frameRate: { ideal: 30, min: 15 }, // Higher frame rate for smoother tracking
          facingMode: 'user', // Use front camera if available
          aspectRatio: { ideal: 9/16 } // Portrait aspect ratio for better posture detection
        }
      });

      console.log('Camera stream obtained:', stream);

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        streamRef.current = stream;
        
        // Wait for video to be ready
        videoRef.current.onloadedmetadata = () => {
          console.log('Video metadata loaded');
          
          const camera = new MediaPipeCamera(videoRef.current!, {
            onFrame: async () => {
              if (poseRef.current && videoRef.current) {
                await poseRef.current.send({ image: videoRef.current });
              }
            },
            width: 720, // Portrait-oriented width for better posture detection
            height: 1280 // Portrait-oriented height for full body capture
          });

          cameraRef.current = camera;
          camera.start();
          setIsAnalyzing(true);
          startTimeRef.current = Date.now();
          ensureNotificationPermission();

          // Start session timer
          intervalRef.current = setInterval(() => {
            setSessionDuration(Math.floor((Date.now() - startTimeRef.current) / 1000));
          }, 1000);

          toast.success("Posture analysis started successfully!");
        };
      }
    } catch (error) {
      console.error('Error starting camera:', error);
      
      let errorMessage = "Failed to start camera";
      if (error instanceof Error) {
        if (error.name === 'NotAllowedError') {
          errorMessage = "Camera permission denied. Please allow camera access and try again.";
        } else if (error.name === 'NotFoundError') {
          errorMessage = "No camera found. Please connect a camera and try again.";
        } else if (error.name === 'NotReadableError') {
          errorMessage = "Camera is being used by another application. Please close other apps and try again.";
        }
      }
      
      toast.error(errorMessage);
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (cameraRef.current) {
      cameraRef.current.stop();
      cameraRef.current = null;
    }
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    setIsAnalyzing(false);
    setSessionDuration(0);
    lowPostureStartRef.current = null;
    lowPostureNotifiedRef.current = false;
  };

  const startRecording = () => {
    console.log('Starting recording...');
    
    // Check if camera is active
    if (!isAnalyzing) {
      toast.error("Please start the camera analysis first before recording.");
      return;
    }
    
    setIsRecording(true);
    setRecordingStartTime(Date.now());
    setRecordedSessionData([]); // Clear previous data
    isRecordingRef.current = true;
    console.log('Recording started, isRecordingRef:', isRecordingRef.current);
    toast.success("Recording started");
  };

  const stopRecording = () => {
    console.log('Stopping recording...');
    setIsRecording(false);
    isRecordingRef.current = false;
    const recordingDuration = Date.now() - recordingStartTime;
    setSessionDuration(recordingDuration);
    console.log(`Recording stopped. Duration: ${Math.round(recordingDuration / 1000)}s`);
    console.log('Final recorded data points:', recordedSessionData.length);
    toast.success(`Recording stopped. Duration: ${Math.round(recordingDuration / 1000)}s`);
  };

  const saveSession = async () => {
    if (recordedSessionData.length === 0) {
      toast.error("No recording data to save. Please record a session first.");
      return;
    }

    try {
      console.log("Starting save session with data points:", recordedSessionData.length);
      console.log("Raw recorded session data:", recordedSessionData);
      
      // Calculate average values from recorded data
      const avgPosture = calculateAveragePosture(recordedSessionData);
      const recordingDuration = sessionDuration || (Date.now() - recordingStartTime);
      
      console.log("Average posture data:", avgPosture);
      console.log("Recording duration:", recordingDuration);
      console.log("About to send to analyzePosture mutation:", {
        forwardHeadAngle: avgPosture.forwardHeadAngle,
        shoulderTilt: avgPosture.shoulderTilt,
        neckAngle: avgPosture.neckAngle,
        spineAlignment: avgPosture.spineAlignment,
        sittingPosition: avgPosture.sittingPosition,
        handFolding: avgPosture.handFolding,
        kneeling: avgPosture.kneeling,
        postureScore: avgPosture.postureScore,
        keypointConfidence: avgPosture.keypointConfidence
      });

      await analyzePosture({
        forwardHeadAngle: avgPosture.forwardHeadAngle,
        shoulderTilt: avgPosture.shoulderTilt,
        neckAngle: avgPosture.neckAngle,
        spineAlignment: avgPosture.spineAlignment,
        sittingPosition: avgPosture.sittingPosition,
        handFolding: avgPosture.handFolding,
        kneeling: avgPosture.kneeling,
        spineAngle: avgPosture.spineAngle,
        earToHipAngle: avgPosture.earToHipAngle,
        postureScore: avgPosture.postureScore,
        keypointConfidence: avgPosture.keypointConfidence,
        duration: recordingDuration,
        rawData: JSON.stringify(recordedSessionData), // Save complete session data
        dataPoints: recordedSessionData.length
      });
      
      toast.success(`Session saved successfully! ${recordedSessionData.length} data points recorded.`);
      
      // Reset recording state
      setRecordedSessionData([]);
      setIsRecording(false);
      setSessionDuration(0);
      isRecordingRef.current = false;
    } catch (error) {
      console.error('Error saving session:', error);
      console.error('Error details:', {
        message: error instanceof Error ? error.message : 'Unknown error',
        stack: error instanceof Error ? error.stack : undefined,
        name: error instanceof Error ? error.name : 'Unknown'
      });
      toast.error(`Failed to save session: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  };

  const calculateAveragePosture = (data: PostureData[]): PostureData => {
    if (data.length === 0) return {} as PostureData;

    const avg = data.reduce((acc, curr) => ({
      forwardHeadAngle: acc.forwardHeadAngle + curr.forwardHeadAngle,
      shoulderTilt: acc.shoulderTilt + curr.shoulderTilt,
      neckAngle: acc.neckAngle + curr.neckAngle,
      spineAlignment: acc.spineAlignment + curr.spineAlignment,
      leftShoulderHeight: acc.leftShoulderHeight + curr.leftShoulderHeight,
      rightShoulderHeight: acc.rightShoulderHeight + curr.rightShoulderHeight,
      headTilt: acc.headTilt + curr.headTilt,
      spineAngle: acc.spineAngle + curr.spineAngle,
      earToHipAngle: acc.earToHipAngle + curr.earToHipAngle,
      postureScore: acc.postureScore + curr.postureScore,
      keypointConfidence: acc.keypointConfidence + curr.keypointConfidence,
      handFolding: acc.handFolding || curr.handFolding,
      kneeling: acc.kneeling || curr.kneeling,
      sittingPosition: curr.sittingPosition, // Use most recent position
      // Enhanced arm and shoulder tracking
      leftArmAngle: acc.leftArmAngle + curr.leftArmAngle,
      rightArmAngle: acc.rightArmAngle + curr.rightArmAngle,
      armSymmetry: acc.armSymmetry + curr.armSymmetry,
      armRelaxation: acc.armRelaxation + curr.armRelaxation,
      postureType: curr.postureType, // Use most recent posture type
      // YOLOv5-inspired binary classification
      isGoodPosture: curr.isGoodPosture, // Use most recent classification
      binaryConfidence: acc.binaryConfidence + curr.binaryConfidence,
      binaryReasoning: curr.binaryReasoning // Use most recent reasoning
    }), {
      forwardHeadAngle: 0,
      shoulderTilt: 0,
      neckAngle: 0,
      spineAlignment: 0,
      leftShoulderHeight: 0,
      rightShoulderHeight: 0,
      headTilt: 0,
      spineAngle: 0,
      earToHipAngle: 0,
      postureScore: 0,
      keypointConfidence: 0,
      handFolding: false,
      kneeling: false,
      sittingPosition: 'unknown' as const,
      // Enhanced arm and shoulder tracking
      leftArmAngle: 0,
      rightArmAngle: 0,
      armSymmetry: 0,
      armRelaxation: 0,
      postureType: 'standing' as const,
      // YOLOv5-inspired binary classification
      isGoodPosture: false,
      binaryConfidence: 0,
      binaryReasoning: []
    });

    const count = data.length;
    return {
      forwardHeadAngle: avg.forwardHeadAngle / count,
      shoulderTilt: avg.shoulderTilt / count,
      neckAngle: avg.neckAngle / count,
      spineAlignment: avg.spineAlignment / count,
      leftShoulderHeight: avg.leftShoulderHeight / count,
      rightShoulderHeight: avg.rightShoulderHeight / count,
      headTilt: avg.headTilt / count,
      spineAngle: avg.spineAngle / count,
      earToHipAngle: avg.earToHipAngle / count,
      postureScore: avg.postureScore / count,
      keypointConfidence: avg.keypointConfidence / count,
      handFolding: avg.handFolding,
      kneeling: avg.kneeling,
      sittingPosition: avg.sittingPosition,
      // Enhanced arm and shoulder tracking
      leftArmAngle: avg.leftArmAngle / count,
      rightArmAngle: avg.rightArmAngle / count,
      armSymmetry: avg.armSymmetry / count,
      armRelaxation: avg.armRelaxation / count,
      postureType: avg.postureType,
      // YOLOv5-inspired binary classification
      isGoodPosture: avg.isGoodPosture,
      binaryConfidence: avg.binaryConfidence / count,
      binaryReasoning: avg.binaryReasoning
    };
  };

  const getPostureColor = (value: number, type: string): string => {
    switch (type) {
      case 'forwardHead':
        return value < 15 ? 'text-success-light' : value < 25 ? 'text-warning-light' : 'text-error-light';
      case 'shoulderTilt':
        return value < 5 ? 'text-success-light' : value < 10 ? 'text-warning-light' : 'text-error-light';
      case 'spineAlignment':
        return value < 5 ? 'text-success-light' : value < 10 ? 'text-warning-light' : 'text-error-light';
      case 'headTilt':
        return value < 5 ? 'text-success-light' : value < 10 ? 'text-warning-light' : 'text-error-light';
      default:
        return 'text-secondary-light';
    }
  };

  // Remove the early return - always show the full UI

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="max-w-7xl mx-auto space-y-6"
    >
      {/* Header */}
      <motion.div variants={itemVariants} className="space-y-1">
        <h2 className="text-2xl font-bold text-theme-text">
          Posture Monitor
        </h2>
        <p className="text-sm text-theme-text-secondary">
          Real-time biomechanical analysis with MediaPipe pose detection
        </p>
      </motion.div>

      {/* Subject Details Section */}
      {showSubjectDetails && (
        <motion.div variants={itemVariants}>
          <div className="p-5 rounded-xl border border-[var(--border-accent)] bg-theme-secondary/60 backdrop-blur-sm transition-colors duration-200">
            <div className="flex items-start gap-4">
              <div className="w-10 h-10 rounded-lg bg-[#38bdf8]/20 flex items-center justify-center flex-shrink-0">
                <User className="h-5 w-5 text-[#38bdf8]" />
              </div>
              <div className="flex-1">
                <h3 className="font-semibold text-theme-text mb-2">Subject Information Required</h3>
                <p className="text-sm text-theme-text-secondary mb-3">
                  To provide accurate posture analysis, we need your basic information for personalized recommendations.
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
          toast.success("Subject details saved! You can now start analysis.");
        }}
        initialData={subjectData || undefined}
        compact={!showSubjectDetails}
      />

      {/* Layout: Camera dominant (larger), Metrics sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Camera - Takes 7/12 on large screens, visually central */}
        <motion.div variants={itemVariants} className="lg:col-span-7 flex flex-col h-full transition-all duration-300">
          <div className="rounded-xl border border-theme-border/60 bg-theme-secondary/40 overflow-hidden flex flex-col flex-1 h-full transition-colors duration-200">
            <div className="flex items-center justify-between px-4 py-3 border-b border-theme-border/60">
              <span className="text-sm font-medium text-theme-text flex items-center gap-2">
                <Video className="h-4 w-4 text-[#38bdf8]" />
                Live Camera Feed
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setVideoPlayerSize('full')}
                className="text-theme-text-secondary hover:text-theme-text hover:bg-theme-tertiary transition-colors duration-200"
              >
                <Maximize2 className="h-4 w-4" />
              </Button>
            </div>
            <div className="relative bg-black rounded-b-xl overflow-hidden flex-1 min-h-[400px] h-full">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="absolute inset-0 w-full h-full object-contain"
                  style={{ transform: 'scaleX(-1)' }}
                />
                <canvas
                  ref={canvasRef}
                  width={720}
                  height={1280}
                  className="absolute top-0 left-0 w-full h-full object-contain"
                  style={{ transform: 'scaleX(-1)' }}
                />
                
                <AnimatePresence>
                  {!isAnalyzing && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="absolute inset-0 flex items-center justify-center bg-black/90"
                    >
                      <Button
                        onClick={startCamera}
                        className="bg-[#38bdf8] hover:bg-[#38bdf8]/90 text-[#0d1117] border-0"
                        size="lg"
                        disabled={!isMediaPipeLoaded}
                      >
                        {!isMediaPipeLoaded ? (
                          <>
                            <motion.div
                              animate={{ rotate: 360 }}
                              transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                              className="w-5 h-5 border-2 border-white border-t-transparent rounded-full mr-2"
                            />
                            Loading AI...
                          </>
                        ) : (
                          <>
                            <Play className="h-5 w-5 mr-2" />
                            Start Analysis
                          </>
                        )}
                      </Button>
                    </motion.div>
                  )}
                </AnimatePresence>

                {isAnalyzing && (
                  <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="absolute top-4 right-4 flex flex-col gap-2"
                  >
                    <div className="flex gap-2">
                      {!isRecording ? (
                        <Button
                          onClick={startRecording}
                          size="sm"
                          className="bg-red-500/90 hover:bg-red-500 text-white border-0"
                        >
                          <div className="w-2 h-2 bg-white rounded-full mr-2 animate-pulse"></div>
                          Record
                        </Button>
                      ) : (
                        <Button
                          onClick={stopRecording}
                          size="sm"
                          className="bg-amber-500/90 hover:bg-amber-500 text-[#0d1117] border-0"
                        >
                          <Square className="h-3 w-3 mr-2" />
                          Stop
                        </Button>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <Button
                        onClick={saveSession}
                        size="sm"
                        disabled={recordedSessionData.length === 0}
                        className="bg-emerald-500/90 hover:bg-emerald-500 text-white border-0 disabled:opacity-50"
                      >
                        Save ({recordedSessionData.length})
                      </Button>
                      <Button
                        onClick={stopCamera}
                        size="sm"
                        className="bg-red-500/90 hover:bg-red-500 text-white border-0"
                      >
                        <Square className="h-4 w-4 mr-2" />
                        Stop
                      </Button>
                    </div>

                    {/* Recording Status */}
                    {isRecording && (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="bg-red-500/90 text-white px-3 py-1.5 rounded-lg text-xs font-medium flex items-center space-x-2 shadow-lg"
                      >
                        <div className="w-2 h-2 bg-white rounded-full animate-pulse" />
                        <span>RECORDING</span>
                      </motion.div>
                    )}

                    {currentPosture && (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className={cn(
                          "px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2",
                          currentPosture.isGoodPosture ? 'bg-emerald-500/90 text-white' : 'bg-red-500/90 text-white'
                        )}
                      >
                        <div className={cn(
                          "w-2 h-2 rounded-full",
                          currentPosture.isGoodPosture ? 'bg-white' : 'bg-white animate-pulse'
                        )} />
                        <span>
                          {currentPosture.isGoodPosture ? 'GOOD POSTURE' : 'BAD POSTURE'} 
                          <span className="ml-1 opacity-75">
                            ({currentPosture.binaryConfidence.toFixed(0)}%)
                          </span>
                        </span>
                      </motion.div>
                    )}

                    {currentPosture && (
                      <motion.div
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className={cn(
                          "px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2",
                          currentPosture.keypointConfidence > 85 ? 'bg-[#38bdf8]/90 text-white' :
                          currentPosture.keypointConfidence > 70 ? 'bg-amber-500/90 text-white' :
                          'bg-red-500/90 text-white'
                        )}
                      >
                        <div className={cn(
                          "w-2 h-2 rounded-full",
                          currentPosture.keypointConfidence > 85 ? 'bg-white' :
                          currentPosture.keypointConfidence > 70 ? 'bg-white animate-pulse' :
                          'bg-white animate-pulse'
                        )} />
                        <span>
                          {currentPosture.keypointConfidence > 85 ? 'EXCELLENT TRACKING' :
                           currentPosture.keypointConfidence > 70 ? 'GOOD TRACKING' :
                           currentPosture.keypointConfidence > 50 ? 'FAIR TRACKING' : 'POOR TRACKING'}
                        </span>
                      </motion.div>
                    )}
                  </motion.div>
                )}
              </div>
            </div>
        </motion.div>

        {/* Right - Real-time Biomechanical Metrics */}
        <div className="lg:col-span-5 space-y-4">
          <motion.div variants={itemVariants} className="p-4 rounded-xl border border-theme-border/60 bg-theme-secondary/40 backdrop-blur-sm transition-colors duration-200">
            <h3 className="text-xs font-semibold text-theme-text-secondary uppercase tracking-wider mb-4 flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#38bdf8]" />
              Real-time Metrics
            </h3>
            <AnimatePresence>
              {currentPosture ? (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="space-y-2"
                >
                  {[
                    { label: 'Posture Score', value: `${currentPosture.postureScore}/100`, status: currentPosture.postureScore > 80 ? 'good' : currentPosture.postureScore > 60 ? 'warn' : 'poor' },
                    { label: 'Neck Angle', value: `${currentPosture.forwardHeadAngle.toFixed(1)}°`, status: currentPosture.forwardHeadAngle < 15 ? 'good' : currentPosture.forwardHeadAngle < 25 ? 'warn' : 'poor' },
                    { label: 'Shoulder Tilt', value: `${currentPosture.shoulderTilt.toFixed(1)}°`, status: currentPosture.shoulderTilt < 5 ? 'good' : currentPosture.shoulderTilt < 10 ? 'warn' : 'poor' },
                    { label: 'Spine Alignment', value: `${currentPosture.spineAlignment.toFixed(0)}%`, status: currentPosture.spineAlignment > 90 ? 'good' : currentPosture.spineAlignment > 75 ? 'warn' : 'poor' },
                    { label: 'Arm Symmetry', value: `${currentPosture.armSymmetry.toFixed(1)}°`, status: currentPosture.armSymmetry < 10 ? 'good' : currentPosture.armSymmetry < 20 ? 'warn' : 'poor' },
                    { label: 'Classification', value: currentPosture.sittingPosition, status: currentPosture.sittingPosition === 'straight' ? 'good' : currentPosture.sittingPosition === 'hunchback' ? 'poor' : 'warn' },
                  ].map((m, i) => (
                    <motion.div
                      key={m.label}
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: i * 0.03 }}
                      className="flex items-center justify-between py-2.5 px-3 rounded-lg bg-theme-tertiary/50 border border-theme-border/40 transition-colors duration-200"
                    >
                      <span className="text-xs text-theme-text-secondary">{m.label}</span>
                      <span className={cn(
                        "text-sm font-semibold tabular-nums",
                        m.status === 'good' && 'text-emerald-400',
                        m.status === 'warn' && 'text-amber-400',
                        m.status === 'poor' && 'text-red-400'
                      )}>
                        {typeof m.value === 'string' ? m.value : m.value}
                      </span>
                    </motion.div>
                  ))}
                  {isAnalyzing && (
                    <div className="flex items-center justify-between py-2.5 px-3 rounded-lg bg-theme-tertiary/30 mt-2">
                      <span className="text-xs text-theme-text-secondary">Session</span>
                      <span className="text-sm font-medium text-[#38bdf8]">
                        {Math.floor(sessionDuration / 60)}:{(sessionDuration % 60).toString().padStart(2, '0')}
                      </span>
                    </div>
                  )}
                </motion.div>
              ) : (
                <div className="text-center py-8">
                  <div className="w-12 h-12 bg-theme-tertiary rounded-full flex items-center justify-center mb-4 mx-auto">
                    <Camera className="w-6 h-6 text-theme-text-muted" />
                  </div>
                  <p className="text-sm text-theme-text-secondary">Start camera to see metrics</p>
                </div>
              )}
            </AnimatePresence>
          </motion.div>

          {/* AI Posture Insights Panel */}
          <motion.div variants={itemVariants} className="p-4 rounded-xl border border-theme-border/60 bg-theme-secondary/40 backdrop-blur-sm transition-colors duration-200">
            <h3 className="text-xs font-semibold text-theme-text-secondary uppercase tracking-wider mb-4 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-[#38bdf8]" />
              AI Posture Insights
            </h3>
            <AnimatePresence>
              {currentPosture ? (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="space-y-3"
                >
                  <div className={cn(
                    "p-3 rounded-lg border-l-4",
                    currentPosture.isGoodPosture ? 'bg-emerald-500/10 border-emerald-500' : 'bg-red-500/10 border-red-500'
                  )}>
                    <p className={cn(
                      "text-sm font-medium",
                      currentPosture.isGoodPosture ? 'text-emerald-400' : 'text-red-400'
                    )}>
                      {currentPosture.isGoodPosture ? '✓ Good posture detected' : '✗ Posture needs adjustment'}
                    </p>
                    <p className="text-xs text-theme-text-secondary mt-1">
                      {currentPosture.binaryConfidence.toFixed(0)}% confidence
                    </p>
                  </div>
                  <div className="space-y-2 max-h-32 overflow-y-auto">
                    {currentPosture.binaryReasoning.map((reason, i) => (
                      <div key={i} className="flex items-start gap-2 text-xs">
                        <span className={cn(
                          "flex-shrink-0",
                          reason.startsWith('✓') ? 'text-emerald-400' : 'text-red-400'
                        )}>
                          {reason.startsWith('✓') ? '✓' : '✗'}
                        </span>
                        <span className="text-theme-text-secondary">{reason.substring(2)}</span>
                      </div>
                    ))}
                  </div>
                  {corrections.length > 0 && (
                    <div className="pt-2 border-t border-theme-border/60">
                      <p className="text-xs font-medium text-theme-text mb-2">Ergonomic suggestions:</p>
                      {corrections.slice(0, 3).map((c, i) => (
                        <div key={i} className="text-xs text-theme-text-secondary mb-1.5">
                          • {c.instruction}
                        </div>
                      ))}
                    </div>
                  )}
                </motion.div>
              ) : (
                <p className="text-sm text-theme-text-secondary">Start analysis to get AI posture insights and correction suggestions.</p>
              )}
            </AnimatePresence>
          </motion.div>
        </div>
      </div>

    </motion.div>
  );
}
