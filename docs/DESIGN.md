# Azelia — "QUIET" Design System (v0.2.2)

Azelia's interface follows a calm, native-feeling observatory aesthetic inspired by Apple Human Interface Guidelines (iOS / iPadOS / macOS): generous whitespace on an 8 pt grid, neutral grouped surfaces, a single user-selectable accent colour, and self-hosted **Inter** variable typography with tabular numerals (`tnum`) for live measurements.

---

## Hard "Do Not" List

1. **No navy / blue-black backgrounds, no neon teal / cyan, no glows, no surface gradients, and no coloured borders on cards.**
2. **No monospace for UI text.** Monospace is strictly restricted to the raw NMEA console and device log.
3. **No ALL-CAPS letter-spaced labels.** Use sentence case everywhere.
4. **No more than one accent colour.** Status colours (green, orange, red, blue) are strictly semantic and tuned per theme for WCAG AA contrast.
5. **No emoji, no decorative icons, no "terminal" styling, and no fake scan-lines.**

---

## Themes & Materials

Users choose `System · Light · Dark · OLED` (persisted locally in `localStorage` with `try/catch` fallback).

- **OLED (`data-theme="oled"`):** `#000000` canvas, `#0B0B0C` primary elevated surface, `#1C1C1E` secondary surface, `rgba(255, 255, 255, 0.08)` hairline separators.
- **Dark (`data-theme="dark"`):** `#1C1C1E` grouped base, `#2C2C2E` elevated cards, `#3A3A3C` secondary fills, `rgba(255, 255, 255, 0.10)` hairlines.
- **Light (`data-theme="light"`):** `#F2F2F7` grouped background, `#FFFFFF` flat cards with subtle elevation shadow, `rgba(0, 0, 0, 0.08)` hairlines.
- **Space stays dark:** The Cesium 3D globe and starfield remain dark across every theme; in Light mode only the UI chrome switches to light.
- **Translucent glass:** Used only on the collapsible sidebar, floating Earth View overlays/drawers, sheets, and toolbars (`backdrop-filter: saturate(180%) blur(20px)` with an opaque fallback).

## Typography & Motion

- **Font:** Self-hosted `@fontsource-variable/inter` (OFL, zero CDN). Live numbers use `font-variant-numeric: tabular-nums` (`"tnum"`).
- **Scale:** Large Title (`34px`), Title 1 (`28px`), Title 2 (`22px`), Title 3 (`20px`), Headline (`17px` semibold), Body (`15px`), Callout (`14px`), Footnote (`13px`), Caption (`12px`).
- **Motion:** Interruptible spring physics (`motion`, 200–350 ms) for page transitions, drawers, sheets, and selection states. Respects `prefers-reduced-motion` everywhere; zero idle CPU/GPU animations.
