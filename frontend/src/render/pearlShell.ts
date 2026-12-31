// pearlShell.ts: a giant shell that lies open or shut, and the pearl in it: two fans of the same ribs, cream and violet outside, mother-of-pearl within.
import * as THREE from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, dot, faceDirection, float, mix, normalView, normalize, positionLocal, positionViewDirection, sin, smoothstep, uniform, vec3 } from 'three/tsl';

const ROUND = 57, DEEP = 14, RIBS = 6.5;
/** One half, its hinge at the origin and its lip toward -z, bellied up; a metre across. */
function half() {
  const p: number[] = [], own: number[] = [], index: number[] = [];
  for (let j = 0; j <= DEEP; j++) for (let i = 0; i < ROUND; i++) {
    const u = (i / (ROUND - 1)) * 2 - 1, v = j / DEEP, a = u * 1.42, rib = Math.cos(u * Math.PI * RIBS), far = v * (1 + 0.075 * rib * v ** 3 - 0.16 * u * u * v), belly = Math.sin(Math.PI * Math.min(1, 0.06 + v * 0.8)) ** 0.8 * (1 - 0.42 * u * u);
    p.push(Math.sin(a) * far * 0.62, 0.3 * belly * (v > 0 ? 1 : 0.2) + 0.045 * rib * v * (0.3 + v) - 0.05 * v ** 6, -(0.16 + 0.84 * Math.cos(a)) * far * 0.86);
    own.push(v, rib);
  }
  for (let j = 0; j < DEEP; j++) for (let i = 0; i < ROUND - 1; i++) { const a = j * ROUND + i; index.push(a, a + 1, a + ROUND, a + 1, a + ROUND + 1, a + ROUND); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('own', new THREE.Float32BufferAttribute(own, 2)); g.setIndex(index); g.computeVertexNormals();
  return g;
}
/** What changes of it: how far the pearl shines in it, 0 to 1. */
export interface Shine { pearl: number }
function nacre(shine: Shine) {
  const m = new MeshStandardNodeMaterial({ side: THREE.DoubleSide, metalness: 0 });
  m.name = 'shell';
  const own = attribute<'vec2'>('own', 'vec2'), within = faceDirection.mul(-0.5).add(0.5), lines = sin(own.x.mul(own.x).mul(64)).mul(0.5).add(0.5), pearl = uniform(1).onRenderUpdate(() => shine.pearl);
  const coat = mix(mix(vec3(0.42, 0.22, 0.42), vec3(0.93, 0.8, 0.72), smoothstep(-0.6, 0.7, own.y)), vec3(0.96, 0.9, 0.84), lines.mul(0.35)), lean = dot(normalize(normalView), positionViewDirection).abs();
  const sheen = sin(vec3(0, 2.1, 4.2).add(lean.mul(7)).add(positionLocal.x.mul(4))).mul(0.13).add(vec3(0.5, 0.47, 0.52));
  m.colorNode = mix(coat, sheen, within);
  m.roughnessNode = mix(float(0.62), 0.22, within);
  m.emissiveNode = sheen.mul(vec3(0.5, 0.85, 1)).mul(within).mul(own.x.oneMinus().mul(0.16).add(0.03)).mul(pearl);
  return m;
}
export function pearlShell(shine: Shine) {
  const g = half(), m = nacre(shine), group = new THREE.Group(), low = new THREE.Mesh(g, m), high = new THREE.Mesh(g, m), ball = new THREE.SphereGeometry(0.105, 24, 16);
  low.scale.y = -0.8; low.position.y = 0.16;
  high.position.y = 0.17;
  const pm = new MeshStandardNodeMaterial({ metalness: 0, roughness: 0.14 }), lean = dot(normalize(normalView), positionViewDirection);
  pm.colorNode = vec3(0.95, 0.93, 0.97);
  pm.emissiveNode = mix(vec3(0.5, 0.75, 1), vec3(1, 0.93, 0.98), lean).mul(uniform(1).onRenderUpdate(() => shine.pearl)).mul(0.95);
  const pearl = new THREE.Mesh(ball, pm);
  pearl.position.set(0, 0.12, -0.42);
  for (const it of [low, high, pearl]) { it.castShadow = it.receiveShadow = true; group.add(it); }
  return { group, pearl, open: (k: number) => { high.rotation.x = 0.16 + 0.85 * k; }, drop() { g.dispose(); ball.dispose(); m.dispose(); pm.dispose(); } };
}
