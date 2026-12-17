# Third-Party Software, Data & Attributions

No source code was copied from KeepTrack, tar1090, or satvis. The sky dome, 3D Earth View, WGS84 fallback, and Quiet UI are original implementations.

---

## 1. Orbital Data & Imagery

| Source | Terms & Licence | Scope & Attribution |
|---|---|---|
| **CelesTrak GP** (`celestrak.org/NORAD/elements/gp.php`) | Public orbital elements; rate-limited (max 1 refresh per 6 h per group) | Runtime queries request `GROUP=gps-ops`, `CATNR=25544` (ISS), `CATNR=20580` (HST), `GROUP=weather`, and `GROUP=starlink` into git-ignored `cache/`. **Committed offline test fixtures:** `tests/fixtures/celestrak_gps.json`, `celestrak_iss.json`, `celestrak_leo.json`, `celestrak_starlink.json` (used deterministically in CI/tests with `AZELIA_OFFLINE=1`). |
| **Natural Earth II** (bundled in CesiumJS) | Public domain (`naturalearthdata.com/about/terms-of-use/`) | Default offline Earth imagery (`AZELIA_IMAGERY_PROVIDER=offline`). No token or network requests required. |
| **Sentinel-2 Cloudless** (`s2maps.eu`, optional via `.env`) | **CC-BY 4.0** (`s2maps.eu`) | Enabled only when `AZELIA_IMAGERY_PROVIDER=sentinel2`. Required attribution shown in the Cesium viewer: *"Sentinel-2 cloudless - https://s2maps.eu by EOX IT Services GmbH (Copernicus Sentinel data)"*. |
| **NASA GIBS** (`gibs.earthdata.nasa.gov`, optional via `.env`) | Public domain (NASA EOSDIS) | Enabled only when `AZELIA_IMAGERY_PROVIDER=nasa-gibs`. Attribution shown in viewer: *"NASA Global Imagery Browse Services (GIBS)"*. |
| **Cesium ion** (`cesium.com`, optional via `.env`) | Cesium ion Community Plan (free for personal non-commercial use; 10 GB storage, 15 GB/month streaming) | Enabled only when `AZELIA_IMAGERY_PROVIDER=cesium-ion` and `AZELIA_CESIUM_ION_TOKEN` is set in `.env` (never committed). |

---

## 2. Backend Dependencies (`pyproject.toml`)

| Package | Licence | Purpose |
|---|---|---|
| `skyfield` (`>=1.49`) | MIT | Earth-fixed & topocentric (`az/el/range`) propagation, pass prediction; reference test uses Skyfield's Bluffton ISS example |
| `sgp4` | MIT | SGP4/SDP4 orbital propagator underlying Skyfield |
| `fastapi` (`>=0.115.0`) | MIT | REST & WebSocket server |
| `uvicorn[standard]` (`>=0.32.0`) | BSD-3-Clause | ASGI server |
| `pydantic` (`>=2.9.0`) | MIT | Telemetry & observer data validation |
| `pynmeagps` (`>=1.0.40`) | BSD-3-Clause | NMEA 0183 sentence parsing |
| `pyserial` (`>=3.5`) | BSD-3-Clause | Serial port I/O & CH340 detection |
| `websockets` (`>=13.0`) | BSD-3-Clause | WebSocket transport |
| `pywebview` (`>=5.0`, optional) | BSD-3-Clause | Native desktop window wrapper |

---

## 3. Frontend & Bundled Assets (`frontend/package.json`)

| Package | Licence | Purpose |
|---|---|---|
| `cesium` (`1.130.0`, prepared by `prepare-globe.mjs`) | Apache-2.0 | 3D WGS84 globe & third-party credits (viewer attribution kept visible) |
| `@fontsource-variable/inter` | **OFL-1.1** | Self-hosted Inter variable UI font (no CDN) |
| `@radix-ui/react-*` (`switch`, `tabs`, `slider`, `tooltip`, `popover`, `dialog`, `dropdown-menu`, `context-menu`, `toast`) | MIT | Accessible UI primitives |
| `lucide-react` | **ISC** | Consistent stroke UI icon set |
| `motion` | MIT | Spring physics & reduced-motion transitions |
| `uplot` (`^1.6.31`) | MIT | Real-time SNR history canvas charts |
| `react` & `react-dom` (`^19.0.0`) | MIT | UI runtime |
| `vite` / `typescript` / `eslint` / `prettier` | MIT / Apache-2.0 | Build & code quality tooling |
| `playwright` (dev/test only) | Apache-2.0 | Headless browser visual & smoke verification |
