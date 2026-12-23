# Monsters read one map of the ways to a player

`game/chaseField.ts` floods the columns round a player once, and every monster after them looks its next step up. It
replaces, for a monster that is after a player, a 9 x 9 search of its own that saw four metres.

Measured on the terrain worker's own ground, ten monsters a scene, 30 s: round a 12 m wall, into a house by its door, out
of a pit and up out of a cave, today's search brought none and the field all ten; up a hill both brought ten. In open
country they are equal. For 60 monsters the AI worker's tick falls from 1.8 ms to 0.2; the main thread stays about even,
since a flood (0.4 to 0.7 ms, a few times a second) costs what the grids it saves did.

navcat, a navmesh library, was the other candidate. Its crowd passes the same scenes when it moves the monsters itself. It
costs 27 to 37 KB gzip against 1.4, and 20 ms in a worker for each chunk a block changes; and its ground is a second
opinion: walked by the game's own step and ground rules, its paths left monsters standing at a corner or a stair.

Given up: a monster's width. The field is for a body one column wide, as the search was.

`game/chaseWays.ts` keeps one field for each player, so friends are chased too: at most one flood in a call, and a player's
own at most every 220 ms. The ground index counts its changes (`rev`, the store's `getGroundRev`), so a field stands while
its player stays in a column and nothing is built, dug or loaded.
