# Azelia 0.2 release candidate

## Local setup

Run the README quick start in the checkout containing this file. A normal build needs npm access once for Cesium 1.130.0 in an isolated prefix. Its transitive dependencies are resolved separately from the frontend lockfile. Offline development without imagery can use `$env:AZELIA_NO_GLOBE="1"` with existing frontend dependencies. Clear that environment variable for a full build. The grid-only fallback is an orthographic WGS84 ellipsoid, with no inferred land boundaries.

## Tour

1. [Settings](screenshots/quiet-settings-dark.png) accepts signed decimal latitude and longitude and WGS84 ellipsoid height in metres. Greenwich Observatory is used in the smoke test (51.4779, −0.0015, illustrative 90 m). Save or clear the manual position in recordings/observer.json. The app uses a hardware solution after three 3D GGA updates at least 0.5 seconds apart, with height from MSL altitude plus geoid separation. A lost fix or a gap over three seconds restores the manual position or NONE. Replay and simulation cannot establish a hardware observer.
2. [Mission Control](screenshots/quiet-mission-dark.png) shows true north at the top. Drag the background to measure azimuth and elevation. Click a PRN to hold its details, and toggle observed, predicted or ISS layers. Tilt is a display projection. Select a public observer before simulation. With no elements there is no synthetic constellation. Eight seconds of simulated acquisition precede a fix when four or more usable GPS satellites clear 10°. Carrier strength and DOP are models. GGA leaves MSL altitude blank without a geoid model.
3. [GNSS](screenshots/quiet-gnss-dark.png) shows observed minus predicted angles with signed wrapped azimuth. The mask counts missing PRNs over complete hardware GSV cycles in 15° × 10° bins above 10°. A missing satellite is only a candidate obstruction. Keep the receiver stationary. Switching sources or saving a manual position clears the mask. A recording is independent of the acquisition session. Current predictions are excluded from historical GPS comparisons.
4. [Space](screenshots/quiet-space-dark.png) requests local Cesium assets on entry and destroys the viewer on exit. ISS and GPS tracks use Earth-fixed geodetic positions sampled over approximately one revolution. Passes show geometric crossings above the horizon over the next 48 hours in UTC. Sunlight and optical visibility are not inferred. Dynamic tracks are computed on demand. No 2D tile service was selected.
5. [Blackbox](screenshots/quiet-blackbox-dark.png) records locally, offers redacted JSON and coordinate-free satellite CSV, and replays stopped sessions at 1×, 5× or 20×. Seeking rebuilds from the prefix to preserve GSV state and can take time on long files. TTFF is the receiver session value, which can precede recording. Legacy summary fields stay unavailable.
6. [Diagnostics](screenshots/quiet-diagnostics-dark.png) separates device logs from NMEA. Position-bearing sentences are hidden by default. Disable privacy only in a trusted environment. WebSocket and state APIs still carry full local telemetry. Keep the server bound to loopback. Raw recordings contain sensitive data.

## Data freshness

Skyfield uses bundled time data and the PC clock. The backend checks the disk cache every ten minutes, with at most one attempted download per group per six hours per cache directory, including failed attempts. Only validated JSON replaces the last file. Displayed age measures time since download, not element epoch. Old elements can cause large errors, especially after ISS manoeuvres. Avoid obstruction conclusions with stale data. No observer coordinates are sent to CelesTrak.

## Verification

Run from the repository root in the project virtual environment.

~~~powershell
python -m pytest
ruff check backend tests
mypy backend/azelia
Set-Location frontend
npm run lint
npm run format:check
npm run build
npm install --no-save --package-lock=false playwright
npx playwright install chromium
Set-Location ..
python tests/visual.py
~~~

The visual harness disables external GP downloads, uses an isolated simulator and a test-only route that feeds synthetic GSA/GSV bytes through StreamFramer. It asserts checksums and takes privacy-on screenshots. These images demonstrate UI behavior only. The committed Space image shows the grid fallback. A build with Cesium assets must produce a viewer canvas.

Before release run the Skyfield reference case, a connected CelesTrak cache fill followed by offline restart, a full Cesium build and the visual test on WebGL hardware. Check CPU while idle and frame pacing on the target laptop. Follow the outdoor checklist in TESTING.md.
