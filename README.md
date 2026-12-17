# Azelia — Personal Sky Observatory

Personal air & space observatory built around a real GPS receiver (`Arduino Mega 2560 + GY-GPS6MV2`).
Named after **Az/El** (azimuth/elevation) — the sky dome is an az/el polar plot.

## Orbital release candidate

[Page guide, cache policy and verification](docs/ORBITAL.md) · [Design](docs/DESIGN.md) · [Attribution](docs/THIRD_PARTY.md)

![Mission Control with synthetic receiver fixture and privacy enabled](docs/screenshots/Mission-Control.png)

After starting `azelia simulate`, open Settings and save an observer. First use needs internet access for the GP cache. Missing elements leave the simulated stream idle. Space uses local Natural Earth II imagery when the Cesium assets are installed.

## Honest Capabilities & Limits (Phase 1 — First Signal)

- **GNSS**: GPS L1 + SBAS only (NEO-6M class). No GLONASS, Galileo, or BeiDou.
- **Accuracy**: Standard metre-level standalone GPS accuracy; DOP `99.99` is treated as `n/a` (no measurement).
- **Time**: GPS UTC vs PC UTC offset is derived from NMEA arrival time (~tens of ms USB+serial latency) — **not** a PPS time reference.
- **Link**: Strictly **receive-only** from GPS TX to Mega RX1. No UBX or NMEA commands are sent to the GPS.
- **No direct ADS-B**: Air traffic (OpenSky) is planned for Phase 3 via internet API.

## Verified Hardware Wiring

See [docs/HARDWARE.md](docs/HARDWARE.md) for full details.

| GPS Pin | Mega 2560 (Measured) | Note |
|---|---|---|
| `VCC` | `3.3V` | Measured 3.3 V |
| `GND` | `GND` | Common ground |
| `TX` | `Pin 19 (RX1)` | **Note**: Clone silkscreen TX1/RX1 labels are swapped; pin 19 is measured RX1 |
| `RX` | Not connected | Receive-only (5 V Mega TX would require a level shifter) |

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
- **Phase 2 ("Orbital")**: CelesTrak GP/TLE propagation (`skyfield`), ghost satellites, obstruction sky-mask heatmap, ISS passes — Release candidate, validation pending
- **Phase 3+**: OpenSky air traffic overlay, Time Lab — Planned

## License

MIT — see [LICENSE](LICENSE).
