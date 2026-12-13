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

## Command line

There is no app window yet; the engine is driven from the command line.

```powershell
# measure render speed on this GPU and remember it
.venv\Scripts\cppn-maker bench --save

# a random 24 x 36 inch project at 300 dpi with three layers
.venv\Scripts\cppn-maker new out\print.cppn --width 7200 --height 10800 --layers 3 --seed 11

# what is in it
.venv\Scripts\cppn-maker info out\print.cppn

# 16-bit TIFF for print (opens in Photoshop), antialiased
.venv\Scripts\cppn-maker export out\print.cppn out\print.tif --supersample 2

# a quick small PNG, and each layer as its own file for restacking in Photoshop
.venv\Scripts\cppn-maker export out\print.cppn out\preview.png --width 1200 --format png8 --layers-dir out\layers
```

Export sizes: `--width`/`--height` in pixels, or `--print 24x36` (inches) with `--dpi`. Presets for
`new --preset`: default, wide-narrow, bottleneck, soft, deep, zigzag, tiny, fourier.

## Tests

```powershell
.venv\Scripts\python -m pytest
```
