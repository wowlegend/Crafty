import { MeshLambertNodeMaterial } from 'three/webgpu';
import {
  uniform, uniformArray, referenceAttribute, vec3, vec4, float, sin, cos, fract, mod, length, normalize, mix, select,
  positionGeometry, positionLocal, normalLocal, transformNormal, instanceColor, normalView, cameraViewMatrix,
} from 'three/tsl';
import * as THREE from 'three';

// The grass's material for three's WebGPURenderer (`?renderer=webgpu`; docs/superpowers/plans/
// 2026-12-01-webgpu-renderer-plan.md, step 2). That renderer does not run onBeforeCompile, so OptimizedGrassSystem.jsx's
// GLSL patch is written here again as nodes, term for term: the per-blade wind sway, the bend away from up to eight
// entities, and the foliage-card normal bent toward world up. Only the WebGPU path imports this module
// (render/webgpuRenderer.js), so three's node build stays out of the boot bundle.

/** Unused bend slots sit here; the shader skips a slot whose y is above BEND_IDLE_Y. */
const IDLE = 9999;
const BEND_IDLE_Y = 9990;
const BEND_SLOTS = 8;
const BEND_RADIUS = 2.2;

/** The blade-local offset the GLSL adds in begin_vertex: the wind sway plus the bend, on the top vertices only. */
function bladeOffset(instancePos, time, entities) {
  // A two-term hash of the instance translation, wrapped first so float32 keeps it at world distances.
  const ipos = mod(instancePos.xz, 128);
  const offset = fract(sin(ipos.x.mul(12.9898).add(ipos.y.mul(78.233))).mul(43758.5453)).mul(6.2831853);
  const sway = vec3(
    sin(time.mul(2.2).add(offset)).mul(0.12).add(sin(time.mul(0.8).add(offset.mul(2))).mul(0.06)),
    0,
    cos(time.mul(1.8).add(offset)).mul(0.08).add(cos(time.mul(0.6).add(offset.mul(1.5))).mul(0.04)),
  );
  let bend = vec3(0);
  for (let i = 0; i < BEND_SLOTS; i++) {
    const pos = entities.element(i);
    const diff = instancePos.sub(pos);
    const dist = length(diff);
    const force = float(BEND_RADIUS).sub(dist).div(BEND_RADIUS);
    const f2 = force.mul(force);
    const flat = normalize(vec3(diff.x, 0, diff.z));
    const dir = select(length(flat).lessThan(0.01), vec3(1, 0, 0), flat);
    const push = vec3(dir.x.mul(f2).mul(0.7), f2.mul(-0.25), dir.z.mul(f2).mul(0.7));
    bend = bend.add(select(pos.y.lessThanEqual(BEND_IDLE_Y).and(dist.lessThan(BEND_RADIUS)), push, vec3(0)));
  }
  return select(positionGeometry.y.greaterThan(0), sway.add(bend), vec3(0));
}

/**
 * A Lambert node material that does three's instancing itself, so the blade-local sway and bend go in before the
 * blade's matrix, as the GLSL's begin_vertex does: they turn with the blade's yaw and scale with it. three would apply
 * the matrix before a positionNode and bind it a second time to read the translation. The matrix and the tint are bound
 * per mesh as three binds its own (reference attributes), so every chunk's grass shares one build; a grass geometry's
 * three attributes plus those two fit three's vertex-buffer budget for that.
 */
class GrassNodeMaterial extends MeshLambertNodeMaterial {
  constructor(params, time, entities) {
    super(params);
    this.time = time;
    this.entities = entities;
  }

  setupPosition(builder) {
    const matrix = referenceAttribute('instanceMatrix', 'mat4');
    const local = positionGeometry.add(bladeOffset(matrix.element(3).xyz, this.time, this.entities));
    positionLocal.assign(matrix.mul(vec4(local, 1)).xyz);
    normalLocal.assign(transformNormal(normalLocal, matrix));
    if (builder.object.instanceColor) instanceColor.assign(referenceAttribute('instanceColor', 'vec3'));
    return positionLocal;
  }
}

/**
 * The grass node material, the twin of OptimizedGrassSystem.jsx's grassMaterial, for its instanced tufts. Its
 * uniforms are `userData.shader.uniforms` under the classic names, as the compiled classic shader's are, so
 * GrassWindDriver writes either the same way: `time.value`, and the Vector3s of `entityPositions.value`, which the
 * array uniform re-reads every render.
 */
export function createGrassNodeMaterial() {
  const slots = Array.from({ length: BEND_SLOTS }, () => new THREE.Vector3(IDLE, IDLE, IDLE));
  const time = uniform(0);
  const entities = uniformArray(slots, 'vec3');
  const material = new GrassNodeMaterial({ color: '#5E8A3E', side: THREE.DoubleSide }, time, entities);
  // The foliage-card normal (OptimizedGrassSystem.jsx S9b): the per-face view normal, mixed most of the way to world up.
  const up = normalize(cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz);
  material.normalNode = normalize(mix(normalView, up, 0.8));
  material.userData.shader = { uniforms: { time, entityPositions: { value: slots } } };
  material.name = 'grass (node)';
  return material;
}
