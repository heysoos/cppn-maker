## Training through

By default a layer trains through its colour settings and its effects: the picture the goals judge is the one the canvas shows. The "Train through" switch in the Effects tab turns this off per layer. Effects marked "skip" are left out, and "soft" ones train through a smooth stand-in.

Effects that read neighbouring pixels (anything not marked local) need the whole picture, so a layer on Scatter or Patches sampling trains on the full grid while one is on. The Train tab says so, and the run's message says it once. Local effects, such as Threshold, keep scatter and patches.

What we saw training each effect for 300 steps on the CPU (96 by 96, a small net, toward a white disc on black, mean squared error):

- Blur, Choke, Sharpen, Twirl, Mirror: trained steadily, no jumps; the loss fell to a fifth to a seventh of where it began.
- Threshold: trained, with one brief rise in the loss. The stand-in step is at least 0.05 wide; a harder step has no gradient to follow, so keep Softness above zero for training.
- Colour to alpha: trained, but slowly, and it only moves the transparency of the layer, so aim at an image with a clear outline.
- Edges: the losses judge straight (not premultiplied) colour, and the lines are one flat colour, so with "Lines" alone the net gets no signal and the loss does not move. "Lines over layer" trains normally; for lines alone, use an RGBA layer and a goal on its opacity. Very thin lines (the default width at a low training resolution) are less than a pixel wide and give little signal either.
