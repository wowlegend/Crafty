## 2026-12-18 (temporal upscaling on the WebGPU chain) — [LOOP]

D+1. **Where WebGPU itself draws, three r187's TAAU replaces TRAA, and the canvas draws up to 1.5 times sharper than
the world is shaded** (frontend/src/render/nodePostFx.jsx applyRenderScale, frontend/src/render/pixelBudget.js
upscaledDpr and renderScaleFor, frontend/src/GameScene.jsx). The pixel budget (item a of the steady-cool plan) set the
canvas's ratio to what a tier can shade, so a Retina laptop at high drew 1.47 where its screen shows 2. Now the world,
its ambient-lit frame and the ambient pass are drawn at the budget's pixels and TAAU, one pass that anti-aliases and
upscales from jittered history, rebuilds them at a canvas up to UPSCALE (1.5, FSR's "Quality" ratio) times the budget
dpr, never past the screen's own ratio or 2. The shaded pixels are what the budget dpr drew on every reference screen
and tier (pixel-budget-gates); only the passes after the resolve (bloom, grade, tone mapping, the sun's shafts at half
size) run at the canvas's size. The WebGL renderer and three's WebGL 2 backend keep the budget dpr and no upscaler: a
chain without TAAU stays whole. Frame cost on a real GPU is open as `REVIEW:webgpu:taau-frame-cost`. Reflection: the
upscaler was already in the pinned three, two releases old; before building a render feature, list what the pinned
engine's examples ship (`ls node_modules/three/examples/jsm/tsl/display`), as this one began.
