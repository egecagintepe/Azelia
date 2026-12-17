# Security Policy

## Reporting a Vulnerability

If you discover a security or privacy issue in Azelia, please **do not** open a public GitHub issue.

Instead, report it privately via GitHub Security Advisories (**Security -> Advisories -> Report a vulnerability**) on `egecagintepe/Azelia`.

## Privacy & Local-Only Design

- Azelia binds to `127.0.0.1` by default and never transmits observer coordinates to CelesTrak or any third-party service.
- Optional API tokens (e.g. `AZELIA_CESIUM_ION_TOKEN`) belong exclusively in a git-ignored `.env` file.
- Session recordings (`recordings/`), orbital caches (`cache/`), and `observer.json` are git-ignored.
