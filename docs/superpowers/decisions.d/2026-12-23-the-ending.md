# The ending: the treasure wins the game, and the player chooses how to go on

- **The game is won when the treasure on the sleeping island is taken**, not when the first dragon falls. The dragon is the
  last great step before it: its death pays as it did, says so in one card across the sky (`missionCard` with `grand`), and
  points on. `store.gameWon` means the treasure.
- **One switch.** `missions/story.ts` `giantEnds()` says whether the giant is in the game; `story.test.ts` fails unless it
  agrees with `missions/list.ts`. It is a constant because a save loads before the missions' chunk does. While it is false the
  dragon's death still ends the game, with the same screen in the dragon's words.
- **Old saves.** A world won by its dragon loads as not yet won once the giant is live, so its treasure and its ending are
  still to come; its dragon stays slain, because the load reads the old flag as a slain dragon and the tier has said so ever
  since (`game/bossPersistence.js`). A treasure taken before the dragon was met leaves the dragon to be fought: `gameWon` no
  longer keeps it away, only `bossDefeated` and the tier do.
- **`endingPending` is the one flag** (it was `victoryPending`): a covering surface, never saved, raised by
  `ui/ending/ending.ts` `showEnding()` on each browser for its own player. Nobody can be hurt behind it, since with friends
  in the world does not stop.
- **An ending nobody answered comes back.** The giant's record holds `owed` from the treasure until the world's own player has chosen: a page
  lost in front of it, or a host who was elsewhere when a friend took the treasure, sees it at the next quiet moment, and once answered never again.
- **Three ways on.** Keep exploring closes the screen and nothing else. Play again and New world each make a saved world of
  day one for a new character (`game/newWorld.ts`), on the same seed or a fresh one, after asking again in place; the won
  world is saved first and stays in Worlds. A friend visiting may only stay or go home. A new world's slot is written before the
  switch, so its seed and its place in the list survive a refresh before it was ever played.
- **A stray press loses nothing.** The choices wake when the telling is over and the hands have been still for half a
  second; the first choice and Esc both stay.
- **The picture is a render** (`scripts/art/ending/bay.py`, Blender's Cycles, one wide and one tall), not the live world: the
  treasure can be taken at midnight in a storm, and the last thing a player is shown should be the bay at sunrise every time.
- **Rematches** are numbers in `missions/giant/tiers.ts`: tougher by a quarter a time, one trick more each until all five,
  damage and speed capped, one night's rest and no level asked. The dragon's return asks for nights and levels; this one is
  for fun.
