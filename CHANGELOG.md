# Changelog

## v0.3.3 — Polish
- Unified `0.3.3` as single source of truth in `pyproject.toml`, read via `importlib.metadata` in `azelia.__version__`, `/api/health`, and the UI footer.
- Replaced generated raster logo with hand-written transparent SVG logos (`azelia-logo-dark.svg` / `azelia-logo-light.svg`), `<picture>` theme switching in `README.md`, and `favicon.svg`.

## v0.3.2 — Public alpha
- Polished `README.md` with alpha/CI/licence badges, hero screenshot, status summary, validation links, wiring diagram, and hardware-free `azelia simulate` quick start.
- Added `SECURITY.md`, `CONTRIBUTING.md`, GitHub issue templates, and weekly Dependabot updates (`pip` + `npm`).

## v0.3.1 — Public prep
- Rewrote `docs/THIRD_PARTY.md` with complete backend/frontend licences, CelesTrak fixture/cache terms, and optional `.env` imagery providers.
- Settings observer fields now start empty with placeholders and inline range validation (never prefilling Greenwich).
- Added full-history `gitleaks` secret-scanning job to GitHub Actions CI.
- Added SVG hardware wiring diagram (`docs/img/wiring-mega-neo6m.svg`), validation summary in `README.md`, and pruned obsolete v0.2 screenshots.

## v0.3.0 — Earth View + Quiet design
- Full-screen CesiumJS 3D Earth View home screen with day/night Sun lighting, atmosphere glow, starfield, real-scale LEO/Starlink/GPS layers, line-of-sight rays, and "Descend" transition to Sky Dome.
- "Quiet" design system: self-hosted Inter Variable typography with tabular numerals (`tnum`), System / Light / Dark / OLED themes, 6 accent colours, Radix UI primitives, Lucide icons, and spring physics (`motion`).
- Moved CelesTrak GP caches to `cache/` (separate from `recordings/`), added committed offline OMM test fixtures, and added realistic u-blox NEO-6M cold/warm/hot TTFF profiles.

## v0.2.0 — Orbital
- Added `skyfield` + CelesTrak GP orbital propagation, ghost satellites, ISS sub-point and pass prediction, obstruction sky-mask, geometry-driven simulator, and offline Natural Earth II Cesium globe.
- Verified orbital predictions independently against GPSTest (`docs/TESTING.md`).

## v0.1.3
- v0.1.3 — Project renamed from SKYNET to Azelia.
