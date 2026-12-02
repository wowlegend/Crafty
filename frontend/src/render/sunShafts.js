/**
 * The sun's shafts: GameScene's GodRays (pmndrs postprocessing, WebGL) and render/nodePostFx.jsx's twin (three's
 * WebGPURenderer) read the one set, so the two renderers cast the same light.
 */
export const SUN_SHAFTS = Object.freeze({ density: 0.97, decay: 0.95, weight: 1.1, exposure: 0.88, clampMax: 1 });
