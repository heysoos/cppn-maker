<p align="center"><img src="docs/images/logo.png" width="96" alt=""></p>
<h1 align="center">CPPN Maker</h1>
<p align="center">Layered generative art from small neural networks, at any resolution.</p>

![The CPPN Maker window](docs/images/app.png)

A CPPN is a small network that turns a position into a colour, so its picture has no fixed size:
the same layer renders as a thumbnail or a 36-inch print. CPPN Maker stacks these networks as
layers with blend modes, masks and paint, trains them toward images, and exports 16-bit TIFF.

## Install

Install [uv](https://docs.astral.sh/uv/getting-started/installation/), download
`cppn-maker-<version>.zip` from [Releases](https://github.com/heysoos/cppn-maker/releases),
unzip it, and in that folder run:

```powershell
uv sync
uv run cppn-maker app
```

uv fetches Python 3.12 and PyTorch. On Windows and Linux that is the NVIDIA build, which falls
back to the CPU without an NVIDIA card. Tested on Windows with an NVIDIA GPU.

**From source** also needs Node.js, to build the interface:

```powershell
git clone https://github.com/heysoos/cppn-maker.git; cd cppn-maker
uv sync --extra dev
cd frontend; npm install; npm run build; cd ..
```

## Use

### The app

```powershell
uv run cppn-maker app        # add a .cppn path to open a project
powershell -ExecutionPolicy Bypass -File scripts\make-shortcut.ps1 -Desktop   # a shortcut to double-click (Windows)
```

- **Layers**: CPPN, image, paint and fill (colour or gradient) layers with blend modes, opacity, masks and clipping.
- **Network**: presets, seed, zoom, input formulas, layer widths and activations. Randomize, or lock what should stay.
- **Train**: pull a layer toward an image, a style, or other layers marked as target, while keeping its original look.
- **Export**: PNG or 16-bit TIFF at any size, whole or one file per layer.

Controls and shortcuts are in the [guide](docs/guide.md).

### Command line

```powershell
uv run cppn-maker new out\print.cppn --width 7200 --height 10800 --layers 3 --seed 11
uv run cppn-maker info out\print.cppn
uv run cppn-maker export out\print.cppn out\print.tif --supersample 2
uv run cppn-maker export out\print.cppn out\small.png --width 1200 --format png8
```

`cppn-maker <command> --help` lists every option.

### With Claude

`cppn-maker mcp` serves the engine to Claude over the Model Context Protocol: it can open a
project, try variations, train, look at the results and save candidates. See the
[MCP guide](docs/mcp.md).

## Presets

![The built-in presets](docs/images/presets.jpg)

Twenty-one networks from the web version, plus shape presets and any you save yourself.

## Development

```powershell
uv run pytest
cd frontend; npm test; npm run check:theme
```

The design is described in [docs/superpowers/specs](docs/superpowers/specs/2026-12-13-cppn-maker-design.md).
