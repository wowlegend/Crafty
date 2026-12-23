---
paths:
  - "frontend/src/**"
---
# Friends share a world: write code that works with more than one player

Friends join by a private invite and play in one world (`frontend/src/net/`). One browser, the leader, decides what the
world does; the others show it. Alone, every helper below is the single player's answer, so use them always.

1. **Direct the world only on its leader.** Anything that places a wave, moves a boss, advances a mission or runs a
   world timer starts with `if (!leadsWorld()) return;` (`net/role.js`).
2. **What the world has one of lives in the store** as plain JSON under its own key, replaced and never mutated, and the
   key is listed in `SHARED_STATE` (`net/shared.js`): a mission's stage, a rung bell, a giant's health and position. Never
   in `useState`, a ref or a module variable: no friend could see it, and a late joiner would never learn it.
3. **What belongs to a player stays theirs:** bag, gear, health, talents, pet, quest counts. Do not list those.
4. **A press on a shared thing is a request.** `onAct('missions.ringBell', (args, by) => ...)` once, `act('missions.ringBell',
   args)` at the press. The handler runs on the leader and checks `args`, which a friend's browser sent.
5. **There is no "the player" in the world's rules.** A trigger, target or spawn reads `players()`, `nearestPlayer(x, z)`
   or `anyPlayerWithin(x, z, r)` (`net/players.js`), not `playerPosition` or the camera.
6. **Mobs:** enter through `store.spawnMob` with a source, are hurt only through `GameMethods.damageMob`, and keep their state as
   plain fields on the entity. No mob holds a reference to a player or a closure.
7. **What must match on every screen is derived from the world's seed and the place,** never `Math.random`: a room's
   layout, a map piece's spot, which door is real.
8. **Terrain changes go where the pick's do:** the terrain worker's edit and `setWorldBlocks`. Friends receive the record.
9. **Rewards are paid on each browser to its own player,** from the event (`mobKill`, a mission's stage changing), so
   everyone who took part is paid. The leader never writes a friend's bag.
10. **Nothing stops the world for one player.** With friends in, a panel, a cutscene or a held view does not pause it: keep
    them short, safe to be hit in, and local to the player who sees them.
11. **Effects and sounds take a place in the world,** not "in front of the camera". A one-off moment every friend should see
    is an event listed in `SHARED_MOMENTS`.
