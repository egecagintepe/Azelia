# SKYNET — Architecture

## Data Flow

```
SerialSource (CH340 1A86:7523) ─┐
ReplaySource (.nmea + .jsonl)   ─┼─► StreamFramer ─► GnssStateMachine ─► TelemetrySnapshot ─► WebSocket /ws (<= 5 Hz)
SimulatorSource (SIMULATED)     ─┘         │
                                           └─► SessionRecorder (.nmea + .jsonl + SQLite)
```

## Key Design Decisions

1. **Unified `DataSource` interface** (`backend/skynet/sources/base.py`): Live serial, file replay, and synthetic simulation all feed the exact same `StreamFramer` -> `GnssStateMachine` pipeline.
2. **Receive-only serial safety**: `SerialSource` opens the COM port for reading only and never transmits bytes to the Arduino/GPS.
3. **Explicit provenance & connection state**: Every `TelemetrySnapshot` carries `source_badge` (`LOCAL HARDWARE`, `REPLAY`, `SIMULATED`, etc.) and `connection_state` (`PORT NOT FOUND`, `DISCONNECTED`, `CONNECTED / NO DATA`, `NMEA OK / NO FIX`, `2D FIX`, `3D FIX`).
4. **Atomic GSV assembly**: Multi-part GSV sentences (`1/3`, `2/3`, `3/3`) are buffered per talker and committed only when all parts arrive, preventing UI flicker and handling out-of-order delivery.
5. **Privacy by default on export**: Recordings (`recordings/`, `*.nmea`, `*.sqlite`) are git-ignored. JSON exports default to `privacy_mode=true` (coordinate rounding).
