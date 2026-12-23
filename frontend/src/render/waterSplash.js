import { MeshBasicNodeMaterial } from 'three/webgpu';
import { uniform, instancedBufferAttribute, positionGeometry, uv, vec2, vec3, vec4, float, length, smoothstep, cameraViewMatrix, max } from 'three/tsl';
import * as THREE from 'three';
import { SEA_LEVEL } from '../world/oceanProfile.js';
import { water } from './waterNodes.js';

// Drops thrown up where something runs or falls into the water: a fixed pool of small discs, each on its own arc, worked
// out on the GPU from where and when it was thrown. One draw while any is in the air, none otherwise.

const DROPS = 128;
const LIFE = 0.9;

/** The pool: a mesh to mount, `throwAt` to add a splash, `advance` once a frame. */
export function createSplash() {
  const from = new THREE.InstancedBufferAttribute(new Float32Array(DROPS * 4).fill(-99), 4); // x, z, when, size
  const speed = new THREE.InstancedBufferAttribute(new Float32Array(DROPS * 3), 3);
  from.setUsage(THREE.DynamicDrawUsage); speed.setUsage(THREE.DynamicDrawUsage);
  const now = uniform(0);
  const f = instancedBufferAttribute(from), v = instancedBufferAttribute(speed);
  const age = now.sub(f.z);
  const alive = smoothstep(0, 0.03, age).mul(float(1).sub(smoothstep(LIFE * 0.6, LIFE, age)));
  const at = vec3(f.x, SEA_LEVEL, f.y).add(v.mul(age)).sub(vec3(0, age.mul(age).mul(4.9), 0));
  const right = vec3(cameraViewMatrix.element(0).x, cameraViewMatrix.element(1).x, cameraViewMatrix.element(2).x);
  const up = vec3(cameraViewMatrix.element(0).y, cameraViewMatrix.element(1).y, cameraViewMatrix.element(2).y);
  const size = f.w.mul(alive).mul(smoothstep(SEA_LEVEL - 0.25, SEA_LEVEL, at.y));
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  material.positionNode = at.add(right.mul(positionGeometry.x.mul(size))).add(up.mul(positionGeometry.y.mul(size)));
  const r = length(uv().sub(vec2(0.5))).mul(2);
  const light = water.sunLight.add(water.skyLight);
  material.colorNode = vec4(max(light, vec3(0.02)).mul(1.15), float(1).sub(smoothstep(0.55, 1, r)).mul(0.85));
  material.name = 'splash';
  const geometry = new THREE.PlaneGeometry(1, 1);
  const mesh = new THREE.InstancedMesh(geometry, material, DROPS);
  mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 2;
  let next = 0, last = -99;
  return {
    mesh,
    /** A ring of drops at a world (x, z), `force` 0.3 a hurried step to 2 a fall. */
    throwAt(x, z, force) {
      const n = Math.min(14, 4 + Math.round(force * 5));
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, out = (0.5 + Math.random() * 0.9) * (0.5 + force * 0.6);
        from.setXYZW(next, x + Math.cos(a) * 0.25, z + Math.sin(a) * 0.25, now.value, 0.035 + Math.random() * 0.05 * (0.6 + force * 0.5));
        speed.setXYZ(next, Math.cos(a) * out, 1.3 + Math.random() * 1.5 * (0.5 + force), Math.sin(a) * out);
        next = (next + 1) % DROPS;
      }
      from.needsUpdate = speed.needsUpdate = true;
      last = now.value;
    },
    advance(delta) { now.value += delta; mesh.visible = now.value - last < LIFE; },
    dispose() { geometry.dispose(); material.dispose(); mesh.dispose(); },
  };
}
