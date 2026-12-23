# What the Three Maps mission stands in the world

Written with the ship's kit (`../ship/kit.mjs`, whose README says how a stuff, a plank and a rope are made), so that it all wears her one
sheet and her one material: a mesh a part, no textures of its own.

    node frontend/scripts/art/maps/build.mjs [isles|cove] [--no-ao]     # 15 s each; --no-ao for 1 s

- `isles.glb`: `wreck.mjs` (to the numbers of `src/missions/maps/props/wreckShape.ts`, which her walls read too), `small.mjs` (chests, fire
  basket, bottle, the X) and `jaw.mjs` (Skull Rock's gate; clay). `cove.glb`: `tavern.mjs`.
- `tavern-stone`, `jaw` and `jaw-teeth` are stone: they carry only their shade, and the game lays `render/surface.ts`'s rock on them.
- `../ship/pack.mjs` bakes the shade and packs the file; `light: true` keeps places and colours coarser than the ship's, a third off the size.
- The old captain is a sculpture (`../sculpt/cast/captain.py`): `bake.py captain ../../../src/missions/maps/props/models/captain.glb --size 512
  --tris 12500`. His clips are `idle`, `wave` and `joy`, which is his talk.
- Coins, fire, fog, glints and the torn map are the game's own (`src/missions/maps/props/`): drawn many times or painted in memory.
