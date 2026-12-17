# Azelia — Architecture

## Data Flow

```
SerialSource (CH340 1A86:7523) ─┐
ReplaySource (.nmea + .jsonl)   ─┼─► StreamFramer ─► GnssStateMachine ─► TelemetrySnapshot ─► WebSocket /ws (<= 5 Hz)
SimulatorSource (SIMULATED)     ─┘         │
                                           └─► SessionRecorder (.nmea + .jsonl + SQLite)
```

## Key Design Decisions

1. **Unified `DataSource` interface** (`backend/azelia/sources/base.py`): Live serial, file replay, and synthetic simulation all feed the exact same `StreamFramer` -> `GnssStateMachine` pipeline.
2. **Receive-only serial safety**: `SerialSource` opens the COM port for reading only and never transmits bytes to the Arduino/GPS.
3. **Explicit provenance & connection state**: Every `TelemetrySnapshot` carries `source_badge` (`LOCAL HARDWARE`, `REPLAY`, `SIMULATED`, etc.) and `connection_state` (`PORT NOT FOUND`, `DISCONNECTED`, `CONNECTED / NO DATA`, `NMEA OK / NO FIX`, `2D FIX`, `3D FIX`).
4. **Atomic GSV assembly**: Multi-part GSV sentences (`1/3`, `2/3`, `3/3`) are buffered per talker and committed only when all parts arrive, preventing UI flicker and handling out-of-order delivery.
5. **Privacy controls**:
   - **Live-view toggle (`Privacy: OFF/ON` in the Status Bar)**: Controls only the live Mission Control UI — when `ON`, `FixPanel` masks `latitude`/`longitude` to 1 decimal place (`•••`) and hides the position scatter plot.
   - **Exports & screenshots**: `/api/export/json` defaults to `privacy_mode=true` (rounding coordinates to 1 decimal place, ~11 km) **regardless of the live-view toggle**, unless the caller explicitly opts out per export (`?privacy_mode=false`). `/api/export/csv` exports only satellite PRN/az/el/SNR/used columns (no user coordinates). Recordings (`recordings/`, `*.nmea`, `*.jsonl`, `*.sqlite`) are git-ignored.

## Orbital extension

A background worker reads the two local element catalogues. The observer selector accepts fresh hardware GGA epochs only. The simulator uses the same predictions as the overlay and serializes a checksummed byte stream. A complete GSV commit triggers a mask sample and timeline update. Replay, simulator, serial and fixtures all enter StreamFramer. The UI polls /api/orbit at 1 Hz and /api/tracks only from Space. See [ORBITAL.md](ORBITAL.md).
