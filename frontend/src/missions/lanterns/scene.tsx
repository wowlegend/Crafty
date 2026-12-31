// scene.tsx: the Lantern Road as it is drawn: today's islands over the village with their great lanterns, a string of small lights from each to the next,
// the lanterns that carry a player, the ground under them, and what a trial shows. All of it is read from the run (run.ts); nothing here decides anything.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { abs, dot, normalize, normalView, positionLocal, positionView, positionViewDirection, pow, sin, smoothstep, time, uniform, vec3 } from 'three/tsl';
import { useFrame, useThree } from '@react-three/fiber';
import { CylinderCollider, RigidBody, TrimeshCollider, useRapier } from '@react-three/rapier';
import { useGameStore } from '../../store/useGameStore.tsx';
import { worldDelta, worldNow } from '../../game/worldClock.ts';
import { aloftTrees, type CarriedTree } from '../../render/trees/carriedTrees.ts';
import { PaintedTexture } from '../../render/paintedTexture.ts';
import { PooledLight } from '../../render/lightPool.tsx';
import { surface, surfacesHere } from '../../render/surface.ts';
import { t } from '../../i18n/i18n.ts';
import { me } from '../../net/players.ts';
import { EYE_HEIGHT_M } from '../../combat/swingOrigin.ts';
import { spare } from '../../utils/turns.ts';
import { siteYaw, toWorld } from '../sites.ts';
import { Powers } from '../rift/scene.tsx';
import { DRESS, grassOf, groundOf, lanternShapes, rockOf, shardsOf, solidOf, treesOf } from './look.ts';
import type { RoadRun, Way } from './run.ts';
import type { Singer } from './trials.ts';
import { legsOf, ONCE, SONG, type Isle } from './rules.ts';
import { groundAt, LAMP_AT, singerAt } from './shape.ts';

interface RunProps { run: RoadRun }
const once = <T,>(make: () => T) => { let made: T | undefined; return () => (made ??= make()); };
const GLOW = '#FFB84A', SINGS = ['#FF7A5A', '#FFD25A', '#7FE08A', '#7FB8FF'] as const;

export const drawn = (w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) => { const map = new PaintedTexture(w, h); if (map.ctx) paint(map.ctx); map.take(); map.anisotropy = 4; return map; };
const soft = (inner: number) => drawn(128, 128, (c) => {
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 63);
  if (inner) { g.addColorStop(0, 'rgba(255,255,255,0.12)'); g.addColorStop(inner * 0.9, 'rgba(255,255,255,0.22)'); g.addColorStop(inner, 'rgba(255,255,255,1)'); }
  else { g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.35)'); }
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 128, 128);
});
const light = (map: THREE.Texture | null, more: THREE.MeshBasicMaterialParameters = {}) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, ...more });
export const kit = once(() => ({
  ...lanternShapes(), halo: soft(0), ring: soft(0.9),
  wood: new THREE.MeshStandardMaterial({ color: '#4A2F1E', roughness: 0.7 }), brass: new THREE.MeshStandardMaterial({ color: '#D9A441', roughness: 0.35, metalness: 0.7, emissive: '#6B4310' }),
}));
const pulse = (now: number, ms: number, k = 0) => 0.5 + 0.5 * Math.sin((now / ms) * Math.PI * 2 + k);

/** A paper lantern `size` metres tall; `burns` says how brightly, 0 to 1. */
export function Lantern({ size, burns, tint = GLOW, paper: hue = '#C8452F', handle = false }: { size: number; burns: () => number; tint?: string; paper?: string; handle?: boolean }) {
  const k = kit(), halo = useRef<THREE.Mesh>(null), { camera } = useThree();
  const [paper, shine] = useMemo(() => [new THREE.MeshStandardMaterial({ vertexColors: true, color: hue, roughness: 0.8, emissive: tint, emissiveIntensity: 0, side: THREE.DoubleSide }), light(k.halo, { color: tint })] as const, [k, tint, hue]);
  useEffect(() => () => { paper.dispose(); shine.dispose(); }, [paper, shine]);
  useFrame(() => {
    const on = burns(), flicker = 0.92 + 0.08 * pulse(worldNow(), 830, size);
    paper.emissiveIntensity = on * 1.5 * flicker;
    shine.opacity = on * 0.55 * flicker;
    if (halo.current) { halo.current.visible = on > 0.03; halo.current.quaternion.copy(halo.current.parent!.getWorldQuaternion(_q).invert()).multiply(camera.quaternion); }
  });
  return (
    <group scale={size}>
      <mesh geometry={k.paper} material={paper} castShadow />
      {k.cap.map((g, i) => <mesh key={i} geometry={g} material={k.wood} />)}
      <mesh ref={halo} material={shine} scale={3.4} renderOrder={5}><planeGeometry args={[1, 1]} /></mesh>
      {handle && <><mesh geometry={k.cord} material={k.wood} /><mesh geometry={k.hold} material={k.brass} /></>}
    </group>
  );
}
const _eye = new THREE.Vector3(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _c = new THREE.Color();

type Told = ReturnType<RoadRun['isles']>[number];
/** Its grass is there from this near, and stays to a little further off: the first island hangs over the village, where one walks to and fro. */
const SEEN_M = 900, GRASS_M = 70, GRASS_GONE_M = 95;

/** How five islands make room for five others: up into the sky they go, and down out of it the others come, metres and ms. */
const SKY_M = 230, GOES_MS = 2100, COMES_MS = 3000;
/** How high over its place an island is that has been coming, or going, for `ms`. */
const offOf = (way: 'comes' | 'goes', ms: number) => (way === 'goes' ? SKY_M * Math.min(1, ms / GOES_MS) ** 2.4 : SKY_M * (1 - Math.min(1, ms / COMES_MS)) ** 3);

/** One island. */
export function Island({ told, run, way }: { told: Told; run: RoadRun; way?: 'comes' | 'goes' | undefined }) {
  const { isle, mid } = told, look = DRESS[isle.land], [near, setNear] = useState(false), beats = useRef(0), root = useRef<THREE.Group>(null), burn = useRef(told.lit ? 1 : 0), lamp = useRef<{ intensity: number } | null>(null), since = useRef(worldNow()), was = useRef(way);
  if (was.current !== way) { was.current = way; since.current = worldNow(); }
  const [ground, rock, shards, shine] = useMemo(() => [groundOf(isle), rockOf(isle), look.shards ? shardsOf(isle) : null, look.shards ? new THREE.MeshStandardMaterial({ vertexColors: true, color: look.shards, emissive: look.shards, emissiveIntensity: 0.55, roughness: 0.25 }) : null] as const, [isle, look]);
  useEffect(() => () => { ground.dispose(); rock.dispose(); shards?.dispose(); shine?.dispose(); }, [ground, rock, shards, shine]);
  const grass = useMemo(() => (near ? grassOf(isle, useGameStore.getState().qualityTier === 'low' ? 0.45 : useGameStore.getState().qualityTier === 'med' ? 0.75 : 1) : null), [near, isle]);
  useEffect(() => () => { grass?.dispose(); }, [grass]);
  useFrame((_, delta) => {
    if (way && root.current) root.current.position.y = mid.h + offOf(way, worldNow() - since.current);
    if (++beats.current % 15 === 1 && root.current) {
      const p = me(), d = root.current.getWorldPosition(_v).distanceTo(p as unknown as THREE.Vector3);
      root.current.visible = d < SEEN_M;
      if (near ? d > GRASS_GONE_M : d < GRASS_M) setNear(!near);
    }
    const lit = way === 'goes' ? told.lit : run.isles().find((o) => o.key === told.key)?.lit ?? false;
    burn.current += ((lit ? 1 : 0.02) - burn.current) * Math.min(1, worldDelta(delta) * 1.6);
    if (lamp.current) lamp.current.intensity = burn.current * 60;
  });
  const top = (groundAt(isle, LAMP_AT.x, LAMP_AT.z) ?? 0);
  return (
    <group ref={root} position={[mid.x, mid.h, mid.z]}>
      <mesh geometry={ground} material={surface('worn', { color: '#FFFFFF', tile: 3.2, shaded: true, rough: 0.95 })} receiveShadow />
      <mesh geometry={rock} material={surface('rock', { color: look.rock, tile: 6, shaded: true, rough: 0.88 })} castShadow receiveShadow />
      {shards && shine && <mesh geometry={shards} material={shine} castShadow />}
      {grass && <primitive object={grass} />}
      <group position={[LAMP_AT.x, top, LAMP_AT.z]}>
        <mesh geometry={mast()} material={surface('wood', { color: '#6B4A32', rough: 0.8 })} castShadow receiveShadow />
        <group position={[0, 5.3, 0]}><Lantern size={3.4} burns={() => burn.current} /></group>
        {near && <PooledLight ref={lamp} position={[0, 4.4, 2]} intensity={0} distance={30} color="#FFC26A" />}
      </group>
    </group>
  );
}
/** The mast a great lantern hangs from: two posts and a beam. */
const mast = once(() => {
  const parts = [new THREE.CylinderGeometry(0.16, 0.24, 8.4, 8).translate(-2.1, 4, 0), new THREE.CylinderGeometry(0.16, 0.24, 8.4, 8).translate(2.1, 4, 0), new THREE.CylinderGeometry(0.16, 0.16, 5.6, 8).rotateZ(Math.PI / 2).translate(0, 7.7, 0), new THREE.CylinderGeometry(0.03, 0.03, 0.9, 5).translate(0, 7.2, 0)];
  const at: number[] = [], normal: number[] = [];
  for (const g of parts) { const n = g.toNonIndexed(); at.push(...n.getAttribute('position').array); normal.push(...n.getAttribute('normal').array); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return g;
});

const DOTS = 26;
/** The string of small lights from each great lantern to the next, and from the village's to the first. */
function Strings({ run, late }: RunProps & { late: boolean }) {
  const { camera } = useThree();
  const mesh = useRef<THREE.InstancedMesh>(null), stuff = useMemo(() => new THREE.MeshBasicMaterial({ toneMapped: false, fog: false }), []), beats = useRef(0), born = useRef(worldNow() + (late ? COMES_MS - 400 : -1e4));
  useEffect(() => () => stuff.dispose(), [stuff]);
  const links = useMemo(() => {
    const all = run.isles(), post = run.post(), s = run.site()!, out: { a: THREE.Vector3; b: THREE.Vector3; to: string }[] = [], y = new THREE.Vector3(0, 5.3, LAMP_AT.z);
    const at = (o: Told) => new THREE.Vector3(o.mid.x, o.mid.h, o.mid.z).add(y);
    for (const o of all) for (const from of all.filter((q) => q.at === o.at - 1)) out.push({ a: at(from), b: at(o), to: o.key });
    if (post && all[0]) { const c = Math.cos(siteYaw(s)), n = Math.sin(siteYaw(s)), dx = post.x - s.x, dz = post.z - s.z; out.push({ a: new THREE.Vector3(dx * c - dz * n, post.y + 3.4 - s.floor, dx * n + dz * c), b: at(all[0]), to: all[0].key }); }
    return out;
  }, [run]);
  useFrame(() => {
    const m = mesh.current;
    if (!m || beats.current++ % 6) return;
    const all = new Map(run.isles().map((o) => [o.key, o])), now = worldNow();
    m.worldToLocal(camera.getWorldPosition(_eye));
    const there = Math.max(0, Math.min(1, (now - born.current) / 700));
    links.forEach(({ a, b, to }, l) => {
      const lit = all.get(to)?.lit, long = a.distanceTo(b);
      for (let i = 0; i < DOTS; i++) {
        const k = (i + 0.5) / DOTS, sag = Math.sin(Math.PI * k) * long * 0.07;
        _v.lerpVectors(a, b, k); _v.y -= sag - Math.sin(now / 1400 + i * 0.6 + l) * 0.12;
        const by = _v.distanceTo(_eye) > 2.4 ? there : 0; // one that hung before the eyes was a brown disc as large as a head
        m.setMatrixAt(l * DOTS + i, _m.makeScale(0.17 * by, 0.22 * by, 0.17 * by).setPosition(_v));
        m.setColorAt(l * DOTS + i, lit ? _c.setRGB(2.4, 1.5, 0.5).multiplyScalar(0.8 + 0.3 * pulse(now, 900, i * 1.7)) : _c.setRGB(0.42, 0.24, 0.16));
      }
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[undefined, stuff, links.length * DOTS]} frustumCulled={false}><sphereGeometry args={[1, 8, 6]} /></instancedMesh>;
}

/** The ground under whoever is on the road: solid only where the run is. */
function Solid({ run }: RunProps) {
  const [here, setHere] = useState<Told | null>(null);
  useFrame(() => { const now = run.isles().find((o) => o.here) ?? null; if (now?.key !== here?.key) setHere(now); });
  const args = useMemo(() => here && solidOf(here.isle), [here?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!here || !args) return null;
  const top = groundAt(here.isle, LAMP_AT.x, LAMP_AT.z) ?? 0;
  return (
    <RigidBody key={here.key} type="fixed" colliders={false} position={[here.mid.x, here.mid.h, here.mid.z]}>
      <TrimeshCollider args={args} />
      {[-2.1, 2.1].map((x) => <CylinderCollider key={x} args={[4, 0.24]} position={[LAMP_AT.x + x, top + 4, LAMP_AT.z]} />)}
      {here.isle.trial === 'song' && Array.from({ length: SONG.stones }, (_, i) => { const p = singerAt(i, SONG.stones); return <CylinderCollider key={i} args={[1.2, 0.55]} position={[p.x, (groundAt(here.isle, p.x, p.z) ?? 0) + 1.2, p.z]} />; })}
    </RigidBody>
  );
}

const SIGN_W = 2.3, SIGN_H = 1.5;
/** What a lantern's sign says: what waits there, and what it gives. */
const signOf = (isle: Isle | null, paid = false, on = false, known = false) => drawn(690, 450, (c) => {
  c.fillStyle = '#2A1B14'; c.fillRect(0, 0, 690, 450);
  c.strokeStyle = '#E8B04A'; c.lineWidth = 9; c.strokeRect(14, 14, 662, 422);
  c.textAlign = 'center';
  const line = (text: string, y: number, px: number, color: string) => { let s = px; do { c.font = `600 ${s}px Grenze, "XiaoWei Core", "XiaoWei Rest", "Songti SC", serif`; s -= 4; } while (c.measureText(text).width > 610 && s > 24); c.fillStyle = color; c.fillText(text, 345, y); };
  if (on) { line(t('lanterns.on'), 180, 112, '#FFF3DC'); c.fillStyle = 'rgba(232,176,74,0.5)'; c.fillRect(150, 226, 390, 4); line(t('lanterns.on.does'), 342, 74, '#FFC765'); return; }
  if (!isle) { line(t('lanterns.wayhome'), 260, 130, '#FFF3DC'); return; }
  line(t(`lanterns.trial.${isle.trial}`), 180, 96, '#FFF3DC');
  c.fillStyle = 'rgba(232,176,74,0.5)'; c.fillRect(150, 226, 390, 4);
  line(t(paid && (ONCE as readonly string[]).includes(isle.prize) ? 'lanterns.prize.again' : isle.prize === 'home' && known ? 'lanterns.prize.lord' : `lanterns.prize.${isle.prize}`), 342, 84, '#FFC765');
});
/** A lantern that waits for a hand, with its sign under it. */
function WayLantern({ way, i, small = false }: { way: Way; i: number; small?: boolean }) {
  const root = useRef<THREE.Group>(null), sign = useRef<THREE.Group>(null), ring = useRef<THREE.Mesh>(null), born = useRef(worldNow()), { camera } = useThree();
  const [map, face, edge] = useMemo(() => { const m = signOf(way.isle, way.paid, way.on, way.known); return [m, new THREE.MeshBasicMaterial({ map: m, toneMapped: false, fog: false, side: THREE.DoubleSide }), light(kit().ring, { color: GLOW })] as const; }, [way]);
  useEffect(() => () => { map.dispose(); face.dispose(); edge.dispose(); }, [map, face, edge]);
  useFrame(() => {
    if (!root.current) return;
    const now = worldNow(), k = Math.min(1, (now - born.current) / 1100), e = 1 - (1 - k) ** 3;
    root.current.position.set(way.x, way.y + (1 - e) * 14 + Math.sin(now / 900 + i * 2) * 0.09, way.z);
    root.current.rotation.y = Math.atan2(camera.position.x - way.x, camera.position.z - way.z);
    // Its words can be read from the middle of the island: the board is the larger the farther off they stand.
    if (sign.current) { const off = Math.hypot(camera.position.x - way.x, camera.position.z - way.z); sign.current.scale.setScalar(Math.min(1.75, Math.max(1, off / 8))); sign.current.visible = off > 2.8; }
    if (ring.current) { ring.current.position.set(way.x, way.y + 0.12, way.z); ring.current.scale.setScalar(2.6 + 0.25 * pulse(now, 900, i)); }
    edge.opacity = e * 0.9;
  });
  const s = small ? 0.62 : 1;
  return (
    <>
      <group ref={root}>
        <group scale={s}>
          <group position={[0, 4.1, 0]}><Lantern size={1.75} burns={() => (small ? 0.45 : 1)} handle /></group>
          <group ref={sign} position={[0, 0.45, 0]}>
            <mesh material={face} position={[0, 0.8, 0]}><planeGeometry args={[SIGN_W, SIGN_H]} /></mesh>
            <mesh material={kit().wood} position={[0, 0.8, -0.045]}><boxGeometry args={[SIGN_W + 0.12, SIGN_H + 0.12, 0.07]} /></mesh>
          </group>
        </group>
      </group>
      {!small && <mesh ref={ring} material={edge} rotation={[-Math.PI / 2, 0, 0]} renderOrder={4}><planeGeometry args={[1, 1]} /></mesh>}
    </>
  );
}
function Ways({ run }: RunProps) {
  const [ways, setWays] = useState<readonly Way[]>([]), [home, setHome] = useState<Way | null>(null);
  useFrame(() => { const now = run.ways(); if (now !== ways) setWays(now); const b = run.back(); if ((b && `${b.x}`) !== (home && `${home.x}`)) setHome(b); });
  return <>{ways.map((w, i) => <WayLantern key={`${w.side}${w.x}`} way={w} i={i} />)}{home && <WayLantern way={home} i={5} small />}</>;
}
/** The one at the edge of the village. */
function Post({ run }: RunProps) {
  const [at, setAt] = useState(() => run.post()), beats = useRef(0), hold = useRef<THREE.Group>(null);
  useFrame(() => {
    if (++beats.current % 90 === 1) { const p = run.post(); if (p && (!at || Math.abs(p.y - at.y) > 0.05)) setAt(p); }
    if (hold.current) { hold.current.visible = !run.ride() || run.ride()!.lands === 'home'; hold.current.position.y = 3.5 + Math.sin(worldNow() / 1000) * 0.1; }
  });
  if (!at) return null;
  return (
    <group position={[at.x, at.y, at.z]}>
      <group ref={hold}><Lantern size={1.75} burns={() => 1} handle /></group>
      <mesh material={kit().wood} position={[1.15, 2.4, 0]} castShadow><cylinderGeometry args={[0.07, 0.1, 5, 7]} /></mesh>
      <mesh material={kit().wood} position={[0.55, 4.8, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.05, 0.06, 1.5, 6]} /></mesh>
      <PooledLight position={[0, 2.6, 0.6]} intensity={7} distance={12} color="#FFC26A" />
    </group>
  );
}
/** The lantern over the head of whoever it carries. */
function Carrier({ run }: RunProps) {
  const root = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = root.current, on = run.ride();
    if (!g) return;
    g.visible = !!on;
    if (!on) return;
    const p = me();
    g.position.set(p.x, p.y - EYE_HEIGHT_M + 3.05, p.z);
    g.rotation.z = Math.sin(worldNow() / 420) * 0.08; g.rotation.x = Math.sin(worldNow() / 560) * 0.07;
  }, -0.5);
  return <group ref={root} visible={false}><Lantern size={1.75} burns={() => 1} handle /></group>;
}

/** The light that walks stands this high, metres: over the trees, so that whoever lost it finds it from anywhere on the island. */
const SHAFT_M = 24;
/** That light: brightest where it stands, thinner the higher, soft at its sides, with slow threads in it that rise. */
function pillar() {
  const strong = uniform(0), up = positionLocal.y, m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });
  const side = pow(abs(dot(normalize(normalView), positionViewDirection)), 2), turn = positionLocal.x.mul(9).add(positionLocal.z.mul(6)), threads = sin(turn.add(up.mul(5)).sub(time.mul(0.9))).mul(sin(turn.mul(1.7).sub(up.mul(9)).add(time.mul(0.6)))).mul(0.22).add(0.78);
  m.colorNode = vec3(1, 0.6, 0.18).mul(side).mul(threads).mul(pow(up.oneMinus(), 1.6)).mul(smoothstep(0.6, 4, positionView.z.negate())).mul(strong);
  return Object.assign(m, { strong });
}
/** The light that walks, on the ground: its ring, and how full it is. */
function Rings({ run }: RunProps) {
  const edge = useRef<THREE.Mesh>(null), fill = useRef<THREE.Mesh>(null), shaft = useRef<THREE.Mesh>(null), lamp = useRef<THREE.Group>(null);
  const [rim, inner, up] = useMemo(() => [light(kit().ring, { color: '#FFD27A' }), light(kit().halo, { color: '#FFC04A' }), pillar()] as const, []);
  const column = useMemo(() => new THREE.CylinderGeometry(1, 1, 1, 40, 1, true).translate(0, 0.5, 0), []);
  useEffect(() => () => { rim.dispose(); inner.dispose(); up.dispose(); column.dispose(); }, [rim, inner, up, column]);
  useFrame(() => {
    const r = run.rings()[0], now = worldNow();
    for (const m of [edge, fill, shaft, lamp]) if (m.current) m.current.visible = !!r;
    if (!r || !edge.current || !fill.current || !shaft.current || !lamp.current) return;
    edge.current.position.set(r.x, r.y + 0.06, r.z); edge.current.scale.setScalar(r.r * 2.12);
    fill.current.position.set(r.x, r.y + 0.08, r.z); fill.current.scale.setScalar(r.r * 2.4 * Math.max(0.12, r.full));
    shaft.current.position.set(r.x, r.y, r.z); shaft.current.scale.set(r.r, SHAFT_M, r.r);
    lamp.current.position.set(r.x, r.y + 2, r.z);
    const t = r.trembles ?? 0, shakes = t ? pulse(now, 150) : 1; // before it leaps
    rim.opacity = (r.on ? 1 : 0.55 + 0.4 * pulse(now, 700)) * (0.35 + 0.65 * shakes); up.strong.value = (r.on ? 0.9 : 0.6) * shakes + 0.6 * t;
  });
  return (
    <>
      <mesh ref={edge} material={rim} rotation={[-Math.PI / 2, 0, 0]} visible={false} renderOrder={4}><planeGeometry args={[1, 1]} /></mesh>
      <mesh ref={fill} material={inner} rotation={[-Math.PI / 2, 0, 0]} visible={false} renderOrder={4}><planeGeometry args={[1, 1]} /></mesh>
      <mesh ref={shaft} geometry={column} material={up} visible={false} renderOrder={5} />
      <group ref={lamp} visible={false}><PooledLight intensity={16} distance={12} color="#FFC76A" /></group>
    </>
  );
}

const menhir = once(() => { const g = new THREE.CylinderGeometry(0.3, 0.55, 2.5, 6, 4), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 + 0.12 * Math.sin(p.getY(i) * 3))); const n = g.toNonIndexed(); n.computeVertexNormals(); n.deleteAttribute('uv'); return n; });
/** The four stones that sing. */
function Singers({ run }: RunProps) {
  const [on, setOn] = useState(false), roots = useRef<(THREE.Group | null)[]>([]), stuffs = useMemo(() => SINGS.map((c) => new THREE.MeshStandardMaterial({ color: '#8E8A96', roughness: 0.6, emissive: c, emissiveIntensity: 0.12 })), []), halos = useMemo(() => SINGS.map((c) => light(kit().halo, { color: c })), []), { camera } = useThree();
  useEffect(() => () => { for (const m of [...stuffs, ...halos]) m.dispose(); }, [stuffs, halos]);
  useFrame(() => {
    // They stand for as long as they can be walked into (Solid), whether or not there is a song left to play.
    const stones = run.stones(), sung: readonly Singer[] = run.trial()?.singers?.() ?? [];
    if (!!stones.length !== on) setOn(!!stones.length);
    stones.forEach((s, i) => {
      const g = roots.current[i], lit = sung[i]?.lit ?? 0;
      if (!g) return;
      g.position.set(s.x, s.y, s.z); g.scale.setScalar(1 + 0.07 * lit);
      stuffs[i]!.emissiveIntensity = 0.16 + 2.4 * lit; halos[i]!.opacity = 0.1 + 0.9 * lit;
      g.children[1]?.quaternion.copy(camera.quaternion);
    });
  });
  return <>{on && SINGS.map((_, i) => (
    <group key={i} ref={(g) => { roots.current[i] = g; }}>
      <mesh geometry={menhir()} material={stuffs[i]} position={[0, 1.2, 0]} rotation={[0, i, 0.04]} castShadow receiveShadow />
      <mesh material={halos[i]} position={[0, 1.9, 0]} scale={4.2} renderOrder={5}><planeGeometry args={[1, 1]} /></mesh>
    </group>
  ))}</>;
}

/** Always there: the islands over the village, the lantern at its edge, and the frame of the run. */
export function RoadFar({ run }: RunProps) {
  const site = run.site()!, { camera } = useThree(), { world } = useRapier(), [here, setHere] = useState(false), [day, setDay] = useState(() => run.isles()[0]?.key ?? '');
  useEffect(() => { let on = true; void surfacesHere(['rock', 'worn', 'wood']).then(() => { if (on) setHere(true); }); return () => { on = false; }; }, []);
  // Before the lights, the player and the picture: a ride moves the player here.
  useFrame((_, delta) => { run.frame({ camera, world, body: useGameStore.getState().playerRigidBodyRef?.current as never ?? null, dt: worldDelta(delta) }); const now = run.isles()[0]?.key ?? ''; if (now !== day) setDay(now); }, -1);
  const isles = useMemo(() => run.isles(), [run, day]); // eslint-disable-line react-hooks/exhaustive-deps
  // Each island is ten milliseconds' work: they come one at a time.
  const [stood, setStood] = useState(0);
  // Others in their place while somebody looks: the old ones go up into the sky. Whoever flies on from a lord is over them, and only finds the new ones there.
  const [last, setLast] = useState<{ list: readonly Told[]; gone: readonly Told[]; comes: boolean }>({ list: isles, gone: [], comes: false });
  if (last.list[0]?.key !== isles[0]?.key) { const seen = !!last.list.length && !legsOf(run.record().run?.day ?? 0); setStood(0); setLast({ list: isles, gone: seen ? last.list : [], comes: seen }); }
  useEffect(() => {
    if (!last.gone.length) return undefined;
    const id = setTimeout(() => setLast((l) => ({ ...l, gone: [] })), GOES_MS + 200);
    return () => clearTimeout(id);
  }, [last.gone]);
  useEffect(() => {
    if (!here || stood >= isles.length) return undefined;
    let on = true;
    void spare().then(() => { if (on) setStood(stood + 1); });
    return () => { on = false; };
  }, [here, stood, isles]);
  useEffect(() => {
    const plant = () => { aloftTrees.list = isles.flatMap(({ isle, mid }) => treesOf(isle).map((o): CarriedTree => { const w = toWorld(site as never, mid.x + o.x, mid.z + o.z); return { ...o, x: w.x, y: site.floor + mid.h + o.y, z: w.z }; })); aloftTrees.version += 1; };
    const id = last.comes ? setTimeout(plant, COMES_MS + 500) : null; // once the island is there to stand on
    if (id === null) plant();
    return () => { if (id !== null) clearTimeout(id); aloftTrees.list = []; aloftTrees.version += 1; };
  }, [isles, site, last.comes]);
  return (
    <>
      <group position={[site.x, site.floor, site.z]} rotation={[0, siteYaw(site), 0]}>
        <Solid run={run} />
        {here && [...last.gone, ...isles.slice(0, stood)].map((o, i) => <Island key={o.key} told={o} run={run} way={i < last.gone.length ? 'goes' : last.comes ? 'comes' : undefined} />)}
        {here && <Strings key={day} run={run} late={last.comes} />}
      </group>
      <Post run={run} /><Carrier run={run} />
    </>
  );
}
/** What is there only for whoever is on the road. */
export function RoadScene({ run }: RunProps) {
  return <><Powers run={run} /><Ways run={run} /><Rings run={run} /><Singers run={run} /></>;
}
