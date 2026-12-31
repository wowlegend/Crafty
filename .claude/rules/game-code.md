---
paths:
  - "frontend/src/**"
---
# Game code: what the code does not tell you

Each line cost a player something once. Change one when you have a better way, and say so in `decisions.d/`.

**Looks**
- Judge a look in the world with the grade on. In a cloud session, see it
  yourself in a minute: `npx vite build --outDir /tmp/look && node scripts/visual/local-eyes.mjs --build-dir /tmp/look
  --shots eye:120@0.25,hearth@0.5` (its header is the manual; `apt-get install -y mesa-vulkan-drivers libvulkan-dev` first
  makes it five times faster). Shape, colour and light read true there; frame time does not.
- **Shaders are written in TSL, once.** three's WebGPURenderer draws for everyone, and a browser with no card for WebGPU gets a note
  (`ui/NoCard.tsx`). It ignores `onBeforeCompile`, `ShaderMaterial` and `THREE.ShaderChunk` without a word: the look is just
  missing. A material built plain can wear nodes from the first (`new MeshStandardNodeMaterial`). A derivative used inside a TSL `If` is
  assigned at the top of the `Fn`.
- What is solid and can stand behind the hero opens before the lens: its material calls `gone()` or `opens()` (`render/seeThroughNode.ts`) and
  `lensStops` (`player/probe.ts`) lets the lens through. Both, or the picture is a wall or the back of a head (`tests/fight/lens.test.ts`). What of it
  stays whole, the floor under the hero, stops the lens too (`lensFloor`).
- Test a hand-indexed mesh for which way it faces, through a camera pose: a triangle wound backwards is culled while every
  other number passes (`tests/world/far-land-materials.test.js` builds such meshes).
- **Every surface is Firelight:** it is night on the frontier, and what matters is lit by the Hearth. Night-blue stone,
  moonlight-cream text, one hot colour (ember) that means live (hover, focus, selected), pale green-blue for magic; the
  signature shape is `.cut`; rarity is a colour AND a count of cubes. Tokens in `src/theme/tokens.ts`, classes in
  `firelight.css` beside it, primitives and our own icons (`glyphs.ts`) in `src/ui/primitives/`. Every string a player
  reads goes through `t()`. `node scripts/visual/ui-eyes.mjs` shoots every screen at every size in both languages.

**The loop**
- The order of the player's steps (`stepPlayer` in `player/Player.tsx`) matters: a step reads what the ones above it wrote, and the
  early returns for death and the void decide what still ticks. No test holds the whole order, so prove a change to it by playing.
- What changes every frame lives in a ref, the store or an entity, never in `useState`: each change would redraw the tree.
- Per-frame code allocates nothing, and pools are capped and tier-gated. Aim a frame-cost cut with the `[e2e-frame]` lines
  in a CI e2e log, not a guess.
- A rate on a `setInterval` credits the `worldNow()` span since its last tick, capped: timers fire late on slow machines
  (`regenTick` in `game/vitality.ts` is the pattern).
- The sun's shadow map is drawn again when what casts has moved far enough to be seen in it, and that is looked at for
  everything in the scene (`render/shadowCasters.ts`): nothing that only moves says so of itself. `markShadowWorldChanged` in a
  frame draws the land a second time in every one: it is for a mesh that was built, came or went.
- Combat never edits voxels: a re-mesh in a fight drops frames.
- A mesh you take out of the scene yourself, you also `dispose()`: WebGPU keeps every mesh it ever drew, with all it holds, until
  the mesh or its material says so, and materials here are shared for the whole visit (`tests/render/whatTheCardKeeps.test.jsx`).
- On WebGPU a loaded texture has no picture of its own once it has been drawn (`render/letGo.ts`), so `texture.image` is only its
  size. To paint from one, `lendPicture`; to draw from one once and keep the result, `canDraw` first.

**The world**
- Key every table over block ids by name through `BLOCK_ID` (`world/blockIds.ts`): a new block shifts the texture layers
  under a numeric key with no error.
- Shape the ground round a placed thing in `world/heightAt.ts`, as `hearthGrade` does, not as raised cells: cube steps
  beside smooth land are walls to monsters.
- Test a placement hash at chunk 0,0, where every player starts: `fract(sin(0))` is 0, so it always fires there, on top of
  the Hearth (`roomOverlapsHome` in `world/dungeonStamp.ts` is the pattern).

**Done** means a fresh player can find it: its key is taught, a refused action says why, and it makes a sound.
