# Where the ground is, without a physics ray

Every hostile mob that has noticed the player asks for the floor of 81 columns, fifteen times a second, and each answer was
one to four Rapier rays: with 20 mobs about 6 to 9 ms of a tick on the main thread, with 60 about 25.

**The floor and the top of a column now come from the chunks' own triangles** (`src/world/groundIndex.js`). The main thread
already holds the arrays each trimesh is made from, so a vertical line is met with the few triangles over its column. A
column's centre, which is where the AI grids ask, keeps its faces until its chunk's mesh or a placed cell over it changes.
The same tick is about 0.4 ms with 20 mobs and 1.1 to 1.6 with 60. Loot, XP orbs, leg IK, rain, spawns and the quest
markers ask the same two functions, so they stop casting too (0.7 us a question against 2.5).

**Rejected: a compact floor list from the terrain worker.** On smooth ground a floor slopes inside a column, so a list per
column answers only its centre; the triangles answer anywhere, and nothing new crosses the worker.

**Fixed on the way:** where two faces lie back to back on one plane (a tree's foot on the ground, a room's ceiling against
rock) a ray meets one and steps past the other, then reads the rock below as air down to the next cave. The index reads
both. It is under half a percent of columns, and only a mob inside rock or in a low cave under such a pair can tell.
A probe also answers under capture now, and in the frame a chunk lands, because it does not wait for a physics step.

Given up: the two answers no longer come from the engine the player stands on. `tests/gates/ground-index-gates.test.js`
holds them to its rays over the worker's own ground, through edits, unloads and placed cells.
