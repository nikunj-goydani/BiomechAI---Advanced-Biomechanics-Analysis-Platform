const express = require('express');
const cors = require('cors');
const app = express();
const port = 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Store ESP32 data
let latestData = null;
let dataCount = 0;
let simulationInterval = null;

// Start data simulation if no real ESP32 is connected
function startDataSimulation() {
  if (simulationInterval) return; // Already running
  
  simulationInterval = setInterval(() => {
    // Only simulate if no real data has been received in the last 5 seconds
    if (!latestData || (Date.now() - latestData.receivedAt) > 5000) {
      const simulatedData = {
        deviceId: "ESP32-SIMULATION",
        deviceName: "Simulated ESP32 Device",
        timestamp: Date.now(),
        acceleration: {
          x: (Math.random() - 0.5) * 2,
          y: (Math.random() - 0.5) * 2,
          z: 9.8 + (Math.random() - 0.5) * 0.5
        },
        gyroscope: {
          x: (Math.random() - 0.5) * 0.5,
          y: (Math.random() - 0.5) * 0.5,
          z: (Math.random() - 0.5) * 0.5
        },
        angles: {
          yaw: (Math.random() - 0.5) * 10,
          pitch: (Math.random() - 0.5) * 5,
          roll: (Math.random() - 0.5) * 5
        },
        temperature: 25 + (Math.random() - 0.5) * 5,
        wifiSignal: -50 + (Math.random() - 0.5) * 10,
        batteryLevel: 100,
        receivedAt: Date.now(),
        serverTimestamp: new Date().toISOString()
      };
      
      latestData = simulatedData;
      dataCount++;
      
      console.log(`Simulated ESP32 Data #${dataCount} generated`);
    }
  }, 1000); // Generate new data every second
}

// ESP32 Data Reception Endpoint
app.post('/api/esp32-data', (req, res) => {
  try {
    const data = req.body;
    
    // Validate required fields
    if (!data.deviceId || !data.timestamp || !data.acceleration || !data.gyroscope) {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    
    // Store the latest data
    latestData = {
      ...data,
      receivedAt: Date.now(),
      serverTimestamp: new Date().toISOString()
    };
    
    dataCount++;
    
    // Stop simulation when real ESP32 data is received
    if (data.deviceId !== "ESP32-SIMULATION") {
      if (simulationInterval) {
        clearInterval(simulationInterval);
        simulationInterval = null;
        console.log("Stopped data simulation - real ESP32 connected!");
      }
    }
    
    console.log(`ESP32 Data #${dataCount} received:`, {
      deviceId: data.deviceId,
      timestamp: data.timestamp,
      acceleration: data.acceleration,
      gyroscope: data.gyroscope,
      temperature: data.temperature
    });
    
    res.json({ 
      success: true, 
      message: 'ESP32 data received successfully',
      dataCount: dataCount
    });
  } catch (error) {
    console.error('Error processing ESP32 data:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ESP32 Status Endpoint
app.get('/api/esp32-status', (req, res) => {
  res.json({
    status: 'ready',
    message: 'ESP32 endpoint is operational',
    latestData: latestData,
    dataCount: dataCount,
    timestamp: new Date().toISOString()
  });
});

// Get Latest Data Endpoint
app.get('/api/esp32-latest', (req, res) => {
  res.json(latestData);
});

// Start server
app.listen(port, '0.0.0.0', () => {
  console.log(`ESP32 Data Server running on http://0.0.0.0:${port}`);
  console.log(`ESP32 should send data to: http://10.23.208.147:${port}/api/esp32-data`);
  console.log('⚠️  Data simulation is active - will stop when real ESP32 connects');
  console.log('📡 Waiting for ESP32 device to connect...');
  startDataSimulation();
});
