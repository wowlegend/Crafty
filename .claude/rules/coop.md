---
paths:
  - "frontend/src/**"
---
# Friends share a world: write code that works with more than one player

Friends join by a private invite and play in one world (`frontend/src/net/`). One browser, the leader, decides what the
world does; the others show it. Alone, every helper below is the single player's answer, so use them always.

1. **Direct the world only on its leader.** Anything that places a wave, moves a boss, advances a mission or runs a
   world timer starts with `if (!leadsWorld()) return;` (`net/role.ts`).
2. **What the world has one of lives in the store** as plain JSON under its own key, replaced and never mutated, and the
   key is listed in `SHARED_STATE` (`net/shared.ts`): a mission's stage, a rung bell, a giant's health and position. Never
   in `useState`, a ref or a module variable: no friend could see it, and a late joiner would never learn it.
3. **What belongs to a player stays theirs:** bag, gear, health, powers, pet, quest counts. Do not list those. A guest's save
   takes `player_data`, `progression` and `questState` home and leaves `world_data`, `chests` and `game_state` behind
   (`net/guestSave.ts`), so save a new field on the side it belongs to.
4. **A press on a shared thing is a request.** `onAct('missions.ringBell', (args, by) => ...)` once, `act('missions.ringBell',
   args)` at the press. The handler runs on the leader and checks `args`, which a friend's browser sent; `by`
   is always a player, the leader's own on their press or when alone. Check that `by` stands where the press can be made (by the
   relay it may be heard half a minute late, and `by` is where they stood when they pressed). A
   mission names in its kit's `leads` the events only the leader sees for itself, and a friend's word on those is not heard.
   A world open to strangers (`src/open/`) hears only `LED_ACTS` (`net/shared.ts`): what offers a press asks `worldHears(name)` first.
   What a page says of a blow goes there in one `blows` word a tenth of a second, since that server shuts a page that says too much.
5. **There is no "the player" in the world's rules.** A trigger, target or spawn reads `players()`, `nearestPlayer(x, z)`
   or `anyPlayerWithin(x, z, r)` (`net/players.ts`), not `playerPosition` or the camera. How strong a boss is made reads `levelsOf` those
   who are there, never the store's `level`, which is the leader's own.
6. **Mobs:** enter through `store.spawnMob` with a source, are hurt only through `GameMethods.damageMob`, and keep their state as
   plain fields on the entity. No mob holds a reference to a player or a closure. A friend's browser may be the one running it
   (`remote: true` here): a field crosses only if `FACTS` in `net/mobSync.ts` names it, or its name starts with `quest` or
   `mission`. What `LED` names there is the leader's to write, whoever runs the mob; anything else is its runner's (`!e.remote`).
   A mission's mobs are always drawn on the leader, however far off, and only the leader can make one: put every `mission...`
   field it will ever have in its tag, since one a friend's browser adds later is dropped. What a mob holds of the elements crosses in `net/holdSync.ts`. Take one out with no
   kill through `retireMob` (`game/retireMob.ts`), and count `!e.remote` for a budget.
7. **What must match on every screen is derived from the world's seed and the place,** never `Math.random`: a room's
   layout, a map piece's spot, which door is real.
8. **Terrain changes go where the pick's do:** the terrain worker's edit and `setWorldBlocks`. Friends receive the record.
9. **Rewards are paid on each browser to its own player,** from the event (`mobKill`, which
   fires on every browser that shows the mob, or a mission's stage changing), so
   everyone who took part is paid. The leader never writes a friend's bag. A mission's reward is also paid to the leader's
   own player wherever they are: the world has it once, and a friend may win it without them.
10. **Nothing stops the world for one player.** With friends in, a panel, a cutscene or a held view does not pause it: keep
    them short, safe to be hit in, and local to the player who sees them.
11. **A giant is flown by the leader and dodged on every screen.** The leader moves it and starts its moves; each browser is
    told of the windup and judges the strike against its own player (`net/dragonFeed.ts` and `dragon/Dragon.tsx`). A page
    nobody looks at draws no frame, so what the leader decides may not hang on one: step it from `whileAway`
    (`net/heartbeat.ts`) as well, as `dragon/step.ts` is.
12. A visit comes through the host's page loading again (`net/leftOpen.ts`): what a friend needs to go on is in the host's save or in
    `SHARED_STATE`, since everything else of the world is made anew.
13. A notice the leader raises for everyone goes to them too: `net.tell?.(key, kind)` beside `addNotification`.
14. **Effects and sounds take a place in the world,** not "in front of the camera". A one-off moment every friend should see
    is an event listed in `SHARED_MOMENTS`. One that any player may cause goes by the leader: `act` at the press, `emit` in its handler, with
    whose it was (`world/blows.ts`).
15. **What powers and weapons put on stage, friends see by itself:** `powers/mirror.ts` reads the stage (`powers/stage.ts`,
    `fields.ts`, `arms/armsWorld.ts`) and stands it up on their pages as `theirs`, which harms nothing and is worth nothing. So
    what steps a list of those asks `theirs === undefined` before it hurts, heals, rings or pays, and a new kind of thing on
    stage gets a note in `powers/notes.ts`. What every page makes for itself (a mission's own) is `told: true`.
15. **What a player does beside walking and fighting, friends see too:** what they ride, the pup at their heels, the hook's line, the rod.
    The part of play it belongs to tells it as a few whole numbers (`tellsWay` in `net/ways.ts`, sent when they change) and draws a friend's from the
    same ones, with the drawing the player's own has (`pets/FriendHounds.tsx`, `travel/FriendHook.tsx`, `fishing/FriendRod.tsx`). A body that is held
    otherwise than on its own feet gets its loop in `net/ui/carried.ts`. On a map a friend is `mates()` and `ui/friendMarks.ts`.
