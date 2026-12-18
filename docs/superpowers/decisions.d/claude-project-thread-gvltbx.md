## 2026-12-17 (World W2 U5: smooth ground is the default) — [KEVIN] "Smooth land"

D+1. **Natural ground is smooth by default; `?ground=cubes` keeps the cube world.** Kevin picked "Smooth land" on
     2026-12-13 (item 647 shipped it behind `?ground=smooth`). `world/groundMode.js` now answers cubes only for the
     exact `?ground=cubes` and smooth for everything else, a missing `location` included; placed blocks stay cubes.
     The flip waited on the e2e suite and real-GPU frames passing with smooth on: the look frames and the look judge
     passed on the first run, and the suite named five things that read whole-number ground (item D+2). Closes
     `REVIEW:world-w2:default-on` and `REVIEW:world-w1:smooth-land`.

D+2. **What the first smooth-on run found, and what changed.** One was the game's: the dragon's smash took the block
     under the ground probe's height rounded, less one, which on smooth ground beside a higher column is the air over
     the ground (16 of 20 cells broke in the verb-ledger gate); `world/smoothHit.js` `groundCellUnder` keeps the face
     rule for whole-number heights and steps down through empty cells otherwise. The rest were instruments that
     assumed cubes: mob-floor and ore-glow handed `place()` a cell's centre (now its floor face, which means that
     cell on either ground), the verb-ledger gate measured against whole-number faces (now the terrain's own height
     and the cell a debris-free ray takes), place-clear-of-player wanted the probe exactly on a top face (now within
     0.75 of it), and world-hitstop spawned due east of the player, a spot the spawner refused (now the first spot on
     a ring it accepts). Why that spot was refused is a row of its own (`REVIEW:world-w2:spawn-refused-east`).
     The run after main's First Night batch merged found one more, in the game: a mob's floor walk counted faces down
     a column as alternating top, bottom, top, but where a cube meets natural ground (a dungeon's stone against the
     rock, a trunk's foot) the cube's face and the smooth surface lie back to back on one plane, so the count flipped
     and the nearest dungeon room read as a wall (dungeon-guardians: "the room's chunk never gave a floor"). The walk
     now reads which side of each face its cast met (Rapier numbers a back-face hit past the mesh's triangle count)
     and skips a face that leaves it on the same side (`game/mobFloor.js` columnFaces, `world/mobFloorProbe.js`;
     gate `tests/gates/smooth-ground-floor-gates.test.js` over the worker's own chunks round that room).
     Two more were instruments. place-clear-of-player stepped 0.01 m out along the hit's normal to name the cell a
     right click fills; on a slope that is the solid cell under the hit, so it watched a cell the game never filled
     and read a click that placed (and spent) as refused. The cell is now one function, `world/buildTarget.js`
     `placeTarget`, which `placeAtHit` places into and the build ray hands out as `placeCell` for the specs to read
     (gate `tests/gates/place-target-gates.test.jsx`). And lantern-ward-lend (h)'s player died early on day 2; the
     death shut the input gate, which the beat's keep-alive respawn never reopened, so the clock stood still before
     night 2. The keep-alive now reopens it as `startPlayActive` does; the dev bridge's `readActiveLog` named the
     drop (night deaths themselves are `REVIEW:first-night:j1-pressure`).
     The run after #137 merged found the same back-to-back faces in a second reader. Whether a cell is solid ground
     (`game/formFit.js` cellSolid, read by the load fit and the stuck-in-rock watch) counted the faces a ray up the
     cell crosses; under the Hearth a cube's foot lies inside the smooth ground and the smooth field draws no face under
     its lowest ground, so the count read the rock as open and a load stood the player in it (quest-text's zombie was
     staged on a floor the player stood under, and the click missed). The read is now the winding number of a vertical
     line: every face over the cell, plus one for a face looking up, minus one for one looking down, solid above zero,
     from each trimesh's own triangles (indexed once per collider), because a cast meets only one of two faces on one
     plane. Round the Hearth the count misread 5,677 cells of smooth ground and the new read none more than two cells
     from a column's top (gate `tests/gates/cell-solid-smooth-gates.test.js`, cube ground as the truth).

D+3. **Reflection, and the process fix.** Every one of the five failures was an instrument written against one ground
     that read the ground's shape as a constant: a whole-number face, a cell centre that only cubes make unambiguous,
     a spawn spot that happened to be open. The switch existed for a week before the default flipped, and none of
     those tests ran under it, so the first smooth-on CI run was where they surfaced, one PR from landing. The fix
     for the next ground or renderer change is the same shape as this one: flip the switch in a draft PR first and
     read the whole suite before building more on it. Here the cost was one CI run; the dragon's smash would have
     shipped aiming at air. The second half of the fix is structural: a spec that needs the game's answer (which cell a
     click fills, why the gate fell) reads it from the game (`placeCell`, `readActiveLog`) instead of keeping its own
     copy of the rule, because a copy is exactly what goes stale when the ground changes. Three rounds of red here
     were spent on copies, not on the game.
     The last red was not the ground at all: under pointer lock Playwright's move to the click point is itself a look,
     and it turned the camera to the pitch clamp between (g)'s aim and its right click, so the place verb was handed
     the cell under the feet. talents.spec.js and (e) had already learned to aim on the click's own mousedown; the lantern placing (now beat (j)) now
     does too. The same turn very likely explains `REVIEW:first-night:g-click-mines-underfoot` (a left click that
     mined below the feet), which makes it a test artifact rather than a game bug; that row's lane can confirm it the
     same way. The rule for every real click a spec aims: set the aim in a capture mousedown listener, never before.
     The cell reader was the mob floor's twin and the mob floor's fix did not look for it: when a fix changes how a
     shape is read, the same commit searches for every other reader of that shape (here every TriMesh cast) and gates
     each one against the same truth.

D+4. **The e2e runs in 12 shards, not 10; the 35-minute cap stays.** With #137's lantern-by-hand merged, shard 6/10
     ran 34 of its 35 minutes on a first pass (#137's run 50182713414), so a single retry anywhere in it cancelled the
     shard and lost every verdict in it: #132's run 50193803516 had every test of shard 6 green, lantern-by-hand and
     light-script each on a retry, and concluded cancelled. A wider cap is the "widened timeout" CLAUDE.md forbids;
     more shards cost nothing (the repo is public) and cut each by a sixth. Both first tries are open rows: the
     lantern-by-hand boot ran past its 120 s on the smooth ground twice, and light-script runs 6.5 to 7.4 minutes of
     its 7 (`REVIEW:ci:shard-headroom`).
