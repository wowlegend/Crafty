## 2026-12-23 (the dive bites from the ground) — [LOOP]

D+1. **The phase-0 dive-bite starts only once the dragon is over ground, not while it still hangs over lower ground
beside the player** (frontend/src/game/dragonMoves.js canStart). The dive brings the dragon to the player's feet plus
1.2 m; approaching the Hearth's pad from below its terrace, it reached bite range 4 to 5 m out while more than 3 m
over the ground under it, so it bit from the air, out of a ground fighter's reach. dragon-fight.spec's free-flight case
caught it on #158's head and on #160's, three attempts each, after passing on main's last run: the approach bearing
follows the orbit's clock, so which side it came in from varied. It now flies on in, still toward the player, until
it is over ground and bites there. Gate: dragonMoves.test.js "the dive-bite", red with the line removed. Reflection:
a game rule read from two places (in reach, and down) was checked by the browser test only, at whatever bearing a run
happened to give it; the rule now lives where the move starts, with a unit case at the bearing that broke it.
