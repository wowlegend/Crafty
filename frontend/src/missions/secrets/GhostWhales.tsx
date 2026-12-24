// GhostWhales.tsx: the ghosts of the sky whales (whale.ts), seen from a kilometre off once the stars are out: a body of light as long as the
// bones it left, its beat running down it from the head, and what it stirs up falling behind it. Shaped here in code, to fit those bones.
import { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cos, float, fract, mix, modelWorldMatrix, mx_noise_float, normalWorld, normalize, positionGeometry, positionWorld, sin, smoothstep, uniform, uv, varying, vec3, vec4 } from 'three/tsl';
import { useFrame } from '@react-three/fiber';
import { worldNow } from '../../game/worldClock.ts';
import { makeSeededRandom } from '../../game/seededRandom.ts';
import { skyFrameRef } from '../../render/mood.ts';
import type { Statue } from './statues.ts';
import { wayOf } from './whale.ts';
import { whalesNear } from './whaleHere.ts';
import { BEAT_S, swimAt, type Swim } from './whaleWay.ts';

const FAR_M = 1300, FADE_M = 250, AGAIN_S = 2, MOTES = 420;
/** Its body along its bones, from the snout to the tail: where, half its width, and how high its back and its belly are. */
const BODY: readonly (readonly [z: number, half: number, back: number, belly: number])[] = [
  [43.5, 0.4, 5.2, 4], [42, 2.7, 6.8, 1.8], [38, 4.9, 8.6, 0.2], [32, 7.2, 10.8, -0.9], [25, 9.2, 13.8, -1.3], [17, 11, 17, -1.1], [8, 12.2, 19.2, -0.3], [-2, 11.8, 19.8, 1.2], [-11, 9.6, 18.2, 3],
  [-19, 6.6, 14.6, 3.8], [-26, 4.1, 10.8, 3.5], [-33, 2.4, 7.4, 2.4], [-40, 1.5, 4.9, 1.5], [-47, 0.9, 3.4, 1.4],
];
const ROUND = 26, LONG = 46;

const mid = (rows: typeof BODY, t: number) => {
  const u = t * (rows.length - 1), i = Math.min(rows.length - 2, Math.floor(u)), f = u - i, s = (k: 0 | 1 | 2 | 3) => {
    const a = rows[Math.max(0, i - 1)][k], b = rows[i][k], c = rows[i + 1][k], d = rows[Math.min(rows.length - 1, i + 2)][k];
    return 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f);
  };
  return [s(0), s(1), s(2), s(3)] as const;
};
/** Its body, its flippers and its tail, `limb` 0 on the body and up to 1 at a flipper's tip. */
function whaleShape() {
  const at: number[] = [], limb: number[] = [], index: number[] = [];
  const sheet = (rows: number, cols: number, put: (r: number, c: number) => readonly [number, number, number, number]) => {
    const from = limb.length;
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) { const [x, y, z, l] = put(r / rows, c / cols); at.push(x, y, z); limb.push(l); }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = from + r * (cols + 1) + c, b = a + cols + 1; index.push(a, b, a + 1, a + 1, b, b + 1); }
  };
  sheet(LONG, ROUND, (t, k) => {
    const [z, half, back, belly] = mid(BODY, t), a = k * Math.PI * 2, x = Math.sin(a), y = Math.cos(a), h = (back + belly) / 2, tall = (back - belly) / 2;
    return [Math.sign(x) * Math.abs(x) ** 0.86 * half, h + y * tall - (y < 0 ? 0 : 0.08 * tall * (1 - Math.abs(x))), z, 0];
  });
  for (const sg of [-1, 1]) {
    // A flipper as long as its own bones, and half of the tail.
    sheet(10, 10, (t, k) => {
      const a = k * Math.PI * 2, w = (2.9 - 1.6 * t) * Math.sqrt(Math.max(0, 1 - t ** 6)), thick = 0.75 * (1 - t * 0.8);
      return [sg * (8.6 + 19 * t), 6.6 - 5.4 * Math.sin(t * 1.35) + Math.cos(a) * thick * sg, 12.5 - 14 * t ** 1.5 + Math.sin(a) * w, 0.15 + 0.85 * t];
    });
    sheet(12, 10, (t, k) => {
      const a = k * Math.PI * 2, front = -43 - 13.5 * t ** 1.3, rear = -48.6 - 7.9 * (1 - (1 - t) ** 2.3), m = (front + rear) / 2, w = Math.max(0, (front - rear) / 2);
      return [sg * 14.5 * t, 2.5 + 1.1 * t * t + Math.cos(a) * 0.5 * (1 - t * 0.85) * sg, m + Math.sin(a) * w, 0];
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('limb', new THREE.Float32BufferAttribute(limb, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  // The seam under its belly: both edges of the sheet look the same way.
  const n = g.getAttribute('normal');
  for (let r = 0; r <= LONG; r++) { const a = r * (ROUND + 1), b = a + ROUND, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; for (const q of [a, b]) n.setXYZ(q, x / l, y / l, z / l); }
  return g;
}

function motes() {
  const plane = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(), r = makeSeededRandom('whale motes');
  g.index = plane.index;
  for (const a of ['position', 'uv']) g.setAttribute(a, plane.getAttribute(a));
  g.setAttribute('dice', new THREE.InstancedBufferAttribute(Float32Array.from({ length: MOTES * 4 }, () => r()), 4));
  g.instanceCount = MOTES;
  return g;
}
type V3 = ReturnType<typeof vec3>;
type V1 = ReturnType<typeof float>;

/** One ghost's own numbers, and the two materials that read them. */
function ghost() {
  const u = { t: uniform(0), show: uniform(0), bend: uniform(0), fits: uniform(0) };
  /** How a place on it at rest is moved: a beat from its chest to its tail, its flippers with it, and its body along its way. */
  const swum = (p: V3, limb: V1) => {
    const calm = u.fits.oneMinus(), aft = smoothstep(16, -52, p.z), beat = u.t.mul(1.15).add(p.z.mul(0.055));
    const heave = sin(beat).mul(aft.mul(aft).mul(7.5).add(0.5)).add(sin(u.t.mul(1.15).add(0.5)).mul(limb.mul(limb)).mul(6)).mul(calm);
    return vec3(p.x.add(p.z.mul(p.z).mul(u.bend).mul(0.5)), p.y.add(heave), p.z.sub(p.x.mul(p.z).mul(u.bend)));
  };
  const make = (name: string) => Object.assign(new MeshBasicNodeMaterial({ name, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }), { fog: false });
  const body = make('ghost whale'), rest = varying(positionGeometry) as unknown as V3, limb = attribute<'float'>('limb', 'float') as unknown as V1;
  body.positionNode = swum(positionGeometry as unknown as V3, limb) as unknown as Node<'vec3'>;
  const facing = normalWorld.dot(normalize(cameraPosition.sub(positionWorld))).abs(), rim = facing.oneMinus().pow(2.4);
  // Grooves down its throat, spots along its sides like stars under water, and its heart's beat going out through it.
  const under = smoothstep(7.5, 2.5, rest.y).mul(smoothstep(-6, 4, rest.z)).mul(smoothstep(42, 37, rest.z));
  const grooves = smoothstep(0.55, 0.95, sin(rest.x.mul(4.4))).mul(under).mul(0.32);
  // Its mouth, a long bow back from the snout and down before the eye; the eye itself, awake.
  const lip = float(5.2).sub(smoothstep(43, 18, rest.z).mul(3)).add(smoothstep(26, 14, rest.z).mul(1.4)), mouth = smoothstep(0.34, 0.05, rest.y.sub(lip).abs()).mul(smoothstep(15, 18, rest.z)).mul(rest.x.abs().smoothstep(0.4, 1.4));
  const looks = smoothstep(0.85, 0.35, vec3(rest.x.abs().sub(10.2).mul(0.4), rest.y.sub(6.4), rest.z.sub(18.5)).length());
  const cell = rest.mul(vec3(0.62, 0.7, 0.5)), pips = smoothstep(0.52, 0.72, mx_noise_float(cell.mul(2.3).add(7.1))).mul(smoothstep(3.5, 10, rest.y));
  const swirl = mx_noise_float(vec3(rest.x.mul(0.16), rest.y.mul(0.2), rest.z.mul(0.1).add(u.t.mul(0.22)))).mul(0.5).add(0.5);
  const off = rest.sub(vec3(0, 9.2, 0)).length(), pulse = smoothstep(9, 0, fract(u.t.div(BEAT_S)).mul(62).sub(off).abs()).mul(smoothstep(58, 20, off));
  const glow = rim.mul(0.9).add(mouth.mul(0.6)).add(looks.mul(1.6)).add(grooves).add(pips.mul(0.85)).add(swirl.mul(swirl).mul(0.13)).add(pulse.mul(rim.mul(0.8).add(0.13))).add(u.fits.mul(rim.mul(0.35).add(0.05)));
  const hue = mix(vec3(0.12, 0.5, 1), vec3(0.22, 1, 0.86), swirl.add(pulse.mul(0.6)).clamp(0, 1)), tail = mix(hue, vec3(0.5, 0.34, 1), smoothstep(-4, -44, rest.z).mul(0.75));
  body.colorNode = vec4(tail.mul(glow).mul(smoothstep(-34, -52, rest.z).mul(-0.45).add(1)).mul(u.show), 1);

  const trail = make('ghost whale motes'), d = attribute<'vec4'>('dice', 'vec4'), age = fract(d.x.add(u.t.mul(d.w.mul(0.05).add(0.07)))), z = mix(float(26), float(-96), age.pow(0.85)).add(d.y.mul(10));
  const wide = mix(float(9), float(17), age), a = d.y.mul(37.7).add(u.t.mul(0.3).mul(d.z.sub(0.5)));
  const p = vec3(cos(a).mul(wide).mul(d.z.sqrt()), float(9).add(sin(a).mul(wide).mul(0.8).mul(d.z.sqrt())).sub(age.mul(age).mul(9)), z);
  const centre = modelWorldMatrix.mul(vec4(vec3(p.x.add(z.mul(z).mul(u.bend).mul(0.5)), p.y, p.z), 1)).xyz, eye = cameraViewMatrix.mul(vec4(centre, 1));
  // Never under a pixel or so: from afar it is a haze of points behind it.
  const size = d.w.mul(0.24).add(0.14).max(eye.z.negate().mul(0.0016));
  trail.vertexNode = cameraProjectionMatrix.mul(vec4(eye.xy.add(positionGeometry.xy.mul(size)), eye.zw));
  const twinkle = varying(sin(u.t.mul(d.w.mul(4).add(2)).add(d.x.mul(90))).mul(0.4).add(0.6).mul(smoothstep(0, 0.12, age)).mul(smoothstep(1, 0.45, age))), round = uv().sub(0.5).length().mul(2);
  trail.colorNode = vec4(mix(vec3(0.3, 0.95, 1), vec3(0.62, 0.5, 1), varying(d.z)).mul(smoothstep(1, 0, round).pow(2)).mul(twinkle).mul(u.show).mul(1.5), 1);
  return { u, body, trail };
}

let shapes: { body: THREE.BufferGeometry; motes: THREE.BufferGeometry } | null = null;
const _swim: Swim = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, bend: 0, fits: 0 };

function GhostWhale({ at, still }: { at: Statue; still?: number }) {
  const root = useRef<THREE.Group>(null), { body, motes: dust } = (shapes ??= { body: whaleShape(), motes: motes() }), g = useMemo(ghost, []);
  useFrame(({ camera }) => {
    const o = root.current;
    if (!o) return;
    const t = still ?? worldNow() / 1000, s = swimAt(wayOf(at), t, _swim), far = Math.hypot(camera.position.x - s.x, camera.position.z - s.z);
    g.u.t.value = t % 3600;
    g.u.show.value = Math.min(1, skyFrameRef.current.stars * 1.3) * Math.min(1, Math.max(0, (FAR_M - far) / FADE_M));
    g.u.bend.value = Math.max(-0.012, Math.min(0.012, s.bend)); g.u.fits.value = s.fits;
    o.visible = g.u.show.value > 0.01;
    o.position.set(s.x, s.y, s.z);
    o.rotation.set(-s.pitch * (1 - s.fits), s.yaw, -s.bend * 26, 'YXZ');
  });
  return (
    <group ref={root} visible={false}>
      <mesh name="ghost-whale" geometry={body} material={g.body} frustumCulled={false} renderOrder={5} />
      <mesh name="ghost-whale-motes" geometry={dust} material={g.trail} frustumCulled={false} renderOrder={6} />
    </group>
  );
}

/** Every one within sight. */
export function GhostWhales() {
  const [here, setHere] = useState<readonly Statue[]>([]), next = useRef(0);
  useFrame(({ camera, clock }) => {
    if (clock.elapsedTime < next.current) return;
    next.current = clock.elapsedTime + AGAIN_S;
    const now = skyFrameRef.current.stars > 0.01 ? whalesNear(camera.position.x, camera.position.z, FAR_M) : [];
    if (now.length !== here.length || now.some((s, i) => s.key !== here[i].key || s.y !== here[i].y)) setHere(now);
  });
  return <>{here.map((s) => <GhostWhale key={`${s.key} ${s.x}`} at={s} />)}</>;
}
/** @internal One alone, for a drawing: `still` is where in its lap it is held, seconds. */
export { GhostWhale };
