// FogBank.tsx: the fog that hides the treasure island: a slow wheel of cloud that stands on the sea, three rings of billows that drift past each
// other, lit from the sun's side, dark at the foot, with rags of mist about it. What sleeps on the island breathes in there: every nine seconds
// the bank swells a little, and a low gold light goes through it.
import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Fn, cameraPosition, dot, max, mix, normalize, positionLocal, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { MeshBasicNodeMaterial, type Node } from 'three/webgpu';
import { worldDelta, worldNow } from '../../../game/worldClock.js';
import { throughAirNode } from '../../../render/heightFogNode.ts';
import { skyFrameRef } from '../../../render/mood.ts';
import type { Float, Vec3 } from '../../../types/nodes.ts';
import { fogPicture } from './pictures.ts';

/** Each ring: how far in from the bank's edge (a share of its radius), how tall and how thick, how fast it drifts, how often its picture goes round. */
const RINGS = [
  { at: 1, tall: 27, hide: 0.84, drift: 0.0021, round: 4 },
  { at: 0.88, tall: 41, hide: 0.95, drift: -0.0015, round: 3 },
  { at: 0.66, tall: 58, hide: 0.98, drift: 0.001, round: 2 },
] as const;
/** Nearer than this to a ring it thins, so the eye goes through it and never sees an edge pass. */
const NEAR_M = 16;
const AROUND = 72, UP = 6, BREATH_S = 9;

/** A ring's wall, 1 m in radius and 1 tall, leaning in as it rises so that its top is a brow and not a rim. */
function wall(round: number) {
  const n = AROUND, up = UP, pos: number[] = [], at: number[] = [], idx: number[] = [];
  for (let j = 0; j <= up; j++) for (let i = 0; i <= n; i++) {
    const a = i / n * Math.PI * 2, v = j / up, r = 1 + 0.03 * Math.sin(v * Math.PI) - 0.24 * v * v + 0.018 * Math.sin(a * 7 + round) * v;
    pos.push(Math.sin(a) * r, v, Math.cos(a) * r); at.push(i / n * round, v);
  }
  for (let j = 0; j < up; j++) for (let i = 0; i < n; i++) { const q = j * (n + 1) + i; idx.push(q, q + 1, q + n + 2, q, q + n + 2, q + n + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(at, 2)); g.setIndex(idx);
  return g;
}
/** The rags of mist that lie on the water about it: how far out, a share of its radius, and how thick there. */
function skirt() {
  const n = AROUND, rows: readonly (readonly [number, number])[] = [[0.5, 0], [0.7, 0.75], [0.98, 0.9], [1.1, 0.5], [1.3, 0.3], [1.6, 0]], pos: number[] = [], at: number[] = [], idx: number[] = [];
  rows.forEach(([r, k], j) => { for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, q = r * (1 + 0.03 * Math.sin(a * 5 + j) + 0.02 * Math.sin(a * 11)); pos.push(Math.sin(a) * q, 0, Math.cos(a) * q); at.push(i / n, k); } });
  for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < n; i++) { const q = j * (n + 1) + i; idx.push(q, q + n + 1, q + 1, q + 1, q + n + 1, q + n + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(at, 2)); g.setIndex(idx);
  return g;
}

function stuffs() {
  const key = uniform(new THREE.Color()), sky = uniform(new THREE.Color()), sun = uniform(new THREE.Vector3(0, 1, 0)), ember = uniform(0), t = uniform(0), picture = fogPicture();
  const make = (name: string, look: (hide: Float, side: Float) => Node<'vec4'>) => {
    // `side`: 1 while the eye is outside it, -1 within.
    const hide = uniform(0), side = uniform(1), m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false });
    m.name = name; m.colorNode = look(hide as unknown as Float, side as unknown as Float);
    return { m, hide, side };
  };
  const rays = key as unknown as Vec3, dome = sky as unknown as Vec3, sunny = sun as unknown as Vec3;
  /** The cloud's own light, `lump` 0 in a crease and 1 on a billow, `v` 0 at its foot and 1 at its brow, `out` which way it faces, through the air to the eye. */
  const lit = (lump: Float, v: Float, out: Vec3) => {
    const faces = smoothstep(-0.7, 1, dot(out, sunny)), high = smoothstep(0, 0.75, v), light = rays.mul(faces.mul(lump.mul(1.05).add(0.1)).mul(high.mul(0.85).add(0.1))).add(dome.mul(high.mul(0.55).add(lump.mul(0.3)).add(0.1)));
    const heart = vec3(1.5, 0.72, 0.16).mul(ember as unknown as Float).mul(lump.oneMinus().mul(0.7).add(0.3)).mul(smoothstep(0.75, 0.05, v));
    return throughAirNode(light.mul(vec3(0.74, 0.8, 0.86)).mul(mix(0.42, 1.3, lump)).add(heart), positionWorld, cameraPosition) as unknown as Vec3;
  };
  const out = normalize(vec3(positionLocal.x, 0.35, positionLocal.z)) as unknown as Vec3;
  return {
    // Of each ring only the half that faces the eye is drawn: with the far half in the same mesh the two lay over each other in the order of their
    // triangles, in slabs with cut edges. The next ring in stands behind it.
    walls: RINGS.map((q) => make('fog bank', (hide, turned) => Fn(() => {
      const at = uv(), p = texture(picture, vec2(at.x.add((t as unknown as Float).mul(q.drift * q.round)), at.y)), lump = smoothstep(0.42, 0.95, p.r) as unknown as Float;
      // A wall turned edge-on to the eye would show its rim as a line: it thins as it turns away.
      const way = normalize(vec2(cameraPosition.x.sub(positionWorld.x), cameraPosition.z.sub(positionWorld.z))), side = normalize(positionLocal.xz), edge = smoothstep(0.06, 0.62, dot(way, side).mul(turned)).toVar();
      edge.lessThan(0.004).discard();
      return vec4(lit(lump, at.y as unknown as Float, out), p.a.mul(edge).mul(hide));
    })() as unknown as Node<'vec4'>)),
    mist: make('fog on the water', (hide) => {
      const at = uv(), slow = t as unknown as Float, a = texture(picture, vec2(at.x.mul(5).add(slow.mul(0.004)), at.y.mul(0.35).add(0.2))).r, b = texture(picture, vec2(at.x.mul(3).sub(slow.mul(0.003)), at.y.mul(0.3).add(0.3))).r;
      const rags = smoothstep(1.62, 1.86, a.add(b)) as unknown as Float;
      return vec4(lit(rags, max(at.y.mul(0.5), 0.2) as unknown as Float, vec3(0, 1, 0) as unknown as Vec3), at.y.mul(mix(rags, 1, smoothstep(0.55, 0.9, at.y))).mul(hide)) as unknown as Node<'vec4'>;
    }),
    set(now: number, breath: number) {
      const f = skyFrameRef.current;
      t.value = now; ember.value = breath * (0.15 + 0.85 * (1 - THREE.MathUtils.smoothstep(f.daylight, 0.08, 0.55)));
      key.value.copy(f.keyColor).multiplyScalar(f.keyIntensity / Math.PI); sun.value.fromArray(f.keyDir);
      sky.value.copy(f.hemiSky).multiplyScalar(f.hemiIntensity / Math.PI); sky.value.r += f.ambient.r * f.ambientIntensity / Math.PI; sky.value.g += f.ambient.g * f.ambientIntensity / Math.PI; sky.value.b += f.ambient.b * f.ambientIntensity / Math.PI;
    },
  };
}

const at = new THREE.Vector3();
/** A bank of fog `r` metres in radius about its middle, standing on the water (its foot at y 0). `thick` 1 to 0 as it lifts. */
export function FogBank({ r, thick }: { r: number; thick: number }) {
  const root = useRef<THREE.Group>(null), k = useRef(thick);
  const made = useMemo(() => ({ ...stuffs(), shapes: RINGS.map((q) => wall(q.round)), skirt: skirt() }), []);
  React.useEffect(() => () => { for (const g of [...made.shapes, made.skirt]) g.dispose(); for (const { m } of [...made.walls, made.mist]) m.dispose(); }, [made]);
  useFrame(({ camera }, delta) => {
    const g = root.current;
    if (!g) return;
    k.current += (thick - k.current) * (1 - Math.exp(-(worldDelta(delta) as number) * 0.7));
    g.visible = k.current > 0.004;
    if (!g.visible) return;
    const now = worldNow() / 1000, breath = Math.max(0, Math.sin(now * Math.PI * 2 / BREATH_S)) ** 2, wide = r * (1 + 0.012 * Math.sin(now * Math.PI * 2 / BREATH_S - 0.6));
    made.set(now, breath);
    g.getWorldPosition(at);
    const off = Math.hypot(camera.position.x - at.x, camera.position.z - at.z), up = Math.max(0, camera.position.y - at.y);
    RINGS.forEach((q, i) => {
      const tall = q.tall * (0.55 + 0.45 * k.current), gap = Math.abs(off - r * q.at), over = Math.min(1, Math.max(0, (up - tall * 0.7) / (tall * 0.5)));
      // Lifting, it thins from the outside in and rises off the water.
      made.walls[i]!.hide.value = q.hide * Math.min(1, k.current * (1.5 - i * 0.2)) * Math.max(over, Math.min(1, 0.25 + 0.75 * gap / NEAR_M));
      made.walls[i]!.side.value = off < wide * q.at * 0.9 ? -1 : 1;
      const m = g.children[i]!; m.scale.set(wide * q.at, tall, wide * q.at); m.position.y = -1.2 + (1 - k.current) * 14;
    });
    made.mist.hide.value = 0.8 * k.current;
    g.children[RINGS.length]!.scale.set(wide, 1, wide);
  });
  return (
    <group ref={root}>
      {made.walls.map((w, i) => <mesh key={i} geometry={made.shapes[i]} material={w.m} frustumCulled={false} renderOrder={12 - i} />)}
      <mesh geometry={made.skirt} material={made.mist.m} position={[0, 1.3, 0]} frustumCulled={false} renderOrder={9} />
    </group>
  );
}
