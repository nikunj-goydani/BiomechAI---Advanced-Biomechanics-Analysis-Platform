# ESP32 Connection Troubleshooting Checklist

## Current Configuration ✅
- **Server IP**: `10.23.208.147:3000` ✓
- **WiFi SSID**: `Akashesp` ✓
- **WiFi Password**: `0987654321` ✓
- **Server Status**: Running ✓

## Verification Steps

### 1. Check iPhone Hotspot Settings
- [ ] Hotspot name is exactly "Akashesp" (case-sensitive, no spaces)
- [ ] Hotspot password is exactly "0987654321"
- [ ] Hotspot is enabled and active
- [ ] Your laptop is connected to "Akashesp" hotspot

### 2. ESP32 Hardware Check
- [ ] ESP32 is powered on (LED should be on)
- [ ] ESP32 is connected via USB to computer
- [ ] Serial Monitor is open at 115200 baud
- [ ] ESP32 board is selected correctly in Arduino IDE/PlatformIO

### 3. Code Upload Check
- [ ] Code has been uploaded to ESP32 successfully
- [ ] No compilation errors
- [ ] Serial Monitor shows ESP32 booting up

### 4. Serial Monitor Output Check
**What you SHOULD see if connecting:**
```
Connecting to WiFi: Akashesp
Password: 0987654321
.....
WiFi connected successfully!
IP address: [ESP32_IP]
Signal strength: [RSSI] dBm
```

**If you see ERROR messages:**
- `WiFi connection failed!` → Check WiFi credentials
- `Status: 6` → Network not found
- `Status: 1` → Wrong password
- No output at all → ESP32 not powered/uploaded

### 5. Network Connectivity Test
Once ESP32 shows "WiFi connected successfully!", check:
- [ ] ESP32 gets an IP address (usually 172.20.10.X or 192.168.43.X)
- [ ] ESP32 and laptop are on same network
- [ ] Firewall allows port 3000

## Common Issues & Solutions

### Issue 1: "WiFi connection failed! Status: 6"
**Solution**: Network not found
- Verify hotspot name is exactly "Akashesp"
- Check hotspot is on 2.4 GHz (ESP32 doesn't support 5 GHz)
- Try restarting hotspot

### Issue 2: "WiFi connection failed! Status: 1"
**Solution**: Wrong password
- Double-check password is exactly "0987654321"
- No spaces before/after password
- Try re-entering password on iPhone

### Issue 3: ESP32 connects but no data sent
**Solution**: Check server IP
- Verify laptop IP matches: `10.23.208.147`
- Check firewall allows port 3000
- Verify ESP32 can reach laptop (ping test)

### Issue 4: No Serial Monitor output
**Solution**: ESP32 not responding
- Check USB cable connection
- Verify correct COM port selected
- Try resetting ESP32 (press reset button)
- Check if ESP32 board is properly powered

## Quick Test Commands

### Check if ESP32 sends data:
```bash
# Watch server logs for real ESP32 data
tail -f [server_log_file]
# You should see: "ESP32 Data #X received" (NOT "ESP32-SIMULATION")
```

### Verify network:
```bash
# On your laptop, check IP
ifconfig | grep "inet "
# Should show: 10.23.208.147
```

## What to Share for Debugging

If ESP32 still doesn't connect, share:
1. Complete Serial Monitor output
2. Any error messages
3. ESP32 board model (ESP32-WROOM, ESP32-DevKit, etc.)
4. iPhone hotspot settings screenshot

