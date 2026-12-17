# Azelia — Verified Hardware & Wiring

Verified by measurement on **2026-12-17** (multimeter + live USB capture).

## 1. Components

| Component | Verified Details |
|---|---|
| **MCU** | Arduino Mega 2560 **clone**, CH340 USB-serial (`USB-SERIAL CH340 (COM8)` on Windows 11, VID:PID `1A86:7523`) |
| **GPS Receiver** | GY-GPS6MV2 breakout, u-blox NEO-6M class (unmarked metal shield; chip authenticity unverified), ceramic patch antenna on u.FL, backup cell likely depleted |
| **Constellations** | GPS L1 + SBAS only (PRNs 33–64 in NMEA). No GLONASS, Galileo, or BeiDou. |

## 2. Measured Pinout & Wiring

> **WARNING — Silkscreen mismatch on Mega 2560 clone:**  
> Measured with multimeter: **pin 18 = TX1** (idles at 5 V) and **pin 19 = RX1**.  
> The clone board's silkscreen labels for TX1/RX1 are **swapped/wrong** — always follow the measured pin numbers below, not the silkscreen.

| GPS Module Pin | Mega 2560 Pin (Measured) | Notes |
|---|---|---|
| `VCC` | `3.3V` | Measured 3.3 V |
| `GND` | `GND` | Common ground |
| `TX` | `Pin 19 (RX1)` | 3.3 V UART TX from GPS into Mega RX1 |
| `RX` | **Not connected** | **Receive-only.** Mega TX is 5 V logic; connecting without a level shifter risks damaging the GPS module. |

## 3. Firmware

- Sketch: [`firmware/genesis_passthrough/genesis_passthrough.ino`](../firmware/genesis_passthrough/genesis_passthrough.ino)
- Behavior: Auto-scans GPS baud (`9600, 4800, 19200, 38400, 57600, 115200`), prints `[GENESIS]` / `[SCAN]` diagnostics, then forwards raw NMEA bytes to USB at `115200` baud.
