// BowView.tsx: a rainbow that stands on the land (bow.ts): one band of light bent from foot to foot, turned to the eye all along, so that it is a bow
// from the village and a road underfoot; what glitters in it; and the light where it meets the ground.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cos, cross, exp, float, fract, mix, mx_noise_float, normalize, positionGeometry, sin, smoothstep, uniform, uv, varying, vec3, vec4 } from 'three/tsl';
import { useFrame } from '@react-three/fiber';
import { realDelta, worldNow } from '../../game/worldClock.ts';
import { makeSeededRandom } from '../../game/seededRandom.ts';
import { skyFrameRef } from '../../render/mood.ts';
import { BOW_SEEN_M, type Bows } from './bow.ts';
import type { Bow } from './bowWay.ts';

type V3 = ReturnType<typeof vec3>;
type V1 = ReturnType<typeof float>;
/** Half the band's width, metres, and never less than this share of how far off it is. */
const HALF = 11, LEAST = 0.02;
/** How wide the light lies where it meets the ground, metres. */
const POOL = 8.5;
const LONG = 72, ACROSS = 8, GLINTS = 260;

let shapes: { band: THREE.BufferGeometry; pool: THREE.BufferGeometry; glints: THREE.BufferGeometry } | null = null;
function make() {
  // A strip: x along it 0 to 1, y across it -1 to 1; bent in the shader.
  const band = new THREE.PlaneGeometry(1, 2, LONG, ACROSS).translate(0.5, 0, 0), plane = new THREE.PlaneGeometry(1, 1), glints = new THREE.InstancedBufferGeometry(), r = makeSeededRandom('bow glints');
  glints.index = plane.index;
  for (const a of ['position', 'uv']) glints.setAttribute(a, plane.getAttribute(a));
  glints.setAttribute('dice', new THREE.InstancedBufferAttribute(Float32Array.from({ length: GLINTS * 4 }, () => r()), 4));
  glints.instanceCount = GLINTS;
  return { band, glints, pool: new THREE.CircleGeometry(POOL, 40).rotateX(-Math.PI / 2) };
}

/** The colours across it, `x` 0 at its inner edge and 1 at its outer: violet, blue, green, gold, red. */
const hues = (x: V1) => {
  const hump = (at: number, w: number) => exp(x.sub(at).div(w).mul(x.sub(at).div(w)).negate());
  return vec3(hump(0.8, 0.27).add(hump(0.06, 0.14).mul(0.5)), hump(0.5, 0.25), hump(0.2, 0.2)) as unknown as V3;
};

function stuff() {
  const u = { a: uniform(new THREE.Vector3()), b: uniform(new THREE.Vector3()), high: uniform(1), show: uniform(0), side: uniform(1), t: uniform(0), flat: uniform(new THREE.Vector3(1, 0, 0)), ridden: uniform(0), light: uniform(new THREE.Color()) };
  const at = (v: V1) => { const k = cos(v.mul(Math.PI)).oneMinus().mul(0.5); return mix(u.a, u.b, k).add(vec3(0, sin(v.mul(Math.PI)).mul(u.high), 0)) as unknown as V3; };
  /** The way across it at `v`, turned to the eye. */
  const over = (v: V1, p: V3) => normalize(cross(at(v.add(0.004) as unknown as V1).sub(at(v.sub(0.004) as unknown as V1)), cameraPosition.sub(p))).mul(u.side) as unknown as V3;
  const air = (name: string) => Object.assign(new MeshBasicNodeMaterial({ name, transparent: true, depthWrite: false, side: THREE.DoubleSide }), { fog: false });

  const band = air('rainbow'), v = positionGeometry.x as unknown as V1, mid = at(v), wide = float(HALF).max(cameraPosition.sub(mid).length().mul(LEAST));
  const turned = over(v, mid), out = normalize(mix(turned, u.flat.mul(u.side), u.ridden));
  // Whoever rides sees it from above, and beyond its crown it falls away under its own edge: what would show there is its other side.
  const above = varying(mix(float(1), smoothstep(-0.05, 0.3, turned.mul(u.side).dot(u.flat)), u.ridden));
  const place = mid.add(out.mul(positionGeometry.y).mul(wide)), far = varying(cameraPosition.sub(place).length()) as unknown as V1;
  band.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(place, 1)));
  const x = uv().y as unknown as V1, l = varying(v) as unknown as V1;
  // Light runs along it, and it is no solid thing: thicker and thinner like rain that falls through sun.
  const veil = mx_noise_float(vec3(l.mul(26).sub(u.t.mul(0.12)), x.mul(1.4), u.t.mul(0.07))).mul(0.5).add(0.5), run = sin(l.mul(31).sub(u.t.mul(1.1))).max(0).pow(6).mul(0.22);
  const edge = smoothstep(0, 0.14, x).mul(smoothstep(1, 0.86, x)), near = smoothstep(2, 9, far), colour = hues(x).mul(veil.mul(0.35).add(0.85).add(run));
  band.colorNode = vec4(colour.mul(u.light), edge.mul(veil.mul(0.3).add(0.42)).mul(near).mul(above).mul(u.show)) as unknown as Node<'vec4'>;

  const glints = air('rainbow glints'), d = attribute<'vec4'>('dice', 'vec4'), g = fract(d.x.add(u.t.mul(d.w.mul(0.006).add(0.004)))) as unknown as V1, gm = at(g);
  const q = gm.add(over(g, gm).mul(d.y.sub(0.5)).mul(HALF * 2.3)).add(vec3(0, sin(u.t.mul(d.z.add(0.5)).add(d.w.mul(40))).mul(1.2), 0)), eye = cameraViewMatrix.mul(vec4(q, 1));
  const size = d.z.mul(0.1).add(0.05).max(eye.z.negate().mul(0.0022));
  glints.vertexNode = cameraProjectionMatrix.mul(vec4(eye.xy.add(positionGeometry.xy.mul(size)), eye.zw));
  const twinkle = varying(sin(u.t.mul(d.w.mul(3).add(1.5)).add(d.x.mul(80))).max(0).pow(3).mul(smoothstep(1.5, 7, eye.z.negate()))), r = uv().sub(0.5).length().mul(2);
  glints.colorNode = vec4(mix(hues(varying(d.y) as unknown as V1), vec3(1), 0.65).mul(1.6), smoothstep(1, 0, r).pow(2).mul(twinkle).mul(u.show)) as unknown as Node<'vec4'>;
  const pool = air('rainbow foot'), away = uv().sub(0.5).length().mul(2) as unknown as V1, ring = fract(away.mul(1.5).sub(u.t.mul(0.12))) as unknown as V1;
  pool.colorNode = vec4(hues(ring).mul(u.light).mul(1.2), smoothstep(1, 0.35, away).mul(smoothstep(0, 0.12, ring)).mul(smoothstep(1, 0.88, ring)).mul(0.5).mul(u.show)) as unknown as Node<'vec4'>;
  return { u, band, glints, pool };
}

const _n = new THREE.Vector3();
function OneBow({ q, shows, rides }: { q: Bow; shows: () => number; rides: () => boolean }) {
  const root = useRef<THREE.Group>(null), m = useMemo(stuff, []), { band, glints, pool } = (shapes ??= make());
  useEffect(() => () => { m.band.dispose(); m.glints.dispose(); m.pool.dispose(); }, [m]);
  useFrame(({ camera }, dt) => {
    const o = root.current;
    if (!o) return;
    const c = camera.position, off = Math.hypot(c.x - (q.a.x + q.b.x) / 2, c.z - (q.a.z + q.b.z) / 2), k = shows() * Math.min(1, Math.max(0, (BOW_SEEN_M - off) / 300));
    o.visible = k > 0.004;
    if (!o.visible) return;
    // Which side of it the eye is on, so that red lies outermost; a rider sees it change nothing under them.
    _n.set(q.b.z - q.a.z, 0, q.a.x - q.b.x).normalize();
    m.u.flat.value.copy(_n).negate();
    m.u.ridden.value += ((rides() ? 1 : 0) - m.u.ridden.value) * Math.min(1, realDelta(dt) * 2);
    const side = (c.x - q.a.x) * _n.x + (c.z - q.a.z) * _n.z;
    if (!rides() || m.u.side.value === 0) m.u.side.value = side < 0 ? -1 : 1;
    m.u.a.value.set(q.a.x, q.a.y - 1.5, q.a.z); m.u.b.value.set(q.b.x, q.b.y - 1.5, q.b.z);
    m.u.high.value = q.high; m.u.show.value = k; m.u.t.value = (worldNow() / 1000) % 3600;
    const f = skyFrameRef.current;
    m.u.light.value.setScalar(0.35 + 0.75 * f.daylight);
  });
  return (
    <group ref={root} visible={false} name="rainbow">
      <mesh geometry={band} material={m.band} frustumCulled={false} renderOrder={3} />
      <mesh geometry={glints} material={m.glints} frustumCulled={false} renderOrder={6} />
      {[q.a, q.b].map((p, i) => <mesh key={i} geometry={pool} material={m.pool} position={[p.x, p.y + 0.25, p.z]} renderOrder={3} />)}
    </group>
  );
}

export function Rainbows({ bows }: { bows: Pick<Bows, 'near' | 'shows' | 'riding'> }) {
  const [near, setNear] = useState(bows.near);
  useFrame(() => { if (bows.near() !== near) setNear(bows.near()); });
  return <>{near.map((q) => <OneBow key={q.key} q={q} shows={bows.shows} rides={() => bows.riding() >= 0} />)}</>;
}
