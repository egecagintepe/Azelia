# Azelia — Testing & Hardware Verification

## 1. Automated Tests (Verified in Software)

Run with:
```powershell
.\.venv\Scripts\pytest.exe
```

Covered by automated fixtures in `tests/`:
- **Real cold-start capture** (`tests/fixtures/real_cold_start.nmea`): Verifies `NMEA OK / NO FIX`, `0` visible satellites, `None` ("n/a") for `99.99` DOPs, and `0` checksum/garble errors.
- **Multi-part GSV assembly** (`tests/test_gnss_state.py`): 3-part GSV (11 satellites) including out-of-order delivery (`2/3, 1/3, 3/3`), partial-cycle discard, GSA used-vs-visible mapping, SBAS PRN `33`, and satellites with missing az/el.
- **Stream robustness** (`tests/test_framing.py`): Binary garbage, bad NMEA checksums, and `[GENESIS]` / `[SCAN]` diagnostic lines never crash and are counted accurately.
- **Unplug / replug recovery** (`tests/test_serial_reconnect.py`): Mocked `SerialException` transitions to `DISCONNECTED` within `< 2 s` and auto-recovers when the port reappears.
- **Deterministic replay & API** (`tests/test_replay_and_api.py`): Recording a live stream and replaying it via `ReplaySource` reproduces the same state, plus REST/export privacy checks.

## 2. Hardware Verification Checklist (Owner on Real Hardware)

Because the coding agent does not have physical access to the Arduino Mega 2560 + GY-GPS6MV2, please verify these on Windows 11:

- [ ] Run `azelia ports` and confirm `COM8` (or active port) shows `[CH340 AUTO-DETECT]` (`1A86:7523`).
- [ ] Run `azelia run` with the Arduino connected indoors:
  - [ ] Status bar shows `LOCAL HARDWARE`, `GPS BAUD 9600` (parsed from `[GENESIS]`), and `NMEA OK / NO FIX`.
  - [ ] `Device [GENESIS]` console tab shows `[GENESIS]` / `[SCAN]` lines; `NMEA` tab shows live `$GP...` sentences at 1 Hz.
  - [ ] `CSUM ERR` stays `0`.
- [ ] Unplug the USB cable:
  - [ ] Status transitions to `DISCONNECTED` / `PORT NOT FOUND` within ~2 seconds.
- [ ] Replug the USB cable:
  - [ ] Arduino re-runs `[GENESIS]` baud scan and the UI auto-recovers back to `NMEA OK / NO FIX`.
- [ ] Take the antenna near a window or outdoors:
  - [ ] Satellites appear on the Sky Dome (outline = visible, filled = used) and SNR bars populate.
  - [ ] Upon fix acquisition, `TTFF` is recorded and state transitions to `2D FIX` or `3D FIX`.
- [ ] Test **Start Recording** -> **Stop Recording** -> **Replay 1× / 5× / 20×** and verify `REPLAY` badge + banner appear.

## Orbital acceptance

See [ORBITAL.md](ORBITAL.md) for the repeatable visual test and its limitations.

- [ ] Confirm a stable outdoor 3D fix switches MANUAL to LOCAL HARDWARE, including geoid separation. Unplug and check fallback.
- [ ] Log fresh GPS element age, host clock, PRN and signed angle errors across the sky. Exclude SBAS from GPS comparisons.
- [ ] Compare separate stationary open-sky and window sessions. Check mask orientation against physical obstructions and keep acquisition transients separate.
- [ ] Repeat cold and warm TTFF trials and compare the recording summary with timestamps. Check replay scrubber after a long recording.
- [ ] Verify orbit overlays, lighting-independent rise and set times, drag, zoom, hidden-page CPU and reduced motion on Windows.

### Manual Acceptance Record — v0.2.0 (2026-12-17)
- **Method:** Independent comparison of `azelia simulate` (Skyfield + live CelesTrak GP elements, city-level observer in Ankara) against an independent phone receiver app (GPSTest) at the same minute.
- **Result:** All 10 GPS PRNs received by the phone matched Azelia's Sky Dome predictions within ~1–2° elevation and ~0–1° azimuth (e.g., `G14`: Azelia `16.0° / 68.0°` vs phone `15° / 68°`).
- **Low-elevation note:** Additional low-elevation GPS satellites predicted by Azelia (`G10`, `G23`, `G30`, `G11`, all `< ~10°` elevation) were not received indoors, matching expected horizon/building obstruction.
