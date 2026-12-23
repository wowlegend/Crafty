# The title's meadow moves (Dec 23)

`ui/title/living.ts` moves the still that stands on the title: one pass bends grass and leaves, drifts clouds and their shadows and lets
the gold breathe, from the picture and a small map of depth and give beside it. A live 3D meadow there would have cost the player's own
world its loading time and a phone its battery; this costs about 2 % of an M1.

- It starts once the player's world stands (`isSpawnChunkLoaded`), so it never competes with it, and its files are asked for at low priority.
- It keeps the still where motion is turned down, where the browser has no real graphics card, and on a machine that takes twice the time
  it is given. 30 pictures a second, 12 after half a minute untouched, none after five; all is given back when play starts.
- The wind's phase follows depth only a little: with more, neighbouring blades at different depths went different ways and tall grass curled.
