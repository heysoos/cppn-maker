# CPPN Maker

Layered CPPN art: generate, train, composite and export at any resolution.

Design: `docs/superpowers/specs/2026-12-13-cppn-maker-design.md`

## Setup (Windows, NVIDIA GPU)

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install --upgrade pip
.venv\Scripts\python -m pip install torch==2.8.0 --index-url https://download.pytorch.org/whl/cu129
.venv\Scripts\python -m pip install -e ".[dev]"
```

## Tests

```powershell
.venv\Scripts\python -m pytest
```
