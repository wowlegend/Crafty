# WebGPU step 2, first file: the terrain as a node material (task script)

Plan: `docs/superpowers/plans/2026-12-01-webgpu-renderer-plan.md`, Order step 2 ("port the shaders one file at a time,
terrain first"). Registry: `TRIAGE:webgpu-renderer`. Step 1 (the flag and the async renderer) merged as PR #98.
Kevin, 2026-12-02: "Finish all things on your plan"; a WebGPU merge to main waits for his yes.

## What this unit is

Under `?renderer=webgpu`, three's WebGPURenderer turns the terrain's `MeshStandardMaterial` into a plain node material
and drops its `onBeforeCompile` patch: every chunk draws as untextured vertex colours (the block id in red, the biome
in green). This unit gives the flag path the terrain's own look, written in TSL:

- `src/world/terrainNodeMaterial.js` (lazy, fetched under the flag with the renderer): a `MeshStandardNodeMaterial`
  with the same surface, the block texture array sampled at the face's layer, the de-tile jitter, vertex AO toward the
  sky-coloured floor, the biome tint, the danger-mood grade, leaf sway and translucency, the ore glow, cloud shadows and
  the aerial haze. Every constant comes from the module that generates the GLSL (one definition).
- `src/render/landNodes.js` (lazy): the land grade, the aerial haze and the cloud field as TSL, for the far field next.
- `world/terrainMaterial.js` holds which terrain material is live (`activeTerrainMaterial`); the renderer factory
  installs the node one before the Canvas mounts. Flag off, nothing changes: the same object, the same patch.
- The node material exposes its uniforms as `userData.shader.uniforms` with the classic names, so Terrain.jsx's
  per-frame writes and the `readTerrainSky` hook work unchanged.

Known difference, recorded: cloud shadows dim the sun through the material's `receivedShadowNode` (the sun is the one
shadow-casting light), where the GLSL dimmed every light's direct term. A lantern under a cloud is no longer dimmed.

## Gates, red first

1. `tests/gates/terrain-node-material-gates.test.js` (node, no GPU): a real chunk mesh with the material is built by three's own
   GLSL (WebGL 2 backend) and WGSL (WebGPU) node builders with no error logged; the fragment program samples the
   shared block texture array and the ore glow array; the vertex program reads `aAO` and `color`; writing
   `userData.shader.uniforms.mood.value` reaches the built uniform; the leaf sway and the face-layer table come from
   leafFeel.js and materialGrammar.js. Red: the module does not exist.
2. `tests/e2e/renderer-webgpu.spec.js`: under the flag, the terrain mesh carries the node material and three logs no
   node-build error for it. Runs in CI only.
3. `scripts/ci/bundle-budget.mjs` (existing): three's WebGPU build stays out of every boot chunk.

## Done when

The gates are green on CI's `ci ok`, the flag-off suite is unchanged, and a DECISIONS entry records the unit. Looks are
judged on lookbook frames on a real GPU, which this session does not have: the PR says so. Merge waits for Kevin.
