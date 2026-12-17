# Azelia — Phase 0 Research & Technology Decisions

Last updated: 2026-12-17  
Target platform: Windows 11 (x64, Python ≥ 3.11, Node.js ≥ 20), also CI-tested on Linux.

---

## 1. Decision Summary

| Area | Options Evaluated | Decision | License | Latest Verified Release | Windows Support | Reason |
|---|---|---|---|---|---|---|
| **NMEA Parsing** | `pynmeagps`, `pynmea2`, custom parser | **`pynmeagps`** + custom state layer | BSD-3-Clause | `1.2.0` (Nov 2026) | Yes (pure Python) | Actively maintained by the PyGPSClient author (`semuconsulting`), supports talker IDs, checksum validation, and structured attributes. Paired with our own state layer for multi-part GSV assembly, GSA used-vs-visible mapping, fix state machine, and TTFF tracking. `pynmea2` (`1.19.0`, MIT) is older and less consistent on multi-talker/GSV edge cases. |
| **Serial I/O** | `pyserial`, `pyserial-asyncio` | **`pyserial`** (`serial.tools.list_ports`) | BSD-3-Clause | `3.5` | Yes (Win32 COM ports) | Industry standard on Windows (`COM8`), reliable VID:PID enumeration (`1A86:7523` for CH340), clean blocking reads in a dedicated reader thread with reconnect backoff. |
| **Backend & IPC** | FastAPI + WebSocket (`uvicorn`), Flask-SocketIO, aiohttp | **FastAPI + WebSocket (`uvicorn`)** | MIT | `0.168.1` (Dec 2026) | Yes | Single-process async server; serial reader thread pushes updates to an asyncio state store and broadcasts snapshots at ≤ 5 Hz over `/ws`, plus clean REST endpoints for sessions, ports, and exports. |
| **Frontend Stack** | Vite + React + TypeScript, SvelteKit | **Vite + React + TypeScript** (strict) | MIT | Vite 6 / React 19 | Yes | Fast dev/build, strong TypeScript typing for telemetry models, easy static serving from FastAPI in production. |
| **Real-Time Charts** | **uPlot**, Apache ECharts | **uPlot** | MIT | `1.6.x` | Yes (browser Canvas) | ~20–25 KB gzipped, zero dependencies, 2D Canvas built specifically for high-frequency 1–60 Hz time-series streaming (rolling SNR history) with minimal CPU/RAM overhead compared to ECharts (~170–350 KB gzipped). |
| **Sky Dome** | Custom SVG/Canvas, Plotly polar | **Custom SVG component** | N/A | N/A | Yes | Polar projection (zenith center 90°, horizon edge 0°, N/E/S/W) with crisp PRN labels, used-vs-visible fill/outline, SNR color scale, SBAS distinction, and future Phase 2/3 overlays (ghost satellites, obstruction heatmap, aircraft). |
| **Desktop Shell** | **pywebview**, Electron, browser tab | **`pywebview`** (with browser fallback) | BSD-3-Clause | `6.2.1` | Yes (Edge WebView2) | Lightweight native window on Windows 11 via Edge WebView2 without bundling Chromium. Automatic fallback to `http://127.0.0.1:<port>` in the default browser if WebView2 or GUI is unavailable (e.g., headless/CI). |
| **Reference Tool** | **PyGPSClient** | Reference & cross-check only | BSD-3-Clause | Active (`semuconsulting`) | Yes | Used to study skyview/graph ergonomics and cross-check our NMEA parser output. No code copied without BSD-3-Clause attribution. |

---

## 2. Phase 2 Research — Orbital Propagation & CelesTrak

| Area | Options Evaluated | Decision | License | Latest Verified Release | Reason |
|---|---|---|---|---|---|
| **Orbital Math** | **`skyfield`**, `sgp4` | **`skyfield`** (built on `sgp4`) | MIT | `skyfield 1.55` (Aug 2026), `sgp4 2.27` (Jul 2026) | `sgp4` propagates ECI position/velocity from TLE/OMM; `skyfield` wraps `sgp4` with accurate Earth rotation frames, topocentric observer coordinates (`az/el/range`), and pass prediction (rise/culmination/set). |
| **Ephemeris Source** | **CelesTrak GP API** (`celestrak.org/NORAD/elements/gp.php`) | **CelesTrak GP** (JSON/CSV, cached locally) | Public data | Continuous | Supports modern OMM JSON/CSV (avoids 5-digit TLE catalog number limit 100,000+). |

### CelesTrak Usage & Rate Rules (Verified from Official Policy)
- **2-hour update cadence**: CelesTrak updates GP element sets once every 2 hours. Clients **must not poll** more frequently than once per update (target ≤ 3–4 refreshes/day).
- **Local cache check**: Always check local cache age; if `< 2 hours` old, do **not** make an HTTP request.
- **Enforcement**: Excessive polling or bulk mass downloads trigger dynamic WAF IP blocks (up to 24 hours).
- **Targeted queries & compression**: Query specific groups/objects (e.g. `GROUP=gps-ops`, `CATNR=25544` for ISS) with `gzip`/`brotli` compression enabled over HTTPS `celestrak.org` (handling 301 redirects).

### Receiver TTFF Reference (u-blox NEO-6M / NEO-6 Data Sheet, `GPS.G6-HW-09005`)
- **Cold start:** ~27 s typical (no almanac, ephemeris, or approximate time/position).
- **Warm start:** ~27 s standalone (~15 s with partial time/position; ~1–3 s aided).
- **Hot start:** ~1 s typical (ephemeris, time, and position retained).
- `SimulatorSource` defaults to `"cold"` (`27.0` s TTFF) so simulated runs do not set unrealistic expectations; `"warm"` (`15.0` s) and `"hot"` (`1.5` s) are selectable via `AZELIA_SIM_START`.

### Earth Imagery Providers (v0.2.1 — Verified Official Terms)

| Provider | Free Tier & Terms (Personal / Non-Commercial) | Attribution / Limits | Decision |
|---|---|---|---|
| **Bundled Natural Earth II** (Cesium `Assets/Textures/NaturalEarthII`) | Public domain, bundled locally with CesiumJS (`1.130.0`), zero network/token required | No external requests; ~2 km/px max zoom | **Default (`offline`)** |
| **Cesium ion Community Plan** (`cesium.com/pricing`) | Free for individual non-commercial personal projects, exploratory eval, and unfunded education | 10 GB storage, 15 GB/month streaming; requires user token in `.env` (`AZELIA_CESIUM_ION_TOKEN`), commercial/>$50K revenue requires paid plan | **Optional (`cesium-ion`)** |
| **Sentinel-2 Cloudless** (`s2maps.eu` by EOX IT Services GmbH) | **CC-BY 4.0** open license (free for non-commercial & commercial with attribution) | Requires visible attribution (`Sentinel-2 cloudless - https://s2maps.eu by EOX IT Services GmbH`, Copernicus Sentinel data); WMTS/TMS | **Optional (`sentinel2`)** |
| **NASA GIBS** (`gibs.earthdata.nasa.gov`) | Public domain (NASA EOSDIS), no API key required | `NASA Global Imagery Browse Services (GIBS)` credit; `BlueMarble_ShadedRelief_Bathymetry` up to level 8 | **Optional (`nasa-gibs`)** |

---

## 3. Phase 3 Research Only — OpenSky Network (Not Implemented in Phase 1)

| Area | Findings from Official OpenSky Docs |
|---|---|
| **Authentication** | Legacy HTTP Basic Auth is deprecated/replaced by **OAuth2 Client Credentials** flow. Users create an API Client (`client_id`, `client_secret`) on their OpenSky Account page and request a ~30-minute Bearer token from `https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token`. |
| **Rate Limits (Credits)** | Tracked via daily **credits** across 3 independent endpoint buckets (`/states/*`, `/flights/*`, `/tracks/*`):<br>• **Anonymous**: ~400 credits/day<br>• **Authenticated (OAuth2)**: 4,000 credits/day per bucket<br>• **Active ADS-B Feeder (>30% monthly uptime)**: 8,000 credits/day per bucket (`/states/own` is unlimited) |
| **Implications for Phase 3** | Credentials must live in git-ignored `.env`. UI must display `INTERNET API` badge, staleness timer, and respect credit budget with conservative polling intervals + bounding-box queries. |

---

## 4. Reference Links
- `pynmeagps`: https://pypi.org/project/pynmeagps/ | https://github.com/semuconsulting/pynmeagps
- `pyserial`: https://pypi.org/project/pyserial/ | https://github.com/pyserial/pyserial
- `FastAPI`: https://pypi.org/project/fastapi/ | https://fastapi.tiangolo.com/
- `uPlot`: https://github.com/leeoniya/uPlot
- `pywebview`: https://pypi.org/project/pywebview/ | https://pywebview.flowrl.com/
- `skyfield`: https://pypi.org/project/skyfield/ | https://rhodesmill.org/skyfield/
- `sgp4`: https://pypi.org/project/sgp4/
- `CelesTrak`: https://celestrak.org/NORAD/documentation/gp-data-formats.php
- `OpenSky Network`: https://openskynetwork.github.io/opensky-api/
- `PyGPSClient`: https://github.com/semuconsulting/PyGPSClient
