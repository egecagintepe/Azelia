# Contributing to Azelia

Thank you for your interest in Azelia!

## Development Setup

1. Create a Python 3.11+ virtual environment and install dev dependencies:
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\pip.exe install -e ".[dev]"
   ```
2. Install frontend dependencies:
   ```powershell
   Set-Location frontend
   npm ci
   npm run build
   Set-Location ..
   ```

## Checks Before Opening a PR

- Backend: `ruff check backend tests`, `mypy backend`, `pytest`
- Frontend: `npm run lint`, `npm run format:check`, `npm run build`
- Never commit real coordinates, `recordings/`, `cache/`, `.env`, or API keys.
- Preserve data-source badges (`LOCAL HARDWARE`, `SIMULATED`, `REPLAY`, `ORBITAL CALCULATION`).
