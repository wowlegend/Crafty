// gold.ts: gold in the giant's cracks, a quarter of the net for each crystal a player has broken, running out from that
// crystal's place to the tips of its claws. The net is cut from the model's own triangles by scripts/art/giant/gold.ts, so it
// is one draw on the giant's skeleton; how a line looks is goldLook.ts, and goldNode.ts for WebGPU.
import * as THREE from 'three';
import type { makeSkyFrame } from '../../render/mood.js';
import { WEBGPU } from '../../render/rendererBackend.js';
import { goldLook, goldUniforms } from './goldLook.ts';

type SkyFrame = ReturnType<typeof makeSkyFrame>;
/** Seconds for a quarter to run from the crown to the tips, and to drain back when the giant wakes again. */
const RUN_S = 3, DRAIN_S = 2.2;
/** Past the tips, by when the last of the bright front has gone by. */
const FULL = 1.25;
const BREATH_S = 5;
/** The skeleton's names for the numbers in the file, as the script wrote them. */
const BONES = ['body', ...[0, 1].flatMap((i) => ['upper', 'fore', 'claw', 'thumb'].map((n) => `arm${i}_${n}`))];

/** The file's net: [corners, indices], then every x, y, z and index as its step from the last, the look's four bytes, the bone. */
function unpack(raw: ArrayBuffer, boneAt: (name: string) => number): THREE.BufferGeometry {
  const [verts = 0, count = 0] = new Uint32Array(raw, 0, 2), step = new Int16Array(raw, 8, verts * 3 + count), bytes = new Uint8Array(raw, 8 + step.byteLength);
  const position = new Float32Array(verts * 3), look = new Uint8Array(verts * 4), bone = new Uint16Array(verts * 4), weight = new Uint8Array(verts * 4), index = new Uint16Array(count), at = BONES.map(boneAt);
  for (let c = 0; c < 3; c++) for (let i = 0, v = 0; i < verts; i++) { v += step[c * verts + i]!; position[i * 3 + c] = v / 500; }
  for (let i = 0, v = 0; i < count; i++) { v += step[verts * 3 + i]!; index[i] = v; }
  for (let i = 0; i < verts; i++) {
    for (let c = 0; c < 4; c++) look[i * 4 + c] = bytes[c * verts + i]!;
    bone[i * 4] = at[bytes[verts * 4 + i]!]!; weight[i * 4] = 255;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3)); g.setAttribute('gold', new THREE.BufferAttribute(look, 4, true));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(bone, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4, true));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

export interface Gold {
  mesh: THREE.SkinnedMesh;
  /** The first `mended` quarters lit: at once the first time it is asked, and from then on as gold runs or drains. */
  run(mended: number, dt: number): void;
  /** As bright as white stone in this sky, `off` metres away, `t` seconds. */
  light(sky: SkyFrame, off: number, t: number): void;
  dispose(): void;
}

export async function makeGold(raw: ArrayBuffer, skeleton: THREE.Skeleton, boneAt: (name: string) => number): Promise<Gold> {
  const u = goldUniforms(), material = WEBGPU ? (await import('./goldNode.ts')).goldNode(u) : goldLook(u);
  const mesh = new THREE.SkinnedMesh(unpack(raw, boneAt), material), front = u.front.value;
  mesh.name = 'giant-gold'; mesh.visible = false; mesh.renderOrder = 1; // on the rock, under whatever flies over it
  mesh.bind(skeleton, new THREE.Matrix4());
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 4, 0), 75);
  let begun = false;
  return {
    mesh,
    run(mended, dt) {
      let most = 0;
      for (let q = 0; q < 4; q++) {
        const was = front.getComponent(q), to = q < mended ? FULL : 0;
        const next = !begun ? to : to > was ? Math.min(to, was + dt * (FULL / RUN_S)) : Math.max(to, was - dt * (FULL / DRAIN_S));
        front.setComponent(q, next);
        most = Math.max(most, next);
      }
      begun = true;
      mesh.visible = most > 0;
    },
    light(sky, off, t) {
      // By night and in the shade it keeps six tenths of what it has at noon, and is then the brightest thing there.
      const sun = (sky.keyIntensity * 0.85 + sky.hemiIntensity * 0.5 + sky.ambientIntensity * 0.5) / Math.PI;
      u.level.value = Math.max(0.62, Math.min(1.12, sun)) * Math.exp(-off / 900);
      u.breath.value = (t % BREATH_S) / BREATH_S * Math.PI * 2;
    },
    dispose() { mesh.geometry.dispose(); material.dispose(); },
  };
}
