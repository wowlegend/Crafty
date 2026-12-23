# The finish the picked look asked for, and grass without black dots

- **Measured, not judged by eye alone.** The greens of the picked picture and of ours were compared by share of the frame:
  our darkest two in a hundred pixels stood at 22% of white where the picture's stand at 7%. Contrast is now spent on the
  shade, mostly by brightness, so a leaf keeps its hue (`render/toneCurve.ts`). Taking colour out of bright greens instead
  turned the meadow to mint.
- **Black dots in grass came from two places.** The soft shadow filter laid its plane by the bumped normal, so every ridge
  of bark shaded itself (`sunShadowFilter.ts` now takes the shape's own facing). And three's temporal filter undershoots
  beside a bright blade, clamps that to the darkest pixel about it and locks it into history as a thin feature:
  `render/steadyTaau.ts` replaces that one step. Dark specks per thousand pixels on one meadow frame: 7.8 to 0.4.
- **Air by day takes some of the sky's blue**, not only its palest band, or hills a kilometre off go to milk.
