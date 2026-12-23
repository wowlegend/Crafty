# Towers, arches and the outpost's buildings are solid (2026-12-23)

They were drawn and nothing else: a player walked through the cabin's wall and fell through the top of an arch, so a kite
had nowhere to jump from and a hook nothing to bite. `world/structureColliders.js` gives the landmarks near the player
boxes and each building its own drawn shape.

- **They are not ground.** They stand in a Rapier group of their own and every query about the land (a mob's footing, rain,
  loot, chests, the pick, the block in hand) passes `LAND_ONLY`. A new query that asks "where is the ground" passes it too.
- **A shrine's plinth stays open**: its steps are two metres high and its trial is fought standing in it. So does the
  Blight Heart's monolith.
- Stone never closes on a player: one who stands inside it (an old save) walks out first.
- **A building is a wall to a monster, and still not ground.** `world/groundIndex.js` `setWalls` makes `getMobFloor` answer a
  wall in the columns a building fills (`world/hubLayout.js` `outpostWalls`), so a siege walks round the houses and nothing
  spawns in one, while `getMobGroundLevel` goes on answering the land. A new building needs its `walls` there. Only to a body
  at its walls' height: a cellar under it is open, and a drop, which asks for no headroom, lies on its floor.
- **A spell stops at a building, an arch and a tower** (`makeStructureProbe`). The land and a mission's stone stay the ground
  index's and the mission's own to answer.
- **A world already begun keeps its places.** No tree, room or frame was added anywhere for one taken away: a great tree a
  shrine stands in is left out, its clearing kept, and not grown somewhere else, where the player may have built.
