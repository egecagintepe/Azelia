# Changelog

## v0.3.0 — Earth View + Quiet design
- Full-screen CesiumJS 3D Earth View home screen with day/night Sun lighting, atmosphere glow, starfield, real-scale LEO/Starlink/GPS layers, line-of-sight rays, and "Descend" transition to Sky Dome.
- "Quiet" design system: self-hosted Inter Variable typography with tabular numerals (`tnum`), System / Light / Dark / OLED themes, 6 accent colours, Radix UI primitives, Lucide icons, and spring physics (`motion`).
- Moved CelesTrak GP caches to `cache/` (separate from `recordings/`), added committed offline OMM test fixtures, and added realistic u-blox NEO-6M cold/warm/hot TTFF profiles.

## v0.2.0 — Orbital
- Added `skyfield` + CelesTrak GP orbital propagation, ghost satellites, ISS sub-point and pass prediction, obstruction sky-mask, geometry-driven simulator, and offline Natural Earth II Cesium globe.
- Verified orbital predictions independently against GPSTest (`docs/TESTING.md`).

## v0.1.3
- v0.1.3 — Project renamed from SKYNET to Azelia.
