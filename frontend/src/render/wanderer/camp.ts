// camp.ts: what somebody has built on the Wanderer's back (world/wandererHere.ts LANDING): a landing of planks on its side, with a rail and a lantern, and the rope ladder that
// hangs from it. It reaches the ground when the beast lies down.
import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, float, mix, positionGeometry, sin, uniform, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Vec3 } from '../../types/nodes.ts';
import { HANGS_M, LANDING, rungs, seat } from '../../world/wandererHere.ts';

const WOOD = ['#8a6a48', '#7b5c3d', '#977653', '#6e5236'], ROPE = '#b79c6c', IRON = '#3a3430', GLASS = '#ffc36a';

export function makeCamp() {
  let lot = 41; const r = () => (lot = (lot * 48271) % 2147483647) / 2147483647;
  const parts: THREE.BufferGeometry[] = [], hanging: THREE.BufferGeometry[] = [];
  const box = (into: THREE.BufferGeometry[], [w, h, d]: readonly [number, number, number], [x, y, z]: readonly [number, number, number], hex: string, turn: readonly [number, number, number] = [0, 0, 0], gives = 0) => {
    const g = new THREE.BoxGeometry(w, h, d), n = g.getAttribute('position').count, c = new THREE.Color(hex), own = 0.86 + 0.28 * r(), paint = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) paint.set([c.r * own, c.g * own, c.b * own, gives], i * 4);
    g.setAttribute('paint', new THREE.BufferAttribute(paint, 4)); g.deleteAttribute('uv');
    g.rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2]).translate(x, y, z); into.push(g);
  };
  const wood = () => WOOD[Math.floor(r() * WOOD.length)]!, { long, wide } = LANDING;
  // Planks from the turf out, on two beams that run back into the hill, and two props.
  const N = 11, each = (wide * 2) / N;
  for (let i = 0; i < N; i++) box(parts, [each * 0.93, 0.13, long * 2 + (r() - 0.5) * 0.4], [-wide + each * (i + 0.5), -0.07 + (r() - 0.5) * 0.03, (r() - 0.5) * 0.12], wood(), [0, (r() - 0.5) * 0.02, 0]);
  for (const s of [-1, 1]) {
    box(parts, [wide * 2 + 5, 0.26, 0.26], [2.4, -0.27, s * long * 0.7], WOOD[3]!);
    box(parts, [0.24, 4.6, 0.24], [-wide + 1.5, -2.1, s * long * 0.7], WOOD[3]!, [0, 0, -0.62]);
    box(parts, [0.2, 1.5, 0.2], [-wide + 0.2, 0.6, s * (long - 0.1)], WOOD[1]!); box(parts, [0.2, 1.4, 0.2], [0.4, 0.6, s * (long - 0.1)], WOOD[1]!); box(parts, [0.18, 1.3, 0.18], [wide - 0.2, 0.55, s * (long - 0.1)], WOOD[1]!);
    for (const y of [1.18, 0.62]) box(parts, [wide * 2, 0.09, 0.09], [0, y, s * (long - 0.1)], ROPE);
  }
  // Its lantern, on a tall post by the ladder.
  box(parts, [0.22, 3.6, 0.22], [-wide + 0.2, 1.7, -long + 0.1], WOOD[1]!); box(parts, [1.1, 0.14, 0.14], [-wide - 0.2, 3.4, -long + 0.1], WOOD[1]!);
  box(parts, [0.05, 0.4, 0.05], [-wide - 0.62, 3.15, -long + 0.1], IRON); box(parts, [0.46, 0.08, 0.46], [-wide - 0.62, 2.95, -long + 0.1], IRON); box(parts, [0.34, 0.46, 0.34], [-wide - 0.62, 2.68, -long + 0.1], GLASS, [0, 0, 0], 1); box(parts, [0.42, 0.07, 0.42], [-wide - 0.62, 2.42, -long + 0.1], IRON);
  // The ladder, from its foot up: its rungs face the way one climbs.
  for (const s of [-1, 1]) box(hanging, [0.085, HANGS_M, 0.085], [s * 0.42, HANGS_M / 2, 0], ROPE);
  for (let y = 0.3; y < HANGS_M; y += 0.42) box(hanging, [0.98, 0.075, 0.1], [(r() - 0.5) * 0.05, y, 0], wood(), [0, 0, (r() - 0.5) * 0.05]);

  const m = new MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 }), dark = uniform(0), paint = attribute<'vec4'>('paint', 'vec4'), grain = sin(positionGeometry.x.mul(9).add(positionGeometry.z.mul(37)).add(sin(positionGeometry.z.mul(5)).mul(2))).mul(0.5).add(0.5);
  m.name = 'wanderer camp';
  m.userData.openSky = true;
  m.colorNode = paint.rgb.mul(mix(float(0.78), float(1.08), grain)) as unknown as Vec3;
  m.emissiveNode = vec3(1, 0.55, 0.16).mul(paint.w).mul(mix(float(0.7), float(7), dark)) as unknown as Vec3;
  const landing = new THREE.Mesh(mergeGeometries(parts)!, m), rope = new THREE.Mesh(mergeGeometries(hanging)!, m), group = new THREE.Group();
  for (const mesh of [landing, rope]) { mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; }
  group.add(landing, rope); group.name = 'the-wanderers-camp';
  const at = new THREE.Vector3();
  return {
    group, dark,
    /** Where its breast has gone. */
    step() {
      landing.quaternion.copy(seat.lies); landing.position.copy(at.set(LANDING.x, LANDING.y, LANDING.z).applyQuaternion(seat.lies).add(seat.at));
      rope.position.set(rungs.x, rungs.y, rungs.z); rope.rotation.y = Math.atan2(rungs.ox, rungs.oz);
    },
    dispose() { landing.geometry.dispose(); rope.geometry.dispose(); m.dispose(); },
  };
}
