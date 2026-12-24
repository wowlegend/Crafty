# What the wind moves says how far it went (2026-12-24)

The picture is rebuilt over time from two thirds of its points (`steadyTaau.ts`), and that filter looks for each point where it was a
picture ago. Grass, leaves, flowers and near trees told it they had stood still, so in any wind a blade was the mean of several places: soft,
short and speckled, while with the wind off the same blade was whole. Now each says where it was:

- The grass and the real leaves (`render/sward/`) are placed twice in the vertex stage, by the wind and the walkers of now and of the last
  picture. How far that is on the screen goes into a third small picture (two bytes a point), and `swardMaterial.ts` hands it on.
- Flowers, bushes and trees (`coverPropNodeMaterial.ts`, `treeNodeMaterial.ts`) set `positionPrevious` from the wind of then
  (`windWas`), only where a picture over time is being made.
- What was drawn so far is read, where a point has moved, as a curve through sixteen points (five reads) and no more as the mean of four: that
  mean, taken picture after picture, wore moving blades down to half their sharpness.
- A point that has just come into sight has no past. It took its one ray as it was, which left dark specks all over moving grass; now what
  stands about it softens it. And what stood well before all that is there now, wider than a thread, has moved off: a stem drags no veil. The hero, who goes
  with the eye, has not: what was before is taken as standing in the world or going along, whichever is further.

Two things found on the way: a blade's flutter was timed by its place in the world times the wind's own direction, so far from the middle of the
map every blade trembled out of all time; it goes by a fixed direction now. And flower stems are lit as the blades round them, not as black
wires against the sun.
