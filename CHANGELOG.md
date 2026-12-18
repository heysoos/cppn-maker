# Changes

## 0.2.1

Projects from 0.2 open and look the same. Tidier panels; nothing added or taken away.

- **Section rail** in Network and Train: one section at a time, picked from icons at the left, so
  Output and Weights are one click away instead of at the bottom. The diagram, and Start with the
  loss chart, stay on top.
- Network sections are now Presets, Inputs, Output, Architecture and Weights. Fourier features and
  the latent moved into Inputs.
- **Equation editor**: the Editor button opens the inputs in a larger window with the helper
  functions, Randomise picks from, Fourier features and the latent.
- Thinner sliders with a knob; related sliders sit in pairs (input and latent scale, patch sizes,
  noise, Fourier count and scale, sine ω).
- Sub-labels are small capitals with a hairline, so sections read more clearly.

## 0.2.0

Projects from 0.1 open and look the same.

### Effects

- **32 layer effects**, stacked as a chain of small pictures: colour (Tone curve, Levels, Hue /
  saturation, Gradient map, Posterize, Dither…), blur, edges, alpha, shape (Stroke, Drop shadow,
  Glow), distort (Mirror, Twirl, Ripple, Polar, Repeat) and stylise (Halftone, Grain, Pixelate…).
- **Training sees effects**: a layer learns to look right after its effects, e.g. bold shapes
  through Threshold, symmetry through Mirror.
- Colour settings are now effects, so they can sit anywhere in the chain.
- Apply bakes effects into pixels; All effects (Tab) searches every effect.

### Weights

- **Starting weights**: seven ways to draw them (Classic, Normal, Orthogonal, Student-t, Sparse,
  Xavier, Kaiming), each shown as a picture, with a spread pad and a live preview.
- **Weights drawer** under the canvas: every weight, how far each has moved, and its gradients,
  with traces over the run, in colourblind-safe colours. Drag a neuron to scale it, click it to
  edit weights by hand.
- **Restore points**: back to the seed, the preset, or where training stopped.
- **Learning rates per column, neuron or weight**, and freezing, set by dragging in the drawer.

### Colour

- Output tiles: RGB, HSV, OKLab, Palette, each with an optional Alpha.
- **Palette window**: presets, harmony wheel, cosine waves, colours picked from a picture.

### Training

- Goals as tiles, each with a live chart of what it compares.
- Drawn patches: outline the parts training should look at closely.
- Warmup, cosine schedule, gradient clipping, weight smoothing, sharper (absolute) and
  multi-scale image errors, coarse-to-fine Fourier waves.
- Steps too big for video memory run in chunks instead of failing.

### Network

- New activations: gauss, Gabor, FINER, and multiplicative filter networks (MFN).
- Fourier waves as in Tancik et al. (Gauss, Even, Grid, Octaves).
- Image inputs: feed an image or another layer into the network.
- The latent is a circle of spokes you draw across.

### Painting and layers

- Brush tips (soft, airbrush, chalk, spatter…), eraser, marquee selection, fill and gradients.
- Rasterize and Apply mask turn live layers into paintable pixels.
- Masks from another layer or the layer itself; solo layers; Ctrl+T transform box.

### App

- Help bar under the canvas, Open recent, double-click a `.cppn` to open it.
- Windows move by their title bar and reopen where you left them.

### For Claude (MCP)

- New commands: effects (`add_effect`…), weights (`set_weights`, `scale_weights`,
  `reset_weights`), rates (`set_rate`, `reset_rates`), `rasterize_layer`, `apply_mask`, `fill`,
  `clear`. See `docs/mcp.md`.

## 0.1.1

Install with uv from a release zip.

## 0.1.0

First public release.
