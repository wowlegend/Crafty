---
paths:
  - "frontend/src/**"
---
# How the code is laid out

The game is layers, and an import goes down or sideways, never up. Put a new file by what it is, not by what asked for it.
`npm run lint` counts the ones that go up (`scripts/dev/layers.mjs`): a new one fails, and there are about 125 old ones to cut.

| Layer | Folders | What it is |
|---|---|---|
| Words and numbers | `types` `data` `theme` `i18n` `utils` | nothing here knows a game is running |
| Rules | `game` `combat` `ecs` | plain functions: no React, no picture, no store; what they need is handed in |
| State | `store` | one store, one file a subject: what it holds, what may be done to it, their types |
| Machine | `input` `audio` `motion` `world` `sea` `render` `net` `ui/primitives` | the hands, the ears, the ground, the water, the picture, the wire, the buttons |
| Parts of play | `player` `fight` `dragon` `arms` `powers` `missions` `night` `creatures` `quests` `drops` `scatter` `ship` `travel` `fishing` `pets` `systems` `vigil` `dance` | see below |
| Screens | `ui` `net/ui` | menus, panels, the HUD |
| A world with no page | `open` | the game as a server runs it for strangers (`cloud/world.ts`), and a player with no screen |
| Shell | `index` `startGame` `App` `GameScene` | mounts the rest; nothing imports it, and no other file lies loose beside it |

`GameMethods.ts` is the list of doors: what one part asks of another inside a frame, by name, without importing it.

**A part of play is one folder** with its rules, its frame, its scene, its words and its voices. The rest of the game meets it through
its door on `GameMethods`, its slice of the store and the one slot that loads it. It comes late through `utils/late.ts` (`lazySlot`,
`surely`), which asks again after a lost request. A new part is a new folder built that way, not more lines in an old file.

**A frame is a list.** `player/Player.tsx` is the pattern: `stepPlayer` names the steps in order and each step is a function in a file of
its own (`dragon/Dragon.tsx` is the next one). What they share is one object made at the mount (`self.ts`) and one filled each frame, so no step holds state of its own and
none can redraw React. A frame that has grown past a screen is split the same way.
What outsiders ask things of between frames, like the fight, is a few classes over one state (`fight/hero.ts`), each handed the ones it needs when it
is made; `fight/playerFight.ts` puts them together, and callers name the part: `playerFight.hand.press('light')`.

**What changes in play is read where it is shown.** `App` and `GameScene` subscribe to nothing that moves in a fight, or every blow draws the
whole screen anew; what keeps count and shows nothing is a piece that returns null (`QuestKeeper`, `HeroUpkeep`).
`tests/gates/title-to-play-gates.test.jsx` plays a fight in the real App and counts the root's draws.

**Moving code:** a move changes no behaviour, and a change moves nothing, so that each can be read. To prove a move of something
stateful, run the old and the new through the same seeded script and compare every frame; the tests alone did not see everything.

**A field of the store** goes in its subject's file (`store/hero.ts`, `bag.ts`, `night.ts` and the rest) with its line in `...Fields` or
`...Takes` there. What a save brings back is in `store/load.ts`, what a save is made of in `game/saveSchema.ts`: a saved field is in both.

**No ring of imports** (lint): where two files need each other, what both need goes in a third that asks for neither. `net/company.ts` is
what the store may know of a session, `game/clock.ts` what it may know of the time.

Split by what changes together, never to make a number smaller. No file is over 900 lines (lint), and few should be over 400.
