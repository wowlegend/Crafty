# Old saves

Real saves, each written by the game's own code of its day. `old-saves.test.jsx` opens every JSON here as a page would,
then plays it: everything the player had is there, they stand on ground, their blocks are in the world, the missions keep
their walls, and they can fight, dig, build, fall, rise and save again. A player with a world from any of these versions
gets the same.

| Save | Written by | What it holds that no other does |
|---|---|---|
| `2026-06-02-first-worlds` | `6f6270662` | No version, no level, no quests; things named with their picture in front; food, scrolls and crystals. Only its "Create New World" button could write one: "Save" threw |
| `2026-08-03-dragon-slain` | `2f86abe08` | Version 2 as it began: attribute points, the old talents, four bars. The dragon slain before its fight was saved, three quests done and unclaimed, a pier over the sea |
| `2026-10-28-before-the-cut` | `c03186fea` | The last day of attribute points and four bars; the dragon hurt and awake, the player at its lair |
| `2026-10-31-dragon-wiped` | `8579918e` | A dragon slain, then woken by a fault of that week and saved so |
| `2026-12-13-cube-land` | `b6f16d680` | The ember bar, the squad, a lit shrine; made on land of cubes, before the ground was smooth and before Pike's story. A mine, a storeroom and the player where the Sunken Bell stands now |
| `2026-12-20-before-missions` | `bfe3b292c` | Smooth ground and the story at its fourth beat; a mine under one mission, a tower and the player where the Mirror Shrine's mountain stands now |
| `2026-12-23-pup-and-glider` | `44b99de36` | Crates, giants, tempered weapons, the dragon's second tier, two missions under way, the storm pup, the glider |
| `2026-12-24-before-the-kept-flame` | `10f904dd7` | The runes and what is still to choose of them; the pup's story done and the Rift heard of |

## Add one

When a change alters what a save holds or what the world is, write one **before** it, from `frontend/`:

    node tests/saves/write-save.mjs before-the-new-thing

It plays a few days (`midGame.js`) through the real store, hooks and terrain worker and leaves the JSON here; the test
picks it up by itself. If the game keeps something new, play it in `midGame.js` first. `--stand` and `--dragon` choose
where the player is left and how the dragon is; `--root <checkout>/frontend` has an older checkout's code write it.

Never write or mend a field by hand: a save nobody could have is a test of nothing. If the game now gives something else
back on purpose, say so in `CHANGED` in the test, in the words a player would use.
