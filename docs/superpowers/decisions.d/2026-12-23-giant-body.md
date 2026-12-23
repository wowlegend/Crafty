# 2026-12-23: the giant's body

The last boss is a crab with an island for a shell (`missions/giant/`). Its model is made by `scripts/art/giant/`, in numpy, from the
numbers in `plan.ts`, which are also its collider: the ground a player walks on is within 0.10 m of the outline, the cliffs within 0.28 m.

- **Four draws for the whole creature:** ground, shell, leaves, light. Everything hangs on one skeleton with one bone a vertex, so what
  moves, opens or breaks is a bone, and a state that is not shown is a bone of size zero.
- **The file keeps each part once.** A leg, a boulder or a spray of leaves is stored one time with the places it stands in, and
  `body.ts` puts them together at load: 51 thousand triangles kept, 111 thousand drawn, 0.6 MB gzipped.
- **The light is its own draw, added over the rest.** Crystals, cracks, eyes: a vertex's tint is its brightness. No transmission.
- **Grain underfoot.** The ground's picture has 60 texels a metre, which is right from the sand and soft from standing height, so one
  small grey picture of stone, turf and sand is laid over it 26 times. It is GLSL in `body.ts` and nodes in `bodyNode.ts`.
- **Rematch coats are painted at load** from the coral one through a colour table, so they cost no download.
