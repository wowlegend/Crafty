# 2026-12-23: the missions, and the first of them, the Sunken Bell

The player this game is made for asked for missions "like Zelda" and picked five, in this order: the Sunken Bell, the Mirror Shrine, the Lost Pup,
the Upside-Down Tower, the Pirate's Three Maps, with a giant over the last treasure, which ends the game. Everything in
them is Crafty's own. This is the ground they stand on, and the first.

- **A mission finds its own place.** `src/missions/sites.js` searches the world's noise for the driest, levellest land in
  a ring round the Hearth and turns the place to face home. The terrain worker, the far field and the main thread ask the
  same function, so any seed works (`tests/missions/mission-sites.test.js`, 81 seeds) and nothing is placed by hand.
- **The rooms are voxels.** `bell/plan.js` is a list of boxes; the worker stamps them (`stamp.js`). So light, collision,
  digging, mobs and spells already work in them. Two blocks are new: tidestone, which no pick breaks, and crackstone, the
  coral crust that only the bell's toll breaks. The player may still build anywhere in a mission.
- **The story is a record, not a stage.** `bell/rules.js`: every event may come in any order and sets only what it proves,
  so a player who climbs, builds, or later flies past a step is never stuck. The test walks every reachable record.
- **The game asks one door**, `GameMethods.mission` (`missions.js`): the water over a column, whether a swing or a spell
  struck a bell, what Talk opens, where a fall rises, what the compass shows. The boot chunk holds only the calls to it
  and where the ground lies; the rest is a lazy chunk (12 KB).
- **Deep water is new** (`src/game/swim.js`): a body floats with its head out and rides the face up and down. Only a
  mission's water does this so far; the sea is still walked on its bed.
- **The Toll** is the first power: a charged swing rings out six metres, staggers, cracks crust and rings bells. The giant
  will need it.
- **It is played by a test.** `tests/missions/sunken-bell-play.test.jsx` walks the real player through it from the sand to
  the well in five seconds. It found the well with no way out of its lip before any person fell in.

The Silt Warden is a moss brute in a coral shell until the characters thread's own model lands.
