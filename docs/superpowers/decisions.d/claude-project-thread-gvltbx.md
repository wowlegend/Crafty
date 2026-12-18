## 2026-12-18 (World W2: the far land under WebGPU, at night and up close) — [LOOP]

D+1. **The WebGPU renderer gets the valley mist the WebGL one has had all along.** On PR #141's real-GPU frames the
far land under WebGPU (the default renderer) washed nearly white where the WebGL frames of the same pose kept their
hills. The height fog that thins the haze above the valleys is a patch to three's GLSL fog chunks
(`Atmosphere.jsx installHeightFog`), and node materials never read those chunks, so under WebGPU every metre of land
took the full exp2 fog. `render/heightFogNode.js` builds the same term as a fog node (exp2 on view depth, times the
height multiplier from `render/heightFog.js`, which both paths now share), and `Atmosphere` sets `scene.fogNode`
whenever a node factory is installed, which `webgpuRenderer.js` does at start. `tests/gates/height-fog-node-gates.test.js`
evaluates the node on the CPU (`tests/gates/_nodeEval.js`) against the GLSL formula at sea level, mid-slope and above
the falloff, and reads the scene fog's own colour and density by reference, so a mood change reaches it;
`sky-readers-wiring-gates` holds that `Atmosphere` installs it and `webgpuRenderer.test.js` that the renderer registers
the factory. Four mutants go red (no height thinning, the node reading view-space Y, no factory installed, no fog node set).

D+2. **The far sea gives up its colour at night as the near sea does.** The near sea desaturates toward its own
luminance as the sun sets (`render/oceanLook.js` `NIGHT_DESAT`), but the far field's water kept its day teal, so on
night frames a bright band ran from the ocean plane's edge to the horizon. `world/farWater.js` gives the far field the
same night weight, applied only to vertices at the far water's height (`FAR_WATER_Y`, within 1 m), in both the GLSL
(`FarField.jsx`) and node (`farFieldNodeMaterial.js`) materials. `tests/gates/far-water-night-gates.test.js` holds the
weight to the near sea's at every sun height, checks at the coast pose (seed 12345) that it reaches every far water
vertex and no land, and evaluates both builds; four mutants go red.

D+3. **The far hills are shaded with smooth normals.** Both far-field materials used flat shading, so within a few
hundred metres each hill broke into triangles that read as facets against the smooth near ground. `farField.js
ringNormals` gives every ring vertex a central-difference normal of the ring's own heights (sectors wrap, the radius
clamps at the ring's edges) and the skirt a level normal toward the centre; `stepRing` copies them with the positions,
allocating nothing per frame, and both materials drop `flatShading`. `far-field-gates` holds the normals within 1.5
degrees of an analytic hill's, the skirt's within 0.05 degrees, and that a stepped ring publishes them to a smooth
material; four mutants go red.

Reflection: all three came from reading PR #141's frames under both renderers side by side, which no gate had done:
each renderer's gates passed on its own terms, and the WebGPU path was simply missing a step the WebGL path took by a
global patch. A global GLSL chunk patch is invisible to node materials, so every patch needs a node twin, and the
twin needs a gate that evaluates it, not one that finds it. Process fix, in this PR: a rule in
`.claude/rules/game-code.md` that every `THREE.ShaderChunk` patch or `onBeforeCompile` look change ships its node
material twin with a CPU-evaluated gate. The next look frames recheck the WebGPU haze, the night coast and the far
hills; until then these three are proven by numbers, not by eye. The first CI run of this PR failed on knip's production pass (a JS
twin only the gates import, unmarked); the unit suite and lint had passed locally, so a twin oracle is marked
`@internal` when it is written, as `smoothWeightsOf` is.

D+4. **Smooth ground's paint no longer repeats at the metre.** On the wild-vista frame a stone cliff showed the same
cell of the stone tile in every square metre, so a mountain still read as stacked blocks (registry
`REVIEW:world-w2:cliff-block-grid`). Each triplanar projection (`world/smoothSurface.js`) now mixes the metre tile
with a second sample of the same tile turned 0.62 rad, stretched to 2.7 m and shifted, half and half, in the GLSL and
in the node twin. The two grids share no period, so the sum does not repeat, and both are the same tile, so the
colour's mean is unchanged. Cost: three more texture reads per smooth-ground fragment (six in all), only on smooth
ground. `smooth-surface-gates` runs the generated GLSL on the CPU against the real stone tile and holds the correlation
of the paint with itself one and two metres on below 0.7 down a cliff, across it both ways and over a floor (the old
paint scores 1.0, the new 0.09 to 0.52), and the wall's mean to the tile's; four mutants go red.

Reflection: every gate on the smooth paint asked which tile a projection reads and with which gradient, and none asked
what the paint looks like over distance, which is the thing a player sees. The new gate measures the property, not the
code. The row closes on a real-GPU cliff frame.
