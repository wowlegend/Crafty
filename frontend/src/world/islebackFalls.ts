// The water the Isleback sheds. The pond on its back runs over, down its flank and off the hem of a wing, and rain and cloud run off the rest of
// it: long veils that leave its trailing edges, are left behind by it, and are mist before they come to the ground. When it has gone over and the sun is behind
// whoever looks after it, a rainbow stands in them.
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { abs, acos, attribute, cameraPosition, clamp, dot, exp, float, max, mix, normalize, positionWorld, pow, sin, smoothstep, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Float, Vec3, Vec4 } from '../types/nodes.ts';
import { cloths } from './farLandMaps.ts';

/** Where one leaves it, in metres from its middle (it swims toward -z), and how wide it is there. The widest is the pond's. */
const VEILS = [[-28, -0.4, 12, 14], [-39, -1, 10.6, 3], [-47, -0.9, 10.2, 6.5], [-62, 1, 18, 4.4], [33, -0.6, 12, 8.5], [44, -1, 10.4, 2.6], [52, 0.4, 12.6, 6], [66, 1.2, 18.4, 3.6], [-20, 3.1, 73.4, 2.6], [21, 2.7, 73.6, 2.6]] as const;
/** For how many seconds one can see it fall. */
const FALLS_FOR = 4.5;
const ROWS = 18, ACROSS = 6;

/** All of them as one shape: `position` where a drop left the beast, `own` how long ago, how far across its veil (-1 to 1), the veil's width there and its lot. */
export function veilsShape(): THREE.BufferGeometry {
  const place: number[] = [], own: number[] = [], index: number[] = [];
  VEILS.forEach(([x, y, z, wide], v) => {
    const first = place.length / 3;
    for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= ACROSS; i++) {
      const u = (i / ACROSS) * 2 - 1;
      place.push(x + u * wide / 2, y, z); own.push((j / ROWS) * FALLS_FOR, u, wide, v * 0.37);
      if (i < ACROSS && j < ROWS) { const a = first + j * (ACROSS + 1) + i, b = a + ACROSS + 1; index.push(a, b, a + 1, a + 1, b, b + 1); }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(place, 3)); g.setAttribute('own', new THREE.Float32BufferAttribute(own, 4));
  g.setIndex(index);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -40, 35), 135);
  return g;
}

interface From { lift(x: Float, z: Float, ago: Float): Float; time: Float; rays: Vec3; dome: Vec3; sun: Vec3; here: Float }
/** `lift` how far a point of it was lifted so long ago, `time` seconds, `rays` and `dome` the light of the hour, `sun` where it comes from, `here` how much of the beast the haze leaves. */
export function shedWater({ lift, time, rays, dome, sun, here }: From) {
  const down = uniform(new THREE.Vector3(0, -1, 0)), pace = uniform(12.5), from = attribute<'vec3'>('position', 'vec3'), own = attribute<'vec4'>('own', 'vec4'), ago = own.x, u = own.y;
  // It falls as things do, and what the beast gave it of its own way the air takes from it: so it hangs back in a long bow.
  const fell = ago.mul(ago).mul(4.6), behind = ago.sub(float(1).sub(exp(ago.mul(-0.8))).div(0.8)).mul(pace), spread = own.z.mul(ago.mul(ago).mul(0.1)), sway = sin(time.mul(0.9).sub(ago.mul(1.7)).add(own.w.mul(17))).mul(ago.mul(ago)).mul(0.28);
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.positionNode = from.add(vec3(u.mul(spread).mul(0.5).add(sway), lift(from.x, from.z, ago), behind)).add((down as unknown as Vec3).mul(fell));
  // Its threads are where they were when they left, so they are drawn out as they fall.
  const at = varying(own) as unknown as Vec4, t = at.x, x = at.y.mul(at.z).mul(t.mul(t).mul(0.1).add(1)).mul(0.5), sheet = (wide: number, long: number, slip: number) => texture(cloths.cloth, vec2(x.mul(wide).add(at.w).add(slip), t.sub(time).mul(long).add(at.w.mul(5))));
  const threads = sheet(0.085, 0.11, 0).r.mul(0.58).add(sheet(0.21, 0.31, 0.4).a.mul(0.42)).toVar(), open = smoothstep(0.1, 2.4, t);
  const body = smoothstep(1, mix(float(0.55), float(0.2), open), abs(at.y).add(threads.sub(0.47).mul(mix(float(0.7), float(2.4), open)))), torn = mix(float(1), smoothstep(0.36, 0.6, threads), open);
  const much = body.mul(torn).mul(smoothstep(0, 0.2, t)).mul(pow(smoothstep(FALLS_FOR, 0.8, t), float(0.8)));
  const way = normalize(positionWorld.sub(cameraPosition)), b = acos(clamp(dot(way, sun.negate()), -1, 1)).mul(180 / Math.PI).sub(40.2).div(2.6).toVar(), hump = (mid: number) => { const d = b.sub(mid).div(0.34); return exp(d.mul(d).negate()); };
  // White, for it takes the sun from any side; toward the sun it is brighter still, as spray is.
  const light = rays.mul(threads.mul(0.45).add(0.45).add(pow(max(dot(way, sun), 0), 6).mul(0.5))).add(dome.mul(1.05)).add(vec3(hump(0.95), hump(0.55), hump(0.12)).mul(rays).mul(0.8));
  m.colorNode = vec4(light, much.mul(0.86).mul(here)) as unknown as Node<'vec4'>;
  m.name = 'isleback water';
  const mesh = new THREE.Mesh(veilsShape(), m), q = new THREE.Quaternion();
  Object.assign(mesh, { name: 'isleback-water', renderOrder: 1 });
  return {
    mesh,
    /** The beast leans; what falls from it does not. `mps`: how fast it swims. */
    hang(beast: THREE.Quaternion, mps: number) { pace.value = mps; down.value.set(0, -1, 0).applyQuaternion(q.copy(beast).invert()); },
    dispose() { mesh.geometry.dispose(); m.dispose(); },
  };
}
