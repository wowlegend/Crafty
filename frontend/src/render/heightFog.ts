// The valley-mist profile both renderers fog the world with: full distance fog at and below FOG_SEA_LEVEL, thinning to
// FOG_RESIDUAL of it by FOG_SEA_LEVEL + FOG_HEIGHT_FALLOFF metres, so distant peaks read clear while the valley floor
// reads misty. The WebGL renderer compiles it from the fog ShaderChunks render/Atmosphere.jsx patches; the WebGPU
// renderer never compiles those chunks, so it takes the same profile as a fog node (render/heightFogNode.js).
import type { Fog, FogExp2 } from 'three';
import type { Node } from 'three/webgpu';

export const FOG_SEA_LEVEL = 56.0;        // world Y at/below which fog is at full density
export const FOG_HEIGHT_FALLOFF = 34.0;   // metres over which fog thins toward the residual floor
export const FOG_RESIDUAL = 0.55;         // min fog multiplier high up (keep subtle, not zero)

type FogNodeFactory = (fog: Fog | FogExp2) => Node;
let makeFogNode: FogNodeFactory | null = null;
/**
 * What Atmosphere sets as scene.fogNode beside the scene's fog: render/webgpuRenderer.js installs the node one after
 * init, before mount. Null under WebGL, whose fog is three's own with the patched chunks.
 */
export function setHeightFogNodeFactory(make: FogNodeFactory | null) { makeFogNode = make; }
export function heightFogNodeFactory() { return makeFogNode; }
