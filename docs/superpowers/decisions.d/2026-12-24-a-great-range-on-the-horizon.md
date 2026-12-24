# A great range on the horizon, and gullies on the game's own mountains (2026-12-24)

Next to the picture Kevin picked, the widest gap left was the distance: past the last hills there was only sky, and the game's own snowy
heights were smooth as cream.

- **The range** (`src/world/farRange.ts`) stands four to nine kilometres off all the way round, with two massifs and gaps between. It is raised, worn
  down by a million drops of rain, lit and painted beforehand (`scripts/art/bake-range.py`), because nothing that far off moves against
  itself. A frame reads two pictures a point: one holds its colour and the air before it, the other the sun on it at four hours, so its
  shadows go round with the day. It is drawn after the land, where nothing stands before it, and rain hides it: the air of a storm is paler than its
  clouds, and the range stood before them cut out of paper.
  It never comes nearer: it is the frontier's edge, not a place. Two passes are left in it, where the sun rises and where it sets, and the
  shafts of light go out with the sun behind a ridge (`render/rangeLook.ts`), though the range stands in no depth.
- **The gullies** (`src/world/farCrags.ts`) are one repeating tile, a tilted plane cut by rain, made in the far land's worker in a third of a second after the land
  is up. `farGround.ts` lays it on steep snowy and bare ground from 260 metres on: crests bare, snow between. No download, and no picture more
  to bind: it is a third layer of the one that holds crowns and tufts.
- The range's pictures (830 KB, 270 on a touch screen) are asked for once the world has been seen, and it fades in.
- A real mountain mesh out there was not worth it: 30,000 triangles for less detail than the painting, and its shadows would need a map of their own.
