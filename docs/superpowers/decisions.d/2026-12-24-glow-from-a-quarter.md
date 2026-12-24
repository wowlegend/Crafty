# The glow is drawn from a quarter of the canvas

three's BloomNode worked at half of the canvas: 57 MB of targets at 3456 by 2234, for a finest blur of four points. `render/glow.ts`
draws the same five rings (widths, weights, threshold) from a quarter down, each ring kept as coarsely as its blur can hide:
a quarter of the memory and of the reads. Drawn side by side with sparks of 2 to 90 points, the two differ by 1 of 255 on average.

A ring's first pass reads a picture twice as fine as itself, so there a read may not stand for two texels: it falls between them,
and a spark's glow came out striped.
