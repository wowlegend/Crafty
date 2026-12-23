# The crosshair names the click

**The crosshair shows what a left click will do: an X in the danger red over a mob or the dragon the click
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
