---
paths:
  - "frontend/src/**"
---
# Friends share a world: write code that works with more than one player

Friends join by a private invite and play in one world (`frontend/src/net/`). One browser, the leader, decides what the
world does; the others show it. Alone, every helper below is the single player's answer, so use them always. Almost none of this is checked by a
machine: a new thing that friends meet gets a case in `tests/net/two-players.test.js`. (Comments cite these by number.)

1. **Direct the world only on its leader.** Anything that places a wave, moves a boss, advances a mission or runs a
   world timer starts with `if (!leadsWorld()) return;` (`net/role.ts`).
2. **What the world has one of lives in the store** as plain JSON under its own key, replaced and never mutated, and the
   key is listed in `SHARED_STATE` (`net/shared.ts`). Never in `useState`, a ref or a module variable: no friend could see it, and whoever comes late,
   or comes back after the host's page loaded again, would never learn it.
3. **What belongs to a player stays theirs:** bag, gear, health, powers, pet, quest counts. Do not list those. A guest's save
   takes `player_data`, `progression` and `questState` home and leaves `world_data`, `chests` and `game_state` behind, with the few exceptions in
   `net/guestSave.ts`: save a new field on the side it belongs to.
4. **A press on a shared thing is a request.** `onAct('missions.ringBell', (args, by) => ...)` once, `act('missions.ringBell',
   args)` at the press. The handler runs on the leader and checks `args`, which a friend's browser sent, and that `by`, always a player, stands where
   the press can be made. A mission names in its kit's `leads` the events only the leader sees for itself.
5. **There is no "the player" in the world's rules.** A trigger, target or spawn reads `players()`, `nearestPlayer(x, z)`
   or `anyPlayerWithin(x, z, r)` (`net/players.ts`), not `playerPosition`, the camera or the store's own `level`. How strong a monster is made for who is
   there is `night/might.ts`.
6. **Mobs:** enter through `store.spawnMob` with a source, are hurt only through `GameMethods.damageMob`, and keep their state as
   plain fields on the entity, with no reference to a player and no closure. A friend's browser may be the one running it (`remote: true` here):
   - A field crosses only if `FACTS` in `net/mobSync.ts` names it, or its name starts with `quest` or `mission`. What `LED` names there is the
     leader's to write, whoever runs the mob; anything else is its runner's (`!e.remote`).
   - **Whatever moves, holds, marks or splits a mob without a blow has to be told to its runner** (`net/mobSync.ts`, `net/holdSync.ts`), or it does nothing to
     most monsters near a guest. It is weighed once, where it is struck. Seven powers were mended for this one by one: try yours as the guest.
   - Only the leader can make a mission's mob: put every `mission...` field it will ever have in its tag.
   - Take one out with no kill through `retireMob` (`game/retireMob.ts`), and count `!e.remote` for a budget.
7. **What must match on every screen is derived from the world's seed and the place,** never `Math.random`: a room's
   layout, a map piece's spot, which door is real.
8. **Terrain changes go where the pick's do:** the terrain worker's edit and `setWorldBlocks`. Friends receive the record.
9. **Rewards are paid on each browser to its own player,** from the event (`mobKill`, or a mission's stage changing), so everyone who took part is
   paid. The leader never writes a friend's bag. A creature too: whoever struck what a friend caught has its twin (`net/twins.ts`).
   Two who came to play do the same thing together, so for each thing worth having or doing ask what the second of them gets: a place, a part, a share.
10. **Nothing stops the world for one player.** With friends in, a panel, a cutscene or a held view does not pause it: keep
    them short, safe to be hit in, and local to the player who sees them.
11. **A giant is flown by the leader and dodged on every screen.** Each browser is told of the windup and judges the strike against its own player
    (`net/dragonFeed.ts`). A page nobody looks at draws no frame, so what the leader decides may not hang on one: step it from `whileAway`
    (`net/heartbeat.ts`) as well.
12. **A world open to strangers is run by a server, by its own code** (`src/open/`): a new trait, wake rule, law or shape of the ground goes there too. It
    hears only `LED_ACTS` (`net/shared.ts`), so what offers a press asks `worldHears(name)` first.
13. A notice the leader raises for everyone goes to them too: `net.tell?.(key, kind)` beside `addNotification`.
14. **Effects and sounds take a place in the world,** not "in front of the camera". A one-off moment every friend should see
    is an event listed in `SHARED_MOMENTS`; one that any player may cause is `act` at the press and `emit` in its handler (`world/blows.ts`).
    Light, shaking and sound of other players ask `mayFlash` and its neighbours first (`net/gentle.ts`): a stranger's page could set off a fit.
15. **What powers and weapons put on stage, friends see by itself:** `powers/mirror.ts` stands it up on their pages as `theirs`, harmless and worth
    nothing. So what steps a list of those asks `theirs === undefined` before it hurts, heals, rings or pays, and a new kind of picture, flight or thing
    joins the lists in `mirror.ts` and `powers/notes.ts`. What every page makes for itself (a mission's own) is `told: true`.
16. **What a player does beside walking and fighting, friends see too:** what they ride, the pup at their heels, the hook's line. The part of play it
    belongs to tells it as a few whole numbers (`tellsWay`, with its name in `WAYS`, `net/ways.ts`) and draws a friend's from the same ones
    (`travel/FriendHook.tsx` is the pattern). A body held otherwise than on its own feet gets its loop in `net/ui/carried.ts`.
