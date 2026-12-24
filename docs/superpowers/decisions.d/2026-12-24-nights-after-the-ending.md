# The giant comes last, and the nights go on after the ending (2026-12-24)

A reader played the new story in its order and found it breaking its own word in two places.

**The giant waits for its turn.** The last spade of the fifth place woke the giant, and whoever beat it there was told that the ring was
whole with the Shadow Dragon still alive. The giant now sleeps until every place is mended and the dragon has fallen (`mapped` in
`missions/giant/run.ts`), so the last spade brings up the pirates' own chest. For a player whose dragon fell early, the last spade
still wakes it. A giant woken before its time in an older save sleeps on as it was left; one beaten before it stays beaten, and that
world's ending is shown when its dragon falls. `dragonFell` no longer takes a won world as word that the dragon is dead: loading a save
gives an old win its dragon (`game/bossPersistence.ts`).

**Nights stay after the ending, on purpose.** There is play after the story, monsters and all. The words had promised peace ("the dark
will not come back", "I slept all night, and nothing came"), so the words changed and the nights did not: the ring ends the Shadow
Dragon's dark, what is left of it still comes out at night, and the fire keeps its keeper. A new line may be proud, and may not
promise a quiet night.

**One next thing, held in one place each.** `ground` (game/road.ts) says when the place under the player speaks in place of the road: when
they look for it, or have been inside and not finished. `roadLine` (world/roadLine.ts) is the line itself, which the screen, the
Journal and Old Pike all say. `settled` asks whether a night is behind the player, `begun` whether Pike, Mara and that night are told:
an older world has the first without the second, and keeps its powers and its map while it owes them a visit.
