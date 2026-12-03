# WebGPU renderer, with WebGL as the fallback: the plan

Kevin took "a WebGPU renderer with WebGL fallback" as one of the 2026-12-01 upgrades. This page says what that
takes in Crafty as it stands, what order it goes in, and what has to be true before it lands. It started once
the engine bump (three 0.187, R3F 9.8) had merged, because three's WebGPU renderer and its node materials move fast
between releases.

**Where it stands (2026-12-03).** Step 1 landed in PR #98, steps 2 and 3 in PR #101, all behind the flag. Step 4 has
begun: the e2e suite runs under the flag in `.github/workflows/webgpu-e2e.yml` (DECISIONS 2026-12-03 item 582). Still
to do in step 4: the probes (`passTimer.js`, the GPU-cost probe, the lookbook's capture) and real WebGPU on a GPU
runner, which is a paid runner.

## What three gives us

`three/webgpu` ships `WebGPURenderer`. When the browser has no WebGPU it runs the same scene on its own WebGL 2 backend,
so one renderer covers both and there is no second code path to keep. R3F 9 takes it through the `gl` prop, as an
async factory that awaits `renderer.init()`.

It does not run three's classic shader extension points. A `ShaderMaterial`, a `RawShaderMaterial` and an
`onBeforeCompile` hook all have to be rewritten as node materials (TSL). pmndrs `postprocessing` and
`@react-three/postprocessing` are WebGL-only, and three's own node-based `PostProcessing` replaces them.

## What has to move (measured at HEAD on 2026-12-01)

1. **Custom shaders: 10 files, about 2,100 lines.**
   - World: `OptimizedGrassSystem.jsx`, `world/terrainMaterial.js`, `world/FarField.jsx`, `world/GPUSparkSystem.jsx`.
   - Characters and view: `render/characterStyle.js`, `render/MobToonMaterial.jsx`, `render/playerRender.jsx`, `render/viewmodel.js`.
   - Sky and water: `render/Ocean.jsx`, `render/skyDome.js`.
2. **Post-processing: 7 files.**
   - `GameScene.jsx`, `render/postFx.jsx`, `render/passesOff.js`, `render/passTimer.js`, `render/BloomSpikeDriver.jsx`, `render/MoodGradeDriver.jsx`, `render/viewmodel.js`.
   - Bloom, the gated god rays, tone mapping and the mood grade each need a node pass.
   - The god-ray gating in `postFx.jsx` has to be rebuilt, not ported. It exists because of how pmndrs' `GodRaysEffect` renders.
3. **drei.** Each drei component the scene mounts must be checked against the WebGPU renderer, one by one.
4. **The probes.**
   - `passTimer.js` and the GPU-cost probe read WebGL timer queries. WebGPU has its own timestamp queries.
   - The lookbook's capture path reads pixels from a WebGL context.

## Order

1. **Behind a flag** (`?renderer=webgpu`, default off): an async `gl` factory that builds `WebGPURenderer`. The scene renders with materials that have no custom shader. This answers the first question: does Rapier, the frame cap, the pixel budget and the capture clock all still work with an async renderer?
2. **Port the shaders one file at a time, terrain first.** It is most of the frame, and its AO and biome tint come from the mesher's vertex attributes, which TSL reads as `attribute()`. Each port is judged on lookbook frames next to the WebGL frame of the same pose.
3. **Rebuild post-processing on three's node `PostProcessing`.** Match the current look frame by frame before tuning anything.
4. **Run the probes and e2e** under both backends: `WebGPURenderer` forced to WebGL, and real WebGPU on a GPU runner.
5. **Make it the default** only when the fallback path holds every e2e shard, the lookbook frames match, and the frame time on Kevin's devices is no worse. Real-device feel is Kevin's to judge.

## What lands, and when

Each step lands behind the flag on its own green `ci ok`. The flag-off path stays exactly today's WebGL renderer until step 5, so nothing a player sees changes before then. Step 5 is one PR with frames before and after, for Kevin to look at.

## Not decided here

- Whether to drop pmndrs `postprocessing` entirely once step 3 lands. That depends on step 3's frames.
- Whether WebGPU compute should take over the spark system or the grass, once the port works.
