---
paths:
  - "frontend/src/**"
---
# Game code: what the code does not say at a glance

Loaded when you touch `frontend/src/`. Each line states a decision or a constraint and why; every decision stands while
it earns its place (DECISIONS 2026-10-28 items 14 and 16), and changing one is recorded in DECISIONS.

- **Looks.** A look change is judged on eye-level lookbook frames (`node frontend/scripts/visual/lookbook.mjs`, real GPU):
  shoot before and after, look at both at full size, attach them with a one-line rationale to the commit or PR
  (DECISIONS 2026-10-28 W1-H item 1). Judge in the world with the grade on, never on a studio card. Pick a visual
  reference first. Several intended look changes in one campaign get one batched taste review (a contact sheet),
  recorded in DECISIONS and shown on the Command Record.
  A session with no GPU looks for itself first, in a minute, on the WebGPU renderer in software: `npx vite build --outDir
  /tmp/look` then `node scripts/visual/local-eyes.mjs --build-dir /tmp/look --shots eye:120@0.25,hearth@0.5` (its header is
  the manual; `apt-get install -y mesa-vulkan-drivers libvulkan-dev` first makes it five times faster). Shape, colour, light and layout read true there; frame time and the verdict do not.
  The real-GPU frames come from CI: a PR that touches what a player sees runs `look.yml`, which
  shoots the eye and hero sets on GitHub's macOS runner (ANGLE on Metal, a real GPU) and `look judge` scores them
  against the storybook board (`docs/superpowers/specs/2026-12-13-storybook-look-reference.md`) and main's last frames.
  Read the frames yourself, every time: `git fetch origin refs/look/<head sha>` then
  `git show FETCH_HEAD:frames/eye-000-0.30.jpg > /tmp/eye.jpg` and open the image (`git show FETCH_HEAD:README.md` is
  the verdict). The played First Night's takes (J1) publish the same way, to `refs/first-night/<head sha>-take-<n>`
  (`first-night.json`, `hero.jpg`, `frames/`). Say what you saw, against the board, in the PR.
  Nothing waits for the frames: a look that turns out wrong is the next landing.
  `tile-preview.mjs` (CPU diorama) stays the fast loop between pushes (DECISIONS 2026-12-13 item 600, and the look
  judge's item).
- **A probe matches a drawn object to the state it draws by identity**, a handle the draw carries (MobModel's group
  holds `userData.entity`), never by where the two stand: a leftover model where the next mob is staged reads as a
  match by position (`lookbookSeam.js` frame()).
- **Capture mode is a test tool, not a look oracle.** e2e specs and probes call `enterCapture` to freeze the world,
  and it works by suppression: `isCaptureMode()` guards turn things off. Add no new guard, and read the flag inside the
  callback, never at module scope, because capture is enabled after boot and boot length varies per process
  (`tests/scripts/capture-guards-ratchet.test.js` holds the count per file, which may only fall, and bans the module-scope
  read). A guard may `return` early: "reset to a declared value" kept a pixel baseline run-independent, and the oracle
  that read those pixels retired (DECISIONS 2026-10-31, lane L12). The title screen's guards still reset
  (`capture-phase-reset-gates`). Each guard leaves when its subject next moves (reset plan row 48).
- **The Player loop.** `Components.jsx` is the `Player` `useFrame` controller; its pure logic lives in `game/*`. The
  per-frame ORDER of that loop is load-bearing: a split must keep it and prove it in the running game (e2e or a live
  probe), not only that it compiles. Render JSX never reads fields a worker or the loop mutates (Game-Loop Isolation).
- **The engine core** (greedy mesher, block texture array, Rapier KCC, A* worker, audio occlusion, day/night, chunk
  dispose) is what the deployed game runs on: a replacement lands when it measures better on the same scenes (frame
  time, memory, e2e, lookbook), not on taste.
- **A table over block ids or texture layers is keyed by block name and derived from `BLOCK_NAME`**
  (`world/blockIds.js`), never by a number kept in step by hand: a new block moves the face variants up, and a numeric
  key then points at another layer with no error (DECISIONS 2026-12-13 item 667; `world/proceduralTextures.js` is the
  pattern: `BLOCK_TILING`, `LAYER_MEANS`, `ORE_TILES`).
- **P4 engineering constraints** (`docs/superpowers/specs/crafty-coherence-pillars.md`): no mid-combat re-mesh; input
  through the intent abstraction, never `pointerLockElement`. Break one only with a measurement showing the iPad-class
  frame budget, or input parity, still holds, recorded in DECISIONS.
- **A mesh built from an index is tested for which way it faces.** Materials cull back faces by default, so a
  triangle wound the wrong way never draws from where the player looks, and every number about the mesh still passes.
  The test projects the mesh through a real camera pose and counts front faces (`tests/gates/far-field-gates.test.js`
  "which way the ring faces"; the far field faced the ground until DECISIONS item 767).
- **A GLSL look has a node twin.** WebGPU is the default renderer and its node materials never read
  `THREE.ShaderChunk` or run `onBeforeCompile`, so a look made by either (the height fog, a far-field grade) is missing
  under WebGPU until its node twin ships with it, gated by evaluating the node on the CPU against the GLSL formula
  (`tests/gates/_nodeEval.js`; `height-fog-node-gates`, `far-water-night-gates`; DECISIONS item 784). A TSL node is
  emitted where it is first used, so read the built shader for where a derivative or texture read lands: a `dFdx`
  used only inside an `If` lands inside it (assign it at the top of the `Fn`; `smooth-surface-gates`, item 788).
- **A node material sets `colorNode`, never `fragmentNode`.** Under WebGPU with TRAA the world pass draws into four
  targets at once, and three adds the pass's outputs only to a material whose colour goes through `colorNode` (with
  `opacityNode` for alpha); a `fragmentNode` writes one, WebGPU rejects the pipeline and the draw is skipped with only a
  console warning (the sky dome was missing this way; `node-material-mrt-gates` builds every factory; DECISIONS item 789).
- **Ground built round a placed thing is shaped in the height field, not raised as cells.** On smooth land a stamp's
  cells are cubes beside a smooth surface, so a ramp of cube steps stands as walls and the surface sags beside them.
  Ease the land to the thing's height in `world/heightAt.js` (`hearthGrade` for the Hearth's pad and terraces), and
  keep cells for the thing's own stone (`hearth-ground-gates` walks out from the pad on every side; DECISIONS item 825).
- **Frame cost.** Every new render or physics feature states its cost story: pooled, capped, tier-gated, no
  allocation in the hot path. Measure the change against a baseline when in doubt. Derive values; do not bake them.
  A fragment change counts its texture reads per case in a gate: CI's software renderer pays for every read, and its
  browser cases report a dearer fragment only as timeouts (item 788). A change to code the boot chunk carries (a
  shader's GLSL text included) runs `node scripts/ci/bundle-budget.mjs` after `npm run build` before the push.
  A frame-cost cut starts from the `[e2e-frame]` lines of a CI run's e2e log (tests/e2e/_fixtures.js: triangles,
  meshes, main-thread share), so the cut aims at what a frame spends, not at a guess.
- **Timers credit elapsed world time, never a fixed amount a tick.** A `setInterval` fires late when frames run long
  (on CI's software GPU a 500 ms timer came every 1 to 2 s), so a rate applied per tick runs at a fraction of its
  number; read `worldNow()`, credit the span since the last tick (capped, so a stall is not paid in one lump), and
  forget the last stamp while the world is held (`game/vitality.js` `regenTick`, DECISIONS item 604).
- **Swapping a body.** A change to which body a mob type or NPC draws (the box, an authored model in
  `render/characterModels.js`) also reads every e2e that stages that type (`grep -ln "'<type>'" frontend/tests/e2e`) and
  checks the ones that read the body's materials or pixels: they read one body, and the unit suite cannot see them
  (DECISIONS item 616).
- **ECS.** miniplex is a narrow slice (mobs, loot, XP, grass, the minimap and compass, nametags, element zones, hurl, squad AI:
  `grep -rln "ecs/world" frontend/src | grep -v test`), not the whole architecture. The store owns persisted state.
- **Design language: Firelight** (2026-12-23). It is night on the frontier, and what matters is lit by the Hearth:
  night-blue stone surfaces, moonlight-cream text, one hot colour (ember) that means live (hover, focus, selected), pale
  green-blue for magic. The signature shape is `.cut`, a corner with one cube taken out. Rarity is a colour AND a count of
  cubes. Tokens: `src/theme/tokens.js` to `src/theme/cssVars.js` (`--ui-*`) to `tailwind.config.cjs`; component classes in
  `src/theme/firelight.css`; primitives in `src/ui/primitives/index.js`; the icon set, our own, in `glyphs.js` there.
  Grenze for headings, buttons and numbers, Alegreya Sans for text. i18n in `src/i18n/` (en default, zh-CN lazy): every
  string a player reads goes through `t()`. No emoji: write `\u{}` escapes. `node scripts/visual/ui-eyes.mjs` shoots every
  screen at every size in both languages.
- **Touch.** iPad and iPhone are built. iOS cold start is pointer-lock-gated and bridged by `enterPlay()`
  (`src/MenuSystem.jsx`); the quest tracker collapses on touch (`tests/gates/quest-tracker-touch.test.jsx`). Real-device
  feel is Kevin's.
- **Player lens.** A fresh player must be able to find a feature: the key is taught, the HUD is honest, a denied
  action gives feedback. Depth and coherence over feature count; the audience is broad, and accessibility never vetoes
  depth. Audio is a first-class axis: a feature that should sound and does not is unfinished.
- **Before calling a change done:** after any JSX or module-structure change, `npm run build` passes (no hook builds;
  CI is the first full build otherwise); a large player-facing deletion is recorded in DECISIONS with the lived or e2e
  proof that nothing still promised depends on what was cut.
- **A placement hash meets home.** Any hash that places something in the world (rooms, shrines, ores, camps) is tested
  at chunk 0,0 and against every stamp that runs after it there (the Hearth plinth, the hub pads): `sin(0)` is 0, so a
  `frac(sin(...))` hash fires at the origin, the one place every player stands (DECISIONS 691 of #123). A fallback that runs until a lazy chunk lands (the lone
  refill pick before the encounter table) keeps the same rules as the path that replaces it (692).
