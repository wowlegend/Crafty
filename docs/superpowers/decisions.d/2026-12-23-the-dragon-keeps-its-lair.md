# The dragon keeps its lair

2026-12-23. The fight used to go wherever the player went. Whoever died to the dragon rose at the Hearth under a black sky
with its health bar up, its lava at their feet and the dragon on its way; no shrine could be lit until it was dead.

**The fight is held where the dragon woke.** It hunts the living within 100 m of that place (`FIGHT_M`,
`src/game/bossCombat.js`), everyone in a shared world counted. With nobody there it flies home and starts nothing, and after
8 s of world time the fight is over: no bar, no music, no dark. Its wounds stay, as they do when its code fails to load, and
the next arrival goes on with the same fight. The place it woke and not the lair's coordinates, so a test or the lookbook can
wake it anywhere.

**A loaded world has no dragon in the air.** A save made in the middle of a fight brings back the wounds and not the fight:
nothing had put a dragon in the world, only everything that says there is one.

**Given up.** The dragon does not heal. It can be worn down over several visits, as it could before by whoever outran it.

**It dies where it is seen.** VICTORY came up on the killing blow and paused the world under it, so nobody saw the first
dragon fall. It waits for the end of the dragon's death now (`DYING_MS`, 2.4 s on the world's clock, so a menu opened over it
holds both), and the stone that calls the dragon back waits for the same.
