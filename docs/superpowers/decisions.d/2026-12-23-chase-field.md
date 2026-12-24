# Monsters walk by our own map of the ways, not by a navmesh (2026-12-23)

How it works is in `game/chaseField.ts` and `world/groundIndex.ts`. What was turned down:

- **A navmesh library (navcat).** It brought monsters through the same scenes only when its own crowd moved them. It costs 27 to 37 KB
  against 1.4, and 20 ms in a worker for each chunk that a block changes. And its ground is a second opinion: walked by the game's own
  step and ground rules, its paths left monsters standing at a corner or a stair.
- **A list of floors for each column, sent by the terrain worker.** On smooth ground a floor slopes inside a column, so a list answers
  only for its middle; the triangles the page holds anyway answer anywhere.
- **Given up:** a monster's width. The field is for a body one column wide, whatever walks it.
