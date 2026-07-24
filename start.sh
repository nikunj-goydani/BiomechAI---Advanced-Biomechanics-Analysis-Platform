#!/bin/bash

# Define colors for output
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

echo -e "${BLUE}==============================================${NC}"
echo -e "${BLUE}    BiomechAI - Full Stack Launch Script      ${NC}"
echo -e "${BLUE}==============================================${NC}"

# Check if node_modules exists, install if not
if [ ! -d "node_modules" ]; then
    echo -e "${YELLOW}Installing dependencies...${NC}"
    npm install
fi

# Ask if they want to flash the ESP32 first
echo -e "\n${YELLOW}Do you want to flash the ESP32 code first? (y/N)${NC}"
read -p "> " FLASH_ESP

if [[ "$FLASH_ESP" =~ ^[Yy]$ ]]; then
    if command -v arduino-cli &> /dev/null; then
        echo -e "${YELLOW}Finding ESP32 port...${NC}"
        
        # Try to find a USB serial port (typical for ESP32 on Mac)
        PORT=$(ls /dev/cu.usbserial* /dev/cu.SLAB_USBtoUART /dev/cu.usbmodem* 2>/dev/null | head -n 1)
        
        if [ -n "$PORT" ]; then
            echo -e "${GREEN}Found ESP32 on port: $PORT${NC}"
            echo -e "${YELLOW}Compiling and uploading sketch...${NC}"
            arduino-cli compile --fqbn esp32:esp32:esp32 esp32_biomech_sketch/esp32_biomech_sketch.ino
            arduino-cli upload -p "$PORT" --fqbn esp32:esp32:esp32 esp32_biomech_sketch/esp32_biomech_sketch.ino
            echo -e "${GREEN}Upload complete!${NC}"
        else
            echo -e "${RED}Could not find an ESP32 connected via USB.${NC}"
            echo -e "Please connect the device or flash manually using Arduino IDE."
        fi
    else
        echo -e "${RED}arduino-cli not found.${NC}"
        echo -e "Please open ${YELLOW}esp32_biomech_sketch/esp32_biomech_sketch.ino${NC} in Arduino IDE to flash."
    fi
    echo -e "\nPress Enter to continue starting the servers..."
    read
fi

echo -e "\n${GREEN}Starting all servers in parallel...${NC}"
echo -e "${YELLOW}• Frontend (Vite) will open in your browser${NC}"
echo -e "${YELLOW}• Backend (Convex) will sync functions${NC}"
echo -e "${YELLOW}• ESP32 bridge server will listen on port 3000${NC}"
echo -e "${BLUE}==============================================${NC}\n"

# Run everything using the existing npm script
npm run dev
