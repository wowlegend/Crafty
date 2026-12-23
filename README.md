# Crafty

[![Crafty at golden hour, looking down on the Hearth: Bram the Trader at his market stall, a house and the brazier's fire on the stone pad, snow-dusted forested hills beyond and a low sun setting over the trees.](docs/media/hero.jpg)](https://crafty-game.vercel.app/)

A voxel action-RPG that runs in the browser, on desktop and iPad. Four Aspects, one frontier, and a dragon waiting at its far edge.

**[Play it now](https://crafty-game.vercel.app/)**: nothing to install.

## The game

You set out from a hub into a generated frontier of forests, deserts, snowfields, swamps and coast. Night brings
sieges that grow with each of the first few nights you survive, and the land turns more hostile the farther out you
go. You fight with melee strikes, four elements (fire, frost, storm and void), the runes your levels
bring to change them, a Heart that turns you into a beast when your fire is full, and a snare that binds a weakened
monster to your side. At the frontier's far edge the Shadow Dragon waits at the Blight
Heart.

Progress saves in your browser. There is no account and nothing to download.

## How to play

Click into the game to capture the mouse, then move the mouse to look. Esc releases it and opens the menu.

<!-- BEGIN CONTROLS (generated from frontend/src/game/keyMap.ts: node frontend/scripts/ci/controls-table.mjs --write) -->
| | Key | What it does |
|---|---|---|
| **Move** | <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> | Move |
|  | <kbd>Space</kbd> | Jump |
|  | <kbd>Space, Space</kbd> | In the air: open or fold the Ember Kite |
|  | <kbd>Q</kbd> | Throw the Ember Hook (hold, then let go to swing) |
|  | <kbd>Shift</kbd> | Dodge-roll (at a lunge: perfect) |
| **Combat** | <kbd>Left click</kbd> | Attack (hold: heavy) / mine |
|  | <kbd>Right click</kbd> | Cast / place / interact |
|  | <kbd>C</kbd> | Hold with RMB: place at a chest or a mob |
|  | <kbd>T</kbd> | Melee (hold: heavy) |
|  | <kbd>Mouse wheel</kbd> | Cycle block |
| **Aspects** | <kbd>1</kbd> to <kbd>4</kbd> | Fire, frost, storm, void (hold: the great one) |
|  | <kbd>F</kbd> | Throw the last element again |
|  | <kbd>R</kbd> | With a full fire: wake the Heart |
|  | <kbd>X</kbd> | Bind a weak monster, or fuse two bound |
| **Panels** | <kbd>Tab</kbd> | Character: gear and powers |
|  | <kbd>K</kbd> | Powers: elements, runes, the Heart |
|  | <kbd>J</kbd> | Journal: quests, achievements |
|  | <kbd>B</kbd> | Build |
|  | <kbd>G</kbd> | Talk (Mara: the Forge) / open chest |
|  | <kbd>H</kbd> | Controls |
|  | <kbd>F3</kbd> | Show stats |
|  | <kbd>Esc</kbd> | Settings / pause |
<!-- END CONTROLS -->

On a touchscreen, drag on the left half of the screen to move and on the right half to look. The buttons on the right
attack (hold for a heavy blow), cast, jump and dodge. One ring holds the four Aspects and another the four spells, and
the button on the left edge opens the inventory, building and magic panels and talks to the villager beside you (Mara
the Smith runs the Forge).

## How it is built

React draws the interface, three.js through React Three Fiber draws the world, and Rapier moves the player and
resolves collisions. Terrain is generated and greedy-meshed with vertex ambient occlusion off the main thread, in
`frontend/src/world/terrain.worker.js`; mob pathfinding runs in a second worker, `frontend/src/workers/ai.worker.js`.
Mobs, loot and many effects are entities in a small miniplex ECS (`frontend/src/ecs/world.js`), and most of the game
rules are plain modules under `frontend/src/game/` that run, and are unit-tested, without a browser.

Every change passes the linter, the build, a boot of the production bundle, the unit suite and a set of real-input
Playwright tests before it reaches main, which deploys. The whole browser suite then runs on main, on a real GPU.

## Run it locally

You need npm and the Node version that `engines` in `frontend/package.json` declares.

```bash
git clone https://github.com/wowlegend/Crafty.git
cd Crafty/frontend
npm install
npm run dev        # serves the game and opens it in your browser
npm run test:unit  # the unit suite
```

## Credits

- Fonts: Grenze, Alegreya Sans and ZCOOL XiaoWei under the SIL Open Font License 1.1, and Alibaba PuHuiTi 3.0
  under Alibaba's free font licence.
- Music generated with ElevenLabs.

[NOTICE](NOTICE) carries the copyright lines, and [LICENSES](LICENSES) the licence texts.

## Licence

Crafty's code and its own assets are copyright 2025-2026 wowlegend, all rights reserved. Nothing in this repository
grants a licence to copy, modify or redistribute them. The third-party fonts, icons and libraries keep their own
licences, listed in [NOTICE](NOTICE).
