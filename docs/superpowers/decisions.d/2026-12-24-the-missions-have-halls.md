# The Sunken Bell and the Mirror Shrine have halls

- Both were bare blocks under one brick picture. Now each is a building: the Bell a drowned temple with eight columns, a ribbed vault and sea-glass windows, the
  Shrine a temple of the sun in white marble with pilasters, coffered ceilings and two-coloured floors.
- The blueprint's blocks stay what a player stands on, climbs and digs. A hall is laid over them by masons (`missions/halls/mason.ts`, `carving.ts`), who write
  plain arrays, so a worker makes it (`halls.worker.ts`). Until it is there the blocks are what is seen. Only the Bell's slanted walls and columns, which stand
  off their blocks, have bodies of their own (`BELL_SOLIDS`).
- The light in them is worked out by the mason, corner by corner: how open a place is, whether the sun can come there, and what its lamps lay on it. A frame pays
  two reads of a photograph for a point. No shadow map is trusted under the ground: the sun shone through twenty metres of hill.
- A stone's photograph is laid from the one side it looks to most, not blended from three: every stone is a flat face, so nobody can see the difference.
- The old dressed stone (`stonework.ts`) is gone, and the mission's still water is a flat sheet whose material ripples, not a grid moved on the page every frame.
- The Rift's floor is the plates its golden cracks break it into, each its own way round (`rift/plates.ts`, `public/rift/plates.png` from `scripts/art/bake-rift.py`).
  One photograph over fifty metres showed its rows.
- The Shrine's rooms are made one by one, and only those are drawn that the eye could look into through doors that stand open.
- In a room without a view the open country is not drawn (`render/country.ts`, `halls/ShutIn.tsx`). It was all still there behind the walls, grass, woods, sky and shadows, and most of a frame.
  From where the country can be seen is worked out once from the blueprint, every door open and everything diggable dug (`halls/sight.ts`).
