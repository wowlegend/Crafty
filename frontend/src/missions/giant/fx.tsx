// fx.tsx — what the giant's fight throws about, drawn from the run each frame: the marks that warn of a blow, the wave its
// stamp sends over the sand, the rocks it spits, the beam, the barnacles' shots and spouts, and the dust, water and
// splinters of it all. One soft cloud of quads carries every puff, so a hundred cost one draw.
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { worldNow } from '../../game/worldClock.js';
import { useGameStore } from '../../store/useGameStore';
import { PooledLight } from '../../render/lightPool.jsx';
import { surface } from '../../render/surface.ts';
import { rockShape } from '../pieces.tsx';
import { BEAT, REACH, beamAt, waveAt } from './moves.ts';
import { BARNACLES, footOf } from './plan.ts';
import type { GiantRun, Puff } from './run.ts';

interface RunProps { run: GiantRun }
type Lit = { intensity: number; color?: unknown } | null;

/** A soft cloud, lumpy at its edge, as a texture. */
function cloud(): THREE.CanvasTexture {
  const n = 128, c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4, r = 30 * Math.sqrt(i / 26), x = n / 2 + Math.cos(a) * r, y = n / 2 + Math.sin(a) * r, s = 24 - 10 * (i / 26);
    const k = g.createRadialGradient(x, y, 0, x, y, s);
    const v = 235 + ((i * 37) % 20);
    k.addColorStop(0, `rgba(${v},${v},${v},0.34)`); k.addColorStop(1, `rgba(${v},${v},${v},0)`);
    g.fillStyle = k; g.fillRect(0, 0, n, n);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const QUADS = 260;
interface Style { n: number; life: number; color: string; out: number; up: number; fall: number; size: readonly [number, number]; alpha: number; small?: boolean }
const STYLE: Record<Puff['kind'], Style> = {
  dust: { n: 7, life: 1.5, color: '#E9D3A4', out: 0.75, up: 2.2, fall: 0.6, size: [0.5, 1.3], alpha: 0.55 },
  slam: { n: 22, life: 1.9, color: '#EBD5A6', out: 1.5, up: 4.6, fall: 2.4, size: [0.3, 0.8], alpha: 0.75 },
  wave: { n: 6, life: 1.4, color: '#EFDCB2', out: 1.6, up: 2.4, fall: 1.2, size: [0.5, 1.2], alpha: 0.7 },
  rock: { n: 14, life: 1.4, color: '#E4CC9C', out: 1.5, up: 5.2, fall: 4, size: [0.25, 0.75], alpha: 0.75 },
  splash: { n: 12, life: 0.8, color: '#D8F6F4', out: 1.8, up: 4.4, fall: 9, size: [0.25, 0.5], alpha: 0.85 },
  shards: { n: 14, life: 0.7, color: '#FF7BE0', out: 3.4, up: 4.2, fall: 12, size: [0.12, 0.06], alpha: 1, small: true },
  chips: { n: 13, life: 0.8, color: '#C9BCA6', out: 3.2, up: 4.6, fall: 13, size: [0.14, 0.09], alpha: 1, small: true },
  burst: { n: 12, life: 0.7, color: '#FFB2F0', out: 2.2, up: 3, fall: 0, size: [0.4, 1.1], alpha: 0.8 },
};
const COLORS = Object.fromEntries(Object.entries(STYLE).map(([k, s]) => [k, new THREE.Color(s.color)])) as Record<Puff['kind'], THREE.Color>;

/** Every puff, as quads that face the eye: where each is comes of its number and its age alone. */
function Puffs({ run }: RunProps) {
  const mesh = useRef<THREE.Mesh>(null);
  const { geometry, map, tmp } = useMemo(() => {
    const g = new THREE.BufferGeometry(), idx: number[] = [], uv: number[] = [];
    for (let i = 0; i < QUADS; i++) { const o = i * 4; idx.push(o, o + 1, o + 2, o, o + 2, o + 3); uv.push(0, 0, 1, 0, 1, 1, 0, 1); }
    g.setIndex(idx);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(QUADS * 12), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(QUADS * 16), 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return { geometry: g, map: cloud(), tmp: { r: new THREE.Vector3(), u: new THREE.Vector3(), c: new THREE.Color() } };
  }, []);
  useFrame(({ camera }) => {
    if (!mesh.current) return;
    const t = worldNow(), pos = geometry.getAttribute('position') as THREE.BufferAttribute, col = geometry.getAttribute('color') as THREE.BufferAttribute;
    const day = useGameStore.getState().isDay ? 1 : 0.42, { r, u } = tmp;
    r.setFromMatrixColumn(camera.matrixWorld, 0); u.setFromMatrixColumn(camera.matrixWorld, 1);
    let q = 0;
    const list = run.puffs;
    for (let i = list.length - 1; i >= 0 && q < QUADS; i--) {
      const p = list[i]!, s = STYLE[p.kind], age = (t - p.at) / 1000;
      if (age > s.life) { list.splice(i, 1); continue; }
      const k = age / s.life, ease = 1 - (1 - k) ** 2, c = COLORS[p.kind];
      for (let j = 0; j < s.n && q < QUADS; j++, q++) {
        const h = (n: number) => { const x = Math.sin(j * 12.9 + n * 78.2 + p.at * 0.013) * 43758.5; return x - Math.floor(x); };
        const a = h(1) * 6.283, far = (0.35 + 0.65 * h(2)), out = s.small ? s.out * far * age : p.r * s.out * 0.5 * far * ease;
        const x = p.x + Math.cos(a) * out, z = p.z + Math.sin(a) * out;
        const y = Math.max(p.y, p.y + (s.small ? s.up * (0.4 + 0.6 * h(3)) * age : p.r * 0.16 * s.up * (0.3 + 0.7 * h(3)) * ease) - 0.5 * s.fall * age * age * (s.small ? 1 : 0.35));
        const size = (s.size[0] + (s.size[1] - s.size[0]) * ease) * (s.small ? p.r : p.r * 0.55) * (0.7 + 0.6 * h(4)), spin = h(5) * 6.283 + age * (h(6) - 0.5) * 2;
        const cs = Math.cos(spin) * size, sn = Math.sin(spin) * size, alpha = s.alpha * Math.min(1, k * 12) * (1 - k) ** (s.small ? 0.5 : 1.3), glow = p.kind === 'shards' || p.kind === 'burst' ? 1.6 : day * (0.86 + 0.14 * h(7));
        for (let v = 0; v < 4; v++) {
          const ax = (v === 0 || v === 3 ? -1 : 1), ay = v < 2 ? -1 : 1, bx = ax * cs - ay * sn, by = ax * sn + ay * cs, o = q * 4 + v;
          pos.setXYZ(o, x + r.x * bx + u.x * by, y + r.y * bx + u.y * by, z + r.z * bx + u.z * by);
          col.setXYZW(o, c.r * glow, c.g * glow, c.b * glow, alpha);
        }
      }
    }
    geometry.setDrawRange(0, q * 6);
    mesh.current.visible = q > 0;
    if (q) { pos.needsUpdate = true; col.needsUpdate = true; }
  });
  return (
    <mesh ref={mesh} geometry={geometry} frustumCulled={false} renderOrder={12}>
      <meshBasicMaterial map={map} vertexColors transparent depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

const MARKS = 14;
/** Where a blow is coming down: a ring on the sand that fills as the moment nears, and flares at the end of it. */
function Marks({ run }: RunProps) {
  const rings = useRef<THREE.InstancedMesh>(null), fills = useRef<THREE.InstancedMesh>(null);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), p: new THREE.Vector3(), s: new THREE.Vector3(), c: new THREE.Color(), warn: new THREE.Color('#FF9A2E'), now: new THREE.Color('#FF3B2E') }), []);
  useFrame(() => {
    const a = rings.current, b = fills.current, site = run.site();
    if (!a || !b || !site) return;
    const s = run.into();
    let n = 0;
    for (const m of run.marks()) {
      const left = m.at - s, k = 1 - left / m.lead;
      if (left < 0 || k < 0 || n >= MARKS) continue;
      const grow = Math.min(1, k * 6);
      tmp.p.set(site.x + m.x, site.floor + 0.09, site.z + m.z);
      a.setMatrixAt(n, tmp.m.compose(tmp.p, tmp.q, tmp.s.set(m.r * grow, m.r * grow, 1)));
      b.setMatrixAt(n, tmp.m.compose(tmp.p, tmp.q, tmp.s.set(m.r * k * 0.97, m.r * k * 0.97, 1)));
      tmp.c.lerpColors(tmp.warn, tmp.now, k * k);
      a.setColorAt(n, tmp.c); b.setColorAt(n, tmp.c);
      n++;
    }
    for (const x of [a, b]) { x.count = n; x.visible = n > 0; x.instanceMatrix.needsUpdate = true; if (x.instanceColor) x.instanceColor.needsUpdate = true; }
  });
  return (
    <>
      <instancedMesh ref={rings} args={[undefined, undefined, MARKS]} frustumCulled={false} renderOrder={6}>
        <ringGeometry args={[0.92, 1, 64]} /><meshBasicMaterial transparent opacity={0.9} depthWrite={false} toneMapped={false} polygonOffset polygonOffsetFactor={-4} polygonOffsetUnits={-4} />
      </instancedMesh>
      <instancedMesh ref={fills} args={[undefined, undefined, MARKS]} frustumCulled={false} renderOrder={5}>
        <circleGeometry args={[1, 48]} /><meshBasicMaterial transparent opacity={0.3} depthWrite={false} toneMapped={false} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} />
      </instancedMesh>
    </>
  );
}

const ROCKS = 12;
const SANDSTONE = { color: '#C9A777', tile: 1.4 };
/** The boulders of a volley, from its jaws to their marks. */
function Rocks({ run }: RunProps) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), e: new THREE.Euler(), p: new THREE.Vector3(), s: new THREE.Vector3() }), []);
  useFrame(() => {
    const m = mesh.current, site = run.site(), f = run.fight();
    if (!m || !site) return;
    let n = 0;
    if (f?.act === 'volley') {
      const s = run.into(), from = run.bodyWorld({ x: 0, y: -1.5, z: 27 });
      f.spots.forEach((p, i) => {
        const k = (s - BEAT.volley.first - i * BEAT.volley.every) / BEAT.volley.fly;
        if (k <= 0 || k >= 1 || n >= ROCKS) return;
        tmp.p.set(from.x + (site.x + p.x - from.x) * k, from.y + (site.floor + 0.8 - from.y) * k + 15 * 4 * k * (1 - k), from.z + (site.z + p.z - from.z) * k);
        tmp.q.setFromEuler(tmp.e.set(s * 3 + i, s * 2.2 + i * 2, i));
        const r = 1.35 + 0.35 * ((i * 0.618) % 1);
        m.setMatrixAt(n++, tmp.m.compose(tmp.p, tmp.q, tmp.s.set(r, r, r)));
      });
    }
    m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[rockShape(3), surface('rock', SANDSTONE), ROCKS]} frustumCulled={false} castShadow dispose={null} />;
}

const ROUND = 96;
/** The stamp's wave: a crest of sand running out from under it, to be jumped. */
function Wave({ run }: RunProps) {
  const mesh = useRef<THREE.Mesh>(null);
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry(), idx: number[] = [], col: number[] = [];
    const crest = [[-1.6, 0], [-0.7, 0.55], [0, 1], [0.35, 0.75], [0.75, 0]] as const;
    for (let i = 0; i <= ROUND; i++) for (const [, h] of crest) col.push(0.93 + h * 0.4, 0.8 + h * 0.42, 0.55 + h * 0.5, h > 0 ? 0.95 : 0);
    for (let i = 0; i < ROUND; i++) for (let k = 0; k < 4; k++) { const a = i * 5 + k, b = a + 5; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    g.setIndex(idx);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((ROUND + 1) * 15), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    g.userData.crest = crest;
    return g;
  }, []);
  useFrame(() => {
    const m = mesh.current, f = run.fight(), site = run.site();
    if (!m || !site) return;
    const r = f ? waveAt(f, run.into()) : null;
    m.visible = r !== null;
    if (r === null) return;
    const pos = geometry.getAttribute('position') as THREE.BufferAttribute, k = (r - REACH.waveFrom) / (REACH.waveOut - REACH.waveFrom), crest = geometry.userData.crest as ReadonlyArray<readonly [number, number]>;
    const high = 1.15 * (1 - k * 0.45);
    let n = 0;
    for (let i = 0; i <= ROUND; i++) {
      const a = (i / ROUND) * Math.PI * 2, wob = 1 + 0.14 * Math.sin(a * 17 + r * 0.7) + 0.1 * Math.sin(a * 31 - r);
      for (const [d, h] of crest) { const at = r + d * 1.25; pos.setXYZ(n++, Math.sin(a) * at, h * high * wob, Math.cos(a) * at); }
    }
    pos.needsUpdate = true;
    m.position.set(site.x + run.pose.x, site.floor + 0.05, site.z + run.pose.z);
    (m.material as THREE.MeshBasicMaterial).opacity = Math.min(1, (1 - k) * 4) * (useGameStore.getState().isDay ? 1 : 0.6);
  });
  return <mesh ref={mesh} geometry={geometry} frustumCulled={false} renderOrder={7} visible={false}><meshLambertMaterial vertexColors transparent depthWrite={false} side={THREE.DoubleSide} color="#F4E2BC" emissive="#6E5A34" /></mesh>;
}

/** The crystal's beam: a line of light along the sand before it burns, then the beam itself down it. */
function Beam({ run }: RunProps) {
  const core = useRef<THREE.Mesh>(null), halo = useRef<THREE.Mesh>(null), line = useRef<THREE.Mesh>(null), hot = useRef<THREE.Mesh>(null), light = useRef<Lit>(null), glow = useRef<THREE.Group>(null);
  const tmp = useMemo(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), d: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0) }), []);
  useFrame(() => {
    const c = core.current, h = halo.current, l = line.current, g = glow.current, site = run.site(), f = run.fight();
    if (!c || !h || !l || !g || !hot.current || !site) return;
    const s = run.into(), on = f && beamAt(f, s), [p, q] = f?.act === 'beam' ? f.spots : [];
    c.visible = h.visible = g.visible = !!on;
    l.visible = !!p && !!q && s < BEAT.beam.warn + BEAT.beam.run;
    if (light.current) light.current.intensity = on ? 26 : 0;
    if (p && q && l.visible) {
      tmp.a.set(site.x + p.x, site.floor + 0.1, site.z + p.z); tmp.b.set(site.x + q.x, site.floor + 0.1, site.z + q.z); tmp.d.subVectors(tmp.b, tmp.a);
      const long = tmp.d.length(), k = Math.min(1, s / (BEAT.beam.warn * 0.7));
      l.position.copy(tmp.a).addScaledVector(tmp.d, k / 2); l.rotation.set(-Math.PI / 2, 0, Math.atan2(tmp.d.x, tmp.d.z) + Math.PI, 'YXZ');
      l.rotation.set(0, Math.atan2(tmp.d.x, tmp.d.z), 0);
      l.scale.set(REACH.beam * 2, 1, long * k);
      (l.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.25 * Math.sin(s * 14);
    }
    if (!on) return;
    const t = run.target(), top = run.bodyWorld({ x: t.x, y: t.y + 3, z: t.z }), w = 1 + 0.18 * Math.sin(s * 40);
    tmp.a.set(top.x, top.y, top.z); tmp.b.set(site.x + on.x, site.floor, site.z + on.z); tmp.d.subVectors(tmp.b, tmp.a);
    const long = tmp.d.length();
    for (const [m, r] of [[c, 0.32], [h, 1.05]] as const) { m.position.copy(tmp.a).addScaledVector(tmp.d, 0.5); m.quaternion.setFromUnitVectors(tmp.up, tmp.d.clone().divideScalar(long)); m.scale.set(r * w, long, r * w); }
    g.position.copy(tmp.b).setY(site.floor + 0.1);
    hot.current.scale.setScalar(REACH.beam * (1 + 0.12 * Math.sin(s * 33)));
  });
  return (
    <>
      <mesh ref={core} visible={false} frustumCulled={false} renderOrder={9}><cylinderGeometry args={[1, 1, 1, 14, 1, true]} /><meshBasicMaterial color="#FFF0FF" toneMapped={false} fog={false} /></mesh>
      <mesh ref={halo} visible={false} frustumCulled={false} renderOrder={10}><cylinderGeometry args={[1, 1, 1, 18, 1, true]} /><meshBasicMaterial color="#FF4FE0" transparent opacity={0.42} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} toneMapped={false} fog={false} /></mesh>
      <mesh ref={line} visible={false} frustumCulled={false} renderOrder={6}><boxGeometry args={[1, 0.02, 1]} /><meshBasicMaterial color="#FF62E4" transparent opacity={0.5} depthWrite={false} toneMapped={false} polygonOffset polygonOffsetFactor={-4} /></mesh>
      <group ref={glow} visible={false}>
        <mesh ref={hot} renderOrder={9}><sphereGeometry args={[1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshBasicMaterial color="#FF9CF0" transparent opacity={0.6} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} /></mesh>
        <PooledLight ref={light} position={[0, 2.5, 0]} intensity={0} distance={26} color="#FF6AE6" />
      </group>
    </>
  );
}

const BLOBS = 40;
/** The barnacles' shots, and the water that a broken one blows. */
function Water({ run }: RunProps) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const tmp = useMemo(() => ({ m: new THREE.Matrix4(), q: new THREE.Quaternion(), p: new THREE.Vector3(), s: new THREE.Vector3() }), []);
  useFrame(() => {
    const m = mesh.current, f = run.fight();
    if (!m) return;
    let n = 0;
    const t = worldNow();
    const put = (x: number, y: number, z: number, r: number, long = 1) => { if (n < BLOBS) m.setMatrixAt(n++, tmp.m.compose(tmp.p.set(x, y, z), tmp.q, tmp.s.set(r, r * long, r))); };
    for (const s of run.spits) {
      const k = Math.min(1, (t - s.at) / s.ms), arc = 4 * k * (1 - k) * 1.3, w = run.bodyWorld({ x: s.from.x + (s.to.x - s.from.x) * k, y: s.from.y + (s.to.y - s.from.y) * k + arc, z: s.from.z + (s.to.z - s.from.z) * k });
      put(w.x, w.y, w.z, 0.42 + 0.05 * Math.sin(t * 0.03));
    }
    if (f) for (const [i, b] of BARNACLES.entries()) {
      if (f.buds[i]) continue;
      const foot = footOf(b);
      for (let j = 0; j < 6; j++) {
        const k = ((t / 620 + j / 6 + i * 0.37) % 1), a = j * 2.4 + i, r = 0.12 + 0.7 * k * k, h = 0.6 + 4.6 * (1 - (1 - k) ** 2) - 1.4 * k * k;
        const w = run.bodyWorld({ x: foot.x + Math.cos(a) * r, y: foot.y + h, z: foot.z + Math.sin(a) * r });
        put(w.x, w.y, w.z, 0.4 - 0.18 * k, 1.5);
      }
    }
    m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, BLOBS]} frustumCulled={false} renderOrder={8}>
      <icosahedronGeometry args={[1, 3]} /><meshStandardMaterial color="#BFF3F0" roughness={0.08} metalness={0} transparent opacity={0.72} emissive="#3FA9AE" emissiveIntensity={0.25} />
    </instancedMesh>
  );
}

/** The light of the crystal that is next, on the crown and whoever stands there. */
function CrystalLight({ run }: RunProps) {
  const light = useRef<Lit>(null), group = useRef<THREE.Group>(null);
  useFrame(() => {
    const f = run.fight();
    if (!light.current || !group.current) return;
    light.current.intensity = f && f.crystal < 4 ? (f.crust > 0 ? 4 : 13) * (1 + 0.25 * Math.sin(worldNow() / 160)) : run.record().open ? 9 : 0;
    const t = run.record().open || (f?.crystal ?? 0) > 3 ? { x: 0, y: 15.4, z: 0 } : run.target(), w = run.bodyWorld({ x: t.x * 1.0, y: t.y + 2.6, z: t.z });
    group.current.position.set(w.x, w.y, w.z);
  });
  return <group ref={group}><PooledLight ref={light} intensity={0} distance={15} color="#FF7CE8" /></group>;
}

export function GiantFx({ run }: RunProps) {
  return <><Marks run={run} /><Wave run={run} /><Rocks run={run} /><Beam run={run} /><Water run={run} /><Puffs run={run} /><CrystalLight run={run} /></>;
}
