// wreckMast.ts: what still stands of a sunken ship's mainmast (missions/secrets/DeepsView.tsx): the spar itself, its top with a rail round it, a yard that hangs askew with the rags of
// a sail in the current, and at the head, out of the water, a lamp. In her model's own frame.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import { abs, attribute, cos, float, mix, positionLocal, positionWorld, sin, smoothstep, time, uniform, uv, vec3 } from 'three/tsl';
import { lie } from '../world/wreckShape.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import { MAST_X, mastTop, type Wreck } from '../world/wrecks.ts';
import { makeSeededRandom } from '../game/seededRandom.ts';

const V = (p: readonly [number, number, number]) => new THREE.Vector3(...p);
const FROM = 4.4, WOOD = new THREE.Color('#a58462'), DARK = new THREE.Color('#6e5a45'), CLOTH = new THREE.Color('#ddd3b8');

/** A round spar from `a` to `b`, its colour in the corners. */
function spar(a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, colour: THREE.Color, sides = 9, rings = 10): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rb, ra, a.distanceTo(b), sides, rings), n = g.getAttribute('position').count, c = new Float32Array(n * 3), y = g.getAttribute('position');
  for (let i = 0; i < n; i++) { const k = 0.72 + 0.28 * Math.abs(Math.sin(i * 12.9898) * 43758.5453 % 1) + 0.12 * Math.sin(y.getY(i) * 2.1); c.set([colour.r * k, colour.g * k, colour.b * k], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}
function joined(all: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry(), index: number[] = [];
  let at = 0;
  for (const g of all) { for (const i of g.index!.array) index.push(i + at); at += g.getAttribute('position').count; }
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3]] as const) out.setAttribute(name, new THREE.BufferAttribute(Float32Array.from(all.flatMap((g) => [...g.getAttribute(name).array])), size));
  out.setIndex(index);
  return out;
}

export function mastOf(w: Wreck) {
  const r = makeSeededRandom(`mast ${w.key}`), high = mastTop(w), at = (b: number, x = 0, a = 0) => V(lie(MAST_X + x, a, b));
  const top = at(high), nest = high - 3.6, parts = [spar(at(FROM - 1.5), at(high * 0.55), 0.36, 0.3, WOOD, 11), spar(at(high * 0.55), top, 0.3, 0.16, WOOD, 11)];
  // The top: a round floor and its rail.
  for (let k = 0; k < 12; k++) {
    const p = (q: number, d: number, up: number) => at(nest + up, Math.cos((q / 12) * 6.2832) * d, Math.sin((q / 12) * 6.2832) * d);
    parts.push(spar(p(k, 0.1, 0), p(k, 1.12, 0), 0.13, 0.13, DARK, 4, 1));
    if (k === 4 || k === 5) continue; // where it broke
    parts.push(spar(p(k, 1.05, 0), p(k, 1.18, 0.95), 0.045, 0.045, WOOD, 5, 1), spar(p(k, 1.18, 0.95), p(k + 1, 1.18, 0.95), 0.06, 0.06, WOOD, 5, 1));
  }
  for (const b of [high * 0.3, high * 0.55, nest - 0.7]) for (let k = 0; k < 3; k++) parts.push(spar(at(b + k * 0.17 - 0.08), at(b + k * 0.17 + 0.08), 0.39, 0.39, DARK, 11, 1));
  // Its yard hangs by one end, and the sail by that.
  const yard = high * 0.62, tilt = 0.42, ends = [-1, 1].map((e) => at(yard + e * 5.2 * Math.sin(tilt), e * 5.2 * Math.cos(tilt), 0.34)) as [THREE.Vector3, THREE.Vector3];
  parts.push(spar(ends[0], ends[1], 0.17, 0.13, WOOD, 8, 8));
  // What still holds it all: ropes to her rail.
  for (const [x, a] of [[-3.4, 3], [2.2, 3], [-3.4, -3], [2.2, -3]] as const) parts.push(spar(V(lie(MAST_X + x, a, 5.4)), at(nest - 0.2), 0.035, 0.03, DARK, 4, 6));

  const wood = new MeshStandardNodeMaterial({ roughness: 0.86 });
  // Green with weed as far as the sea reaches, bleached over it.
  const under = smoothstep(SEA_LEVEL + 0.7, SEA_LEVEL - 0.6, positionWorld.y), grown = sin(positionLocal.x.mul(3.1).add(positionLocal.y.mul(2.3))).mul(sin(positionLocal.z.mul(2.7).sub(positionLocal.y.mul(1.1)))).mul(0.5).add(0.5);
  const own = attribute<'vec3'>('color', 'vec3');
  wood.colorNode = mix(own.mul(1.25), mix(own.mul(0.8), vec3(0.1, 0.2, 0.09), grown.mul(0.75)), under);

  // The rags: strips of cloth of uneven length under the yard.
  const pos: number[] = [], tex: number[] = [], own2: number[] = [], index: number[] = [], strips = 11, rows = 9;
  for (let k = 0; k < strips; k++) {
    if (r() < 0.16) continue;
    const long = 2.2 + 5.5 * r() ** 1.3, u0 = 0.04 + (0.92 * k) / strips, u1 = u0 + (0.92 / strips) * (0.8 + 0.35 * r()), seed = r();
    for (let j = 0; j <= rows; j++) for (const u of [u0, u1]) {
      const t = j / rows, p = ends[0].clone().lerp(ends[1], u === u0 ? u0 + (u1 - u0) * 0.35 * t * seed : u1 - (u1 - u0) * 0.4 * t * (1 - seed)), down = at(0).sub(at(1)).normalize();
      p.addScaledVector(down, t * long * (0.9 + 0.1 * Math.sin(u * 40)));
      pos.push(...p.toArray()); tex.push(u, t); own2.push(seed);
    }
    const o = pos.length / 3 - (rows + 1) * 2;
    for (let j = 0; j < rows; j++) index.push(o + j * 2, o + j * 2 + 1, o + j * 2 + 2, o + j * 2 + 1, o + j * 2 + 3, o + j * 2 + 2);
  }
  const rag = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2)).setAttribute('own', new THREE.Float32BufferAttribute(own2, 1));
  rag.setIndex(index); rag.computeVertexNormals();
  const cloth = new MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.95 }), t = uv().y, seedN = attribute<'float'>('own', 'float');
  const sway = sin(time.mul(0.7).add(t.mul(2.4)).add(seedN.mul(9))).mul(t.mul(t)).mul(0.9), out = V(lie(0, 0, 0)).sub(V(lie(0, 1, 0)));
  cloth.positionNode = positionLocal.add(vec3(out.x, out.y, out.z).mul(sway)).add(vec3(cos(time.mul(0.53).add(seedN.mul(17)).add(t.mul(3))).mul(t).mul(0.35), 0, 0));
  cloth.colorNode = vec3(CLOTH.r, CLOTH.g, CLOTH.b).mul(mix(float(1.1), float(0.7), t)).mul(abs(sin(uv().x.mul(95))).mul(0.14).add(0.86));

  // The lamp: gold, for what she holds is magic, and out of the water.
  const glass = new MeshBasicNodeMaterial({ fog: false }), beat = uniform(1);
  glass.colorNode = vec3(1, 0.74, 0.3).mul(beat.mul(2.6));
  const lamp = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 1), glass), post = top.clone().add(new THREE.Vector3(0, 0, 0));
  lamp.position.copy(post).addScaledVector(at(1).sub(at(0)), 0.26);
  const cage = [0, 1, 2, 3].map((k) => { const a = (k / 4) * 6.2832; return spar(at(high - 0.05, Math.cos(a) * 0.2, Math.sin(a) * 0.2), at(high + 0.55, Math.cos(a) * 0.17, Math.sin(a) * 0.17), 0.028, 0.028, DARK, 4, 1); });
  cage.push(spar(at(high + 0.52), at(high + 0.72), 0.26, 0.05, DARK, 8, 1), spar(at(high - 0.08), at(high + 0.02), 0.26, 0.26, DARK, 8, 1));

  const mesh = new THREE.Mesh(joined([...parts, ...cage]), wood), rags = new THREE.Mesh(rag, cloth), group = new THREE.Group();
  for (const m of [mesh, rags]) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; }
  group.add(mesh, rags, lamp);
  return {
    group, lamp,
    step() { const s = performance.now() / 1000; beat.value = 1 + 0.12 * Math.sin(s * 3.1) + 0.08 * Math.sin(s * 7.3); },
    drop() { for (const m of [mesh, rags, lamp]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } },
  };
}
