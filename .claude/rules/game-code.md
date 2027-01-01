---
paths:
  - "frontend/src/**"
---
# Game code: what the code does not tell you

Each line cost a player something once. What lint or a type says at the line is not repeated here.

**Looks**
- Judge a look in the world with the grade on: `npm run draw -- scene.tsx --finish`, or the running page by `scripts/visual/local-eyes.mjs`.
- **Shaders are TSL, once.** The renderer ignores `onBeforeCompile` without a word: the look is just missing. A derivative used inside a TSL
  `If` is assigned at the top of the `Fn`.
- **A new kind of material is a new program, and building one stops the page** for a tenth of a second or more, in the middle of a fight if that is when
  it is first drawn. Share a material or the shape of its shader, put numbers in a buffer and not in a picture, and let it be drawn once before it is
  needed (`decisions.d/2026-12-25-what-a-program-costs.md`).
- One bad draw takes the whole picture away: more instances than there are places for, a buffer freed while another mesh wears it, a throw in a frame.
- What is solid and can stand behind the hero opens before the lens: its material calls `gone()` or `opens()` (`render/seeThroughNode.ts`), and its
  collider says so too (`opensForLens` in `world/structureColliders.ts`). Both, or the picture is a wall. `tests/fight/lens.test.ts` has the cases to add to.
- Test a hand-indexed mesh for which way it faces ("turns every triangle outward" in `tests/world/mesher.test.js`): one wound backwards is culled while
  every other number passes.
- **Every surface is Firelight:** it is night on the frontier, and what matters is lit by the Hearth. Night-blue stone,
  moonlight-cream text, one hot colour (ember) that means live (hover, focus, selected), pale green-blue for magic; the
  signature shape is `.cut`; rarity is a colour AND a count of cubes. Tokens in `theme/tokens.ts`, primitives and our own icons in
  `ui/primitives/`. Every string a player reads goes through `t()`, those in tables too, which lint cannot see. `node scripts/visual/ui-eyes.mjs` shoots every screen.

**The loop**
- The order of `stepPlayer` (`player/Player.tsx`) matters: a step reads what the ones above it wrote, and the early returns for death and the void
  decide what still ticks. No test holds the whole order, so prove a change to it by playing.
- What changes every frame lives in a ref, the store or an entity, never in `useState`. Per-frame code allocates nothing; pools are capped and tier-gated.
- A rate on a `setInterval` credits the `worldNow()` span since its last tick, capped: timers fire late on slow machines (`regenTick` in `game/vitality.ts`).
- `markShadowWorldChanged` is for a mesh that was built, came or went. In a frame it draws the land a second time in every one.
- A blow never edits voxels: a re-mesh in a fight drops frames. The dragon's smash does, a few cells at a time (`dragon/smash.ts`).
- A mesh you take out of the scene yourself, you also `dispose()`: WebGPU keeps every mesh it ever drew until the mesh or its material says so, and
  materials here are shared for the whole visit.
- A loaded texture has no picture of its own once it is on the card: to paint from one, ask `render/letGo.ts`.
- **Every fetch can fail on a phone's line, and what failed once must be asked for again:** a file, a model, a worker, not only a part of the code
  (`onceRetrying`, `surely` in `utils/late.ts`).

**The world**
- Key every table over block ids by name through `BLOCK_ID` (`world/blockIds.ts`): a new block shifts the texture layers under a numeric key with no error.
- **What you scatter asks what else holds the spot:** a cave's mouth (the ground there is cut away), water and ice, a ruin, a spring, what players built.
  And it moves nothing that stood there before, since saves and maps remember places.
- Shape the ground round a placed thing in `world/heightAt.ts`, as `hearthGrade` does, not as raised cells: cube steps
  beside smooth land are walls to monsters.
- Test a placement hash at chunk 0,0, where every player starts: `fract(sin(0))` is 0, so it always fires there, on top of the Hearth.

**Done** means a fresh player can find it: its key is taught, a refused action says why, and it makes a sound.
