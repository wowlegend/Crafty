# The meadow: dense GPU grass (graphics path step 4)

Brief: the research order (task u32d9587e, 2026-12-17) puts GPU grass after upscaling. Today each chunk draws at most
50 flat 0.4 x 0.7 m cards on a 2 m lattice (OI-70: bald strips; one-material-grammar/b: rows 13-15 bare, blades float).
A Zelda meadow wants tens of blades a square metre near the camera, thinning with distance, swaying in rolling gusts.

## Shape

- **Worker (pure `world/meadow.js`):** every natural grass column gets `MEADOW_LAYERS` clumps, stored layer by layer, so
  the first `k` layers of a chunk are an even `k` clumps a square metre over all of it. Each clump is a world origin
  (x, y on the ground, z) plus its layer, and a tint (biome multiplier times a small spread). Smooth ground: y is the
  four column centres blended as surface nets places the surface; a clump touching an edited column is left out.
- **Draw (`render/Meadow.jsx`):** one shared clump geometry (three tapered, curved blades), one instanced draw per chunk,
  `instanceCount` set each frame from the chunk's nearest distance: a tier's `meadow` row says how many layers, full
  density inside `near`, none past `end`. In the shader a clump past its layer's distance shrinks to nothing, so
  thinning never pops.
- **Shading:** WebGL (onBeforeCompile) and WebGPU (node) twins, as the old grass had: wind in rolling gusts plus a per-
  clump flutter, the bend away from up to eight bodies, the foliage normal toward up, darker roots and lighter tips.

## Steps (red first)

1. `world/meadow.test.js`: layer prefix covers the chunk evenly (every 4 x 4 block of grass columns has clumps in the
   first two layers); no clump over a non-grass or edited column; smooth y within 5 cm of the blended centres; count is
   layers x grass columns. Red, then build `meadow.js`.
2. Worker posts `meadow` (transferred buffers) in place of `grassTops`; `liftBlades`, `grassTops` and the 50-card
   `OptimizedGrassSystem` go. Re-point grass-revival and smooth-ground-worker gates at behaviour.
3. `render/meadowDensity.js` (pure): `layersAt(d, row)` and `chunkInstanceCount`; tests at the tier rows' edges.
4. Materials and `Meadow.jsx`; webgpuRenderer installs the node twin; gates build both (node graph builds, GLSL compiles
   in the node test harness the old grass gate used).
5. Build, lint, unit; mutation-proof each new assertion; lookbook frames on the Mac runner judge density and colour.

## Gates

`world/meadow.test.js`, `tests/gates/meadow-density-gates.test.js`, re-pointed `grass-revival-gates`,
`grass-node-material-gates`, `smooth-ground-worker-gates`; build; lint; real-GPU look sheet under both renderers.
