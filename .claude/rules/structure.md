---
paths:
  - "frontend/src/**"
---
# How the code is laid out

The game is layers, and an import goes down or sideways, never up. `scripts/dev/layers.mjs` has the table of folders and counts what still goes up;
lint fails on a new one. Put a new file by what it is, not by what asked for it:

| Layer, lowest first | What it is |
|---|---|
| words and numbers (`types` `data` `theme` `i18n` `utils`) | nothing here knows a game is running |
| rules (`game` `combat` `ecs`) | plain functions: no picture, no store; what they need is handed in |
| state (`store`) | one store, one file a subject: what it holds, what may be done to it, their types |
| machine (`input` `audio` `motion` `world` `sea` `render` `net` `ui/primitives`) | the hands, the ears, the ground, the picture, the wire, the buttons |
| parts of play (`player` `fight` `powers` `missions` `night` `pets` and the rest) | see below |
| screens (`ui` `net/ui`) | menus, panels, the HUD |
| shell (`App` `GameScene` `startGame`; `open`, the game as a server runs it for strangers) | mounts the rest |

`GameMethods.ts` is the list of doors: what one part asks of another inside a frame, by name, without importing it.

**A part of play is one folder** with its rules, its frame, its scene, its words and its voices. The rest of the game meets it through
its door on `GameMethods`, its slice of the store and the one slot that loads it, late, through `utils/late.ts`. A new part is a new folder built that
way, not more lines in an old file.

**A frame is a list.** `player/Player.tsx` is the pattern: `stepPlayer` names the steps in order, each a function in a file of its own. What they share
is one object made at the mount (`self.ts`) and one filled each frame, so no step holds state and none can redraw React. What outsiders ask of between
frames is a few classes over one state (`fight/hero.ts`), and callers name the part: `playerFight.hand.press('light')`.

**What changes in play is read where it is shown.** `App` and `GameScene` subscribe to nothing that moves in a fight, or every blow draws the
whole screen anew; what keeps count and shows nothing is a piece that returns null (`QuestKeeper`, `HeroUpkeep`).

**Moving code:** a move changes no behaviour, and a change moves nothing, so that each can be read. To prove a move of something
stateful, run the old and the new through the same seeded script and compare every frame.

**A field of the store** goes in its subject's file (`store/hero.ts`, `bag.ts`, `night.ts` and the rest). One that is saved is also in
`store/load.ts`, what a save brings back, and in `game/saveSchema.ts`, what it is made of. Forget `load.ts` and nothing says so.

Two files that need each other: what both need goes in a third that asks for neither. Split by what changes together, never to make a number smaller.
