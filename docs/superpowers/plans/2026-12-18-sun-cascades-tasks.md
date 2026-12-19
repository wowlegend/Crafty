# The sun's shadows in cascades (graphics path step 5)

Brief: the research order (task u32d9587e, 2026-12-17) puts shadows after upscaling and the meadow. Today one directional
light draws one map over the loaded square: half-extent (renderDistance + 0.5) x 16 m, so low 40 m at 512 px (6.4 texels
a metre), med 56 m at 1024 (9.1), high 72 m at 2048 (14.2). At med a texel is 11 cm: blocky, crawling edges at the feet.
It renders on demand (render/shadowSchedule.js) and resets on a tier change (render/shadowReset.js).

## Shape

- **Splits (pure `render/sunCascades.js`):** three cascades at every tier, splits in metres from the camera:
  low 8 / 20 / 40, med 11 / 28 / 56, high 10 / 28 / 72. The far split is the old map's reach, so nothing that cast a
  shadow before stops casting one. `cascadeData(live)` feeds CSMShadowNode custom split breaks from a live object, so a
  tier change moves the splits in place.
- **Node (`render/sunCascadesNode.js`):** three r187's CSMShadowNode on the sun, fade on, each cascade at the tier's map
  size. Only the WebGPU renderer installs the maker (`setSunCascadeFactory`), so the WebGL fallback keeps its one map and
  never loads the node.
- **Schedule (`render/Atmosphere.jsx`):** cascades follow the view, so a camera move joins the existing due test as a
  dynamic reason; a due render marks every cascade's shadow, and capture marks them all.

## Steps (red first)

1. `render/sunCascades.test.js`: the near cascade has at least 3 times the old map's texels a metre at every tier; the
   far split reaches the loaded square; the far cascade keeps at least half the old density; splits follow a live tier
   change; breaks ascend to 1. Red (mutations: high near split 20 m; low reach 24 m), then build.
2. Node, factory and Atmosphere wiring; vite keeps the node out of the boot three chunk.
3. Build, lint, unit, bundle budget; real-GPU look frames (look.yml) judge edges at Hearth under WebGPU.

## Gates

`src/render/sunCascades.test.js`, `tests/scripts/shadow-frustum-follows-player.test.js` (unchanged, still green),
bundle-budget, the real-GPU look sheet. Frame cost on a real GPU joins `REVIEW:webgpu:taau-frame-cost`.

## Out of scope

Point-light shadows (lantern, forge), the meadow casting shadows, cascades under WebGL (three's CSM.js patches
materials our terrain and meadow patches already own).
