# Azelia — Personal Sky Observatory

Personal air & space observatory built around a real GPS receiver (`Arduino Mega 2560 + GY-GPS6MV2`).
Named after **Az/El** (azimuth/elevation) — the sky dome is an az/el polar plot.

## Earth View & Quiet Design (v0.3.0)

[Page guide, cache policy and verification](docs/ORBITAL.md) · [Design](docs/DESIGN.md) · [Attribution](docs/THIRD_PARTY.md)

![Earth View in Dark mode with simulated receiver and privacy enabled](docs/screenshots/quiet-mission-dark.png)
![Earth View in Light mode with simulated receiver and privacy enabled](docs/screenshots/quiet-mission-light.png)
![GNSS Sky Dome and expected vs observed table](docs/screenshots/quiet-gnss-dark.png)

After starting `azelia simulate`, set a city-level observer in the onboarding sheet (or Settings). First use needs internet access for the `cache/` CelesTrak GP cache; Earth View uses bundled Natural Earth II imagery offline by default (optional HD providers configurable in `.env`).

## Honest Capabilities & Limits (Phase 1 — First Signal)

- **GNSS**: GPS L1 + SBAS only (NEO-6M class). No GLONASS, Galileo, or BeiDou.
- **Accuracy**: Standard metre-level standalone GPS accuracy; DOP `99.99` is treated as `n/a` (no measurement).
- **Time**: GPS UTC vs PC UTC offset is derived from NMEA arrival time (~tens of ms USB+serial latency) — **not** a PPS time reference.
- **Link**: Strictly **receive-only** from GPS TX to Mega RX1. No UBX or NMEA commands are sent to the GPS.
- **No direct ADS-B**: Air traffic (OpenSky) is planned for Phase 3 via internet API.

## Verified Hardware Wiring

![Wiring diagram between GY-GPS6MV2 NEO-6M and Arduino Mega 2560](docs/img/wiring-mega-neo6m.svg)

See [docs/HARDWARE.md](docs/HARDWARE.md) for full details.

| GPS Pin | Mega 2560 (Measured) | Note |
|---|---|---|
| `VCC` | `3.3V` | Measured 3.3 V |
| `GND` | `GND` | Common ground |
| `TX` | `Pin 19 (RX1)` | **Note**: Clone silkscreen TX1/RX1 labels are swapped; pin 19 is measured RX1 |
| `RX` | Not connected | Receive-only (5 V Mega TX would require a level shifter) |

## Validation

- **Orbital & Sky Dome verification** ([docs/TESTING.md](docs/TESTING.md#manual-acceptance-record--v020-2026-12-17)): Independent comparison of `azelia simulate` against an independent receiver app (GPSTest) at the same minute matched all 10 received GPS PRNs within ~1–2° elevation and ~0–1° azimuth (e.g., `G14`: Azelia `16.0° / 68.0°` vs receiver `15° / 68°`); satellites below ~10° elevation were not received indoors.
- **Reference propagation test** ([tests/test_orbit.py](tests/test_orbit.py)): Verified against Skyfield's published Bluffton ISS example (`<= 0.02°` az/el, `<= 1 km` slant range).

## Quick Start (Windows PowerShell)

```powershell
# 1. Backend + CLI
python -m venv .venv
.\.venv\Scripts\pip.exe install -e ".[dev]"

# 2. Frontend build
Set-Location frontend
npm ci
npm run build
Set-Location ..

# 3. Check detected CH340 COM port
.\.venv\Scripts\azelia.exe ports

# 4. Run Mission Control with real hardware (auto-detects CH340)
.\.venv\Scripts\azelia.exe run

# Or run with simulated data (badged SIMULATED)
.\.venv\Scripts\azelia.exe simulate

# Or replay a recorded .nmea file
.\.venv\Scripts\azelia.exe replay path\to\session.nmea --speed 5
```

## Privacy

- **Status Bar `Privacy: OFF/ON` toggle**: Controls coordinate masking (`lat`/`lon` rounded to 1 decimal + `•••` and scatter plot hidden) in the live Mission Control UI.
- **Exports & README assets**: `/api/export/json` always defaults to `privacy_mode=true` regardless of the live-view toggle (opt out per export with `?privacy_mode=false`). `/api/export/csv` contains only satellite telemetry (no user coordinates). `recordings/`, `*.nmea`, `*.sqlite` are git-ignored.

## Roadmap

- **Phase 0**: Research & tech decisions ([docs/RESEARCH.md](docs/RESEARCH.md)) — Done
- **Phase 1 ("First Signal")**: Live serial, framing, GNSS state machine, Mission Control UI, recording/replay — Done
- **Phase 2 ("Orbital" — v0.2.0)**: CelesTrak GP/TLE propagation (`skyfield`), ghost satellites, obstruction sky-mask heatmap, ISS passes — Done & verified
- **Phase 2.5 ("Earth View + Quiet" — v0.3.0)**: Full-screen Cesium Earth View, LEO/Starlink/GPS layers, Descend to Sky Dome, System/Light/Dark/OLED Quiet UI — Done
- **Phase 3+**: OpenSky air traffic overlay, Time Lab — Planned

## License

MIT — see [LICENSE](LICENSE).
