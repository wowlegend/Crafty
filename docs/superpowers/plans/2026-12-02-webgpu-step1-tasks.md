# WebGPU step 1: the renderer behind `?renderer=webgpu` (task script)

Plan: `docs/superpowers/plans/2026-12-01-webgpu-renderer-plan.md`, Order step 1. Registry: `TRIAGE:webgpu-renderer`.
Kevin, 2026-12-02: "Finish all things on your plan"; a WebGPU merge to main waits for his yes.

## What step 1 is

With `?renderer=webgpu` the Canvas is built by an async factory that returns three's `WebGPURenderer` after
`init()`: WebGPU where the browser has it, three's own WebGL 2 backend where it does not. Without the flag nothing
changes: same renderer, same chunks, same precache.

Under the flag, until steps 2 and 3:
- the pmndrs post chain is not mounted (it is WebGL only), so no bloom, grade, SMAA, god rays or vignette, and the
  first-person hands (drawn by the chain's viewmodel pass) are not drawn; the renderer applies Neutral tone mapping
  itself, the operator the chain uses;
- a `ShaderMaterial` or `onBeforeCompile` material renders as three maps it (an error logged per material), which is
  what step 2 replaces.

## Gates, red first

1. `src/render/rendererBackend.test.js`: the flag is on only for `renderer=webgpu`, and a WebGPURenderer is left with
   Neutral tone mapping after R3F's configure; `src/render/webgpuRenderer.test.js`: the factory awaits `init()` before
   returning. Red: the modules do not exist.
2. `tests/scripts/service-worker.test.js`: a chunk built from three's WebGPU build is not precached, and a control
   chunk is. Red: the plugin precaches every chunk.
3. `scripts/ci/bundle-budget.mjs`: three's WebGPU build is in some chunk (denominator), and that chunk is in no boot
   chunk's static import graph. Red before the import exists (no chunk holds it), and red with the import but without
   the `three` group's exclusion (it lands in the boot `three` chunk).
4. `glDiagnostics` test: a WebGPURenderer reports `WebGPU` or `WebGPU (WebGL 2 backend)`, not `unknown`.
5. `tests/e2e/renderer-webgpu.spec.js`: boots with the flag, the tracked renderer is a WebGPURenderer, play starts,
   the canvas is not blank, frames advance and no crash-class error is thrown. Runs in CI only (no local browser).

## Build

- `src/render/rendererBackend.js` (boot): `isWebGPUSearch`, `WEBGPU`, `configureCreatedRenderer`.
- `src/render/webgpuRenderer.js` (lazy, fetched under the flag): `createWebGPURenderer`.
- `GameScene.jsx`: the `gl` prop is the factory under the flag; `PostFX` is not mounted; the context-loss test hook
  is registered only for a WebGLRenderer.
- `glDiagnostics.js`: names the WebGPU backends.
- `vite.config.js`: the `three` group leaves out `three/build/three.webgpu*`; the service worker skips its chunk.

## Done when

Every gate above is green on CI's `ci ok`, the flag-off e2e suite is unchanged, the boot set's bytes are unchanged
(bundle-budget prints them), and a DECISIONS entry records step 1. The PR waits for Kevin's yes to merge.
