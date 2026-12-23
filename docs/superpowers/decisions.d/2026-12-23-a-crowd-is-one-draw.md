# A crowd is one draw (2026-12-23)

Every monster and neighbour was a mesh of its own: a picture of its bones to send, a material to check, its shape drawn
again for each of the sun's maps. On a crowded night that was the largest part of what is not the land.

- `render/crowd.ts` gathers them once a frame, after everything stands where it does, and draws each kind at once from one
  buffer that holds every body's bones (from its bind straight to the world) and what the fight writes on it.
- The meshes the game made stay in the scene, seen by no layer: the fight, the flash and the tests go on writing to them.
- Left out, and drawn by themselves as before: toon bodies, what glows, a rank's horns and plates, and allies and hounds that
  thin out before the lens (`alphaHash`), whose dither is tied to their own space.
- Only where WebGPU itself draws. The WebGL canvas never loads it.
- `scripts/perf/split.mjs` is new: the game held still, a frame's script by who asked for it and the card's time pass by
  pass. It says what a change won to a fraction of a millisecond, where a run of play on a rented Mac swings by half.
