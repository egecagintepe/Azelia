# Azelia

**Personal sky observatory that pairs a live GPS receiver with real-time orbital predictions and a 3D Earth View.**

![Status: Alpha](https://img.shields.io/badge/status-alpha-orange)
[![CI](https://github.com/egecagintepe/Azelia/actions/workflows/ci.yml/badge.svg)](https://github.com/egecagintepe/Azelia/actions/workflows/ci.yml)
![License: MIT](https://img.shields.io/badge/license-MIT-blue)

![Azelia Earth View in Dark mode with simulated receiver and privacy enabled](docs/screenshots/quiet-mission-dark.png)

> **Status**
> - **Orbital engine:** Independently verified against a phone receiver ([validation record](docs/TESTING.md#manual-acceptance-record--v020-2026-12-17)).
> - **Indoor hardware path:** Verified on Windows 11 (`Arduino Mega 2560 + GY-GPS6MV2` over CH340).
> - **Outdoor NEO-6M 3D fix test:** Pending.
> - **Phone (Android GNSS) import:** Planned for `v0.4`.

---

## Why Azelia?

Most satellite trackers show orbital predictions without live receiver telemetry, while GNSS utilities show raw NMEA/SNR without orbital context. Azelia combines **live hardware NMEA telemetry**, **Skyfield/CelesTrak orbital ghosts**, and an **offline-capable 3D CesiumJS Earth View** with a one-click **Descend** transition into a polar az/el **Sky Dome**—keeping all coordinates and recordings strictly on your machine.

## How it was validated

- **Independent sky-dome check ([docs/TESTING.md](docs/TESTING.md#manual-acceptance-record--v020-2026-12-17)):** `azelia simulate` compared at the same minute against an independent phone receiver (GPSTest) matched all 10 received GPS PRNs within ~1–2° elevation and ~0–1° azimuth (e.g., `G14`: Azelia `16.0° / 68.0°` vs receiver `15° / 68°`), with `< ~10°` low-elevation satellites obstructed indoors as expected.
- **Reference orbital test ([tests/test_orbit.py](tests/test_orbit.py)):** Verified against Skyfield's published Bluffton ISS example (`<= 0.02°` az/el, `<= 1 km` slant range).

## Hardware

![Wiring diagram between GY-GPS6MV2 NEO-6M and Arduino Mega 2560](docs/img/wiring-mega-neo6m.svg)

| GPS Pin | Mega 2560 (Measured) | Note |
|---|---|---|
| `VCC` | `3.3V` | Measured 3.3 V |
| `GND` | `GND` | Common ground |
| `TX` | `Pin 19 (RX1)` | Clone silkscreen TX1/RX1 labels can be swapped; physical pin 19 is measured RX1 |
| `RX` | Not connected | Receive-only (5 V Mega TX would require a level shifter) |

See [docs/HARDWARE.md](docs/HARDWARE.md) for firmware and full wiring details.

## Quick start (Windows PowerShell)

You can run Azelia **without any hardware** first using `azelia simulate`:

```powershell
# 1. Clone and enter the repository
git clone https://github.com/egecagintepe/Azelia.git
cd Azelia

# 2. Backend + CLI
python -m venv .venv
.\.venv\Scripts\pip.exe install -e .

# 3. Frontend build (downloads CesiumJS 1.130.0 + Natural Earth II locally)
Set-Location frontend
npm ci
npm run build
Set-Location ..

# 4. Run in simulation mode (no GPS hardware required)
.\.venv\Scripts\azelia.exe simulate
```

In the onboarding sheet (or **Settings**), enter a city-level observer location (for example `39.93, 32.86`). First run needs internet access once to populate `cache/` from CelesTrak GP; afterwards Earth View works offline with bundled Natural Earth II imagery.

### Using real hardware or replays

```powershell
# List detected COM ports (auto-detects CH340 1A86:7523)
.\.venv\Scripts\azelia.exe ports

# Run with real hardware
.\.venv\Scripts\azelia.exe run

# Replay a recorded .nmea session
.\.venv\Scripts\azelia.exe replay path\to\session.nmea --speed 5
```

## Limitations

- **GNSS:** GPS L1 + SBAS only (NEO-6M class). No GLONASS, Galileo, or BeiDou.
- **Accuracy:** Standard metre-level standalone GPS accuracy; DOP `99.99` is treated as `n/a`.
- **Time:** GPS UTC vs PC UTC offset is derived from NMEA arrival time (~tens of ms USB+serial latency) — **not** a PPS time reference.
- **Link:** Strictly **receive-only** from GPS TX to Mega RX1. No UBX or NMEA commands are sent to the receiver.
- **No direct ADS-B:** Air traffic (OpenSky) is planned for a later release via internet API.

## Privacy

- **Toolbar `Privacy` switch:** Rounds displayed coordinates to 1 decimal place (~11 km) and hides scatter plots in the UI.
- **Exports & local data:** `/api/export/json` defaults to `privacy_mode=true`; `/api/export/csv` exports satellite telemetry only. `recordings/`, `cache/`, `*.nmea`, `*.sqlite`, and `.env` are git-ignored.

## Roadmap

- **Phase 0:** Research & tech decisions ([docs/RESEARCH.md](docs/RESEARCH.md)) — Done
- **Phase 1 ("First Signal"):** Live serial, NMEA framing, GNSS state machine, recording/replay — Done
- **Phase 2 ("Orbital" — `v0.2.0`):** CelesTrak GP propagation (`skyfield`), ghost satellites, obstruction sky-mask, ISS passes — Done & verified
- **Phase 2.5 ("Earth View + Quiet" — `v0.3.x`):** Full-screen Cesium Earth View, LEO/Starlink/GPS layers, Descend to Sky Dome, Quiet design system — Done
- **Phase 3 (`v0.4+`):** Phone (Android GNSS) import, outdoor NEO-6M fix validation, OpenSky air traffic overlay — Planned

## Credits / Third-party

See [docs/THIRD_PARTY.md](docs/THIRD_PARTY.md) for all licences and attributions (CesiumJS, Natural Earth II, CelesTrak GP, Skyfield, Inter, Radix UI, Lucide, Motion, uPlot), [docs/DESIGN.md](docs/DESIGN.md), and [docs/ORBITAL.md](docs/ORBITAL.md).

## License

MIT — see [LICENSE](LICENSE).
