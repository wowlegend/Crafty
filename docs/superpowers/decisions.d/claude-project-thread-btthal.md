## 2026-12-23 (the dive bites from the ground) — [LOOP]

D+3. **The phase-0 dive-bite starts only once the dragon is over ground, not while it still hangs over lower ground
beside the player** (frontend/src/game/dragonMoves.js canStart). The dive brings the dragon to the player's feet plus
1.2 m; approaching the Hearth's pad from below its terrace, it reached bite range 4 to 5 m out while more than 3 m
over the ground under it, so it bit from the air, out of a ground fighter's reach. dragon-fight.spec's free-flight case
caught it on #158's head and on #160's, three attempts each, after passing on main's last run: the approach bearing
follows the orbit's clock, so which side it came in from varied. It now flies on in, still toward the player, until
it is over ground and bites there. Gate: dragonMoves.test.js "the dive-bite", red with the line removed. Reflection:
a game rule read from two places (in reach, and down) was checked by the browser test only, at whatever bearing a run
happened to give it; the rule now lives where the move starts, with a unit case at the bearing that broke it.

## 2026-12-20 (the crosshair names the click) — [LOOP]

D+1. **The crosshair shows what a left click will do: an X in the danger red over a mob or the dragon the click
strikes, a gold ring over a chest that holds things, the plain white cross otherwise** (QUEUE:Q26/a; frontend/src/
input/reticle.js, input/aimContext.js, ui/Crosshair.jsx). The router already chose the verb at the click, and nothing
showed it, so a player aiming past a mob at a wall saw the wall outlined and could not tell the click would swing. The
click and the crosshair now build the router's input with one function, aimContext, so the crosshair cannot promise
a verb the click does not fire; the Player's 150 ms mirror publishes the state and the crosshair sets its own nodes,
with no React render. While the crosshair reads strike, the block outline steps aside (Terrain.jsx), since that click
takes no block. Cost: one 8 m ray and two cone scans every 150 ms, beside the per-frame outline ray. The rest state
draws as before, so the eye frames should not change. Gates: crosshair-verb-gates (router cases, the real Player, the
nodes) and verb-ledger-gates (the outline), seven mutants red; e2e crosshair-verb.spec.js in the running game.
Reflection: the row sat open three months as "desktop polish" while the mismatch it names misleads every fight
beside a wall. Extracting the builder was the point of the fix: a prediction drawn from a second copy of a decision
drifts, so both now read one function, and the gate checks that each drawn state is the verb the router returns.

D+2. **Night 1's flame keeps its drain at a quarter per 9 marcher-seconds (36 to a douse, item 852).** Ten J1 takes
since that change all dipped the flame and held it at dawn: 19.6, 28.1, 21.3, 33.0, 28.1 and 25.8 marcher-seconds on
13687fc9, 13ad9c2b and 36c3531c (on main), and 19.4, 20.7, 31.4 and 12.3 on #158's heads 04dbb28e and ea6a6b6b,
whose diff touches no night code (beacon fade, the dragon's look). None reached 36, so 1/40, which would flatten
the dip on quiet nights, is not needed. REVIEW:first-night:flame-douse-margin closes when #158 lands, since its heads
then join main's history. Reflection: J1 runs only on a PR that touches night paths, so "ten takes on main" counts PR
heads that reached main; an acceptance on a played instrument names the heads it reads, not a branch.
