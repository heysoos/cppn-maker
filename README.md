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

## The app

```powershell
# once, and again after changing anything in frontend/
cd frontend; npm install; npm run build; cd ..

# open the window (add a .cppn path to open a project)
.venv\Scripts\cppn-maker app
```

For something to double-click, make a shortcut (no console window, with the app's icon):

```powershell
scripts\make-shortcut.ps1 -Desktop     # or -StartMenu, or no switch for this folder
```

It runs `.venv\Scripts\cppn-maker-app.exe`; if the app fails to start, the reason is shown and
written to `%USERPROFILE%\.cppn-maker\app.log`.

`cppn-maker app --browser` uses your web browser instead of a window; `--no-window --port 8765`
only starts the engine. The engine answers this computer only.

- **Layers** (right, top): add CPPN or image layers, drag to reorder, double-click to rename, set
  blend mode and opacity. These, masks, colour adjustments and moving a layer never re-render the
  network; the picture is recomposited on the GPU from what is already rendered.
- **Network** tab: every value is a one-line meter: drag the row to change it (Shift for fine),
  click the number to type, right-click to reset, Alt-click to lock. **Randomize** rolls seed,
  shape, inputs, zoom and latent in one undo step and leaves locked settings alone; each section
  has its own dice. **Inputs** are up to eight formulas over `x y r a` (the website's expression
  language) with thumbnails. **Presets** are pictures of this layer in each preset's network; save
  your own. The layer stack shows what goes in, one width meter per layer, and what comes out.
- **Layer** tab: position, colour adjustments, and a mask imported from a greyscale image or a
  PNG/TIFF with transparency.
- **Train** tab: add objectives (match an image by colour, brightness or structure; match a style
  image; match a spectrum), set their weights, press Start. The loss chart updates live; learning
  rate, weights and every other setting can be changed while it runs; Pause, Resume and Stop at any
  time. Each run is one undo step, and trained weights are saved with the project.
- **Tools**: move (V), rotate (R, Shift for 15° steps), scale (S), pan (H or hold Space); wheel zooms;
  Ctrl+0 fits. Arrow keys nudge. Ctrl+Z / Ctrl+Y undo and redo, Ctrl+S saves, Ctrl+E exports.
- Unsaved work is autosaved every two minutes and offered back after a crash.

Themes live in `frontend/src/themes/`: copy `darkroom.css`, change the values, and list it in
`index.ts`. `npm run check:theme` fails if a colour is written anywhere else.

Front-end checks: `npm test`, `npm run build`, `npm run check:theme` (in `frontend/`).
`window.__cppn.readComposite(region)` in the page returns the WebGL composite, for comparing with
the engine's `GET /api/debug/composite`.

## Command line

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
