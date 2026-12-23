// scene.tsx — what the Three Maps mission stands on the pirate sea: the captain and his tavern, the wreck, Skull Rock's face and its
// fires, the ghost ship with her rings and her bottle, the fog, the X with its chest and the five small hoards. Drawn from the
// run (run.ts) each frame; the models are props/'s.
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { RigidBody, TrimeshCollider } from '@react-three/rapier';
import * as THREE from 'three';
import { useGameStore } from '../../store/useGameStore';
import { GameMethods } from '../../GameMethods';
import { worldDelta, worldNow } from '../../game/worldClock.js';
import { PooledLight } from '../../render/lightPool.jsx';
import { SEA_LEVEL } from '../../world/oceanProfile.js';
import { seaFaceAt } from '../../world/seaFace.ts';
import { gun } from '../../ship/gun.ts';
import { me } from '../../net/players.js';
import { preloadShip } from '../../ship/ShipBody.jsx';
import { makeShip } from '../../ship/shipModel.js';
import { missionRuns } from '../live.js';
import { Glow, Worn } from '../pieces.tsx';
import { GlowLamp } from '../props.jsx';
import { DIGS, HOARDS, BLOWS, joined, sanitize } from './rules.ts';
import { FLIGHT_S, SHIP_HIT_M } from './helm.ts';
import { skullFace } from './skull.ts';
import type { MapsRun } from './run.ts';
import type { Flat, Places, Stand, Vec } from './places.ts';
import { Bottle, EyeFire, FogBank, HoardChest, JawGate, MapPiece, OldCaptain, Strongbox, Tavern, TreasureChest, TreasureX, Wreck } from './props/index.tsx';

interface RunProps { run: MapsRun }
const ease = (t: number) => { const k = t < 0 ? 0 : t > 1 ? 1 : t; return k * k * (3 - 2 * k); };

/** What stands at a place, there only while the eye is within `m` metres of it. */
function At({ at, m, children }: { at: Stand; m: number; children: ReactNode }) {
  const camera = useThree((s) => s.camera);
  const [near, setNear] = useState(false);
  useFrame(() => {
    const d = Math.hypot(camera.position.x - at.x, camera.position.z - at.z);
    if (d < m !== near && (d < m || d > m * 1.1)) setNear(d < m);
  });
  return near ? <group position={[at.x, at.y, at.z]} rotation={[0, at.yaw, 0]}><Suspense fallback={null}>{children}</Suspense></group> : null;
}

/** The hour, 1 at night. */
const useNight = () => useGameStore((s) => (s.isDay === false ? 1 : 0));

function Captain({ run, at }: RunProps & { at: Places }) {
  const turn = useRef<THREE.Group>(null);
  const [talking, setTalking] = useState(false);
  useFrame((_, delta) => {
    const said = worldNow() - run.times().talked < 3600;
    if (said !== talking) setTalking(said);
    const g = turn.current;
    if (!g) return;
    const p = me(), dx = p.x - at.captain.x, dz = p.z - at.captain.z;
    const want = Math.hypot(dx, dz) < 13 ? Math.atan2(-dx, -dz) - at.captain.yaw : 0;
    const by = Math.atan2(Math.sin(want - g.rotation.y), Math.cos(want - g.rotation.y));
    g.rotation.y += by * (1 - Math.exp(-4 * worldDelta(delta)));
  });
  return <group ref={turn}><OldCaptain talking={talking} /></group>;
}

// ---- Skull Rock ------------------------------------------------------------------------------------------------------------

function Face() {
  const { face, points, faces } = useMemo(() => {
    const g = skullFace(0.5), rough = skullFace(1);
    const made = { face: g, points: rough.getAttribute('position').array as Float32Array, faces: rough.index!.array as Uint32Array };
    return { ...made, faces: new Uint32Array(made.faces) };
  }, []);
  useEffect(() => () => face.dispose(), [face]);
  return (
    <>
      <Worn geometry={face} look={{ kind: 'rock', color: '#FFFFFF', shaded: true, tile: 3.4 }} />
      <RigidBody type="fixed" colliders={false}><TrimeshCollider args={[points, faces]} /></RigidBody>
    </>
  );
}

const GREEN = '#59F2A0', GOLD = '#FFC04A';
function Eye({ at, lit, both }: { at: Stand; lit: boolean; both: boolean }) {
  const light = useRef<THREE.PointLight>(null), color = both ? GOLD : GREEN;
  useFrame(() => { if (light.current) light.current.intensity = lit ? 26 + 5 * Math.sin(worldNow() / 130 + at.x) + 3 * Math.sin(worldNow() / 47) : 0; });
  return (
    <group position={[at.x, at.y, at.z]} rotation={[0, at.yaw, 0]}>
      <Suspense fallback={null}><EyeFire lit={lit} /></Suspense>
      {lit && <Glow position={[0, 2.6, 0]} size={1.5} color={color} intensity={3} />}
      <PooledLight ref={light} position={[0, 3.4, 3.4]} intensity={0} distance={26} decay={1.4} color={color} />
    </group>
  );
}

function Cave({ at, open, taken }: { at: Places; open: boolean; taken: boolean }) {
  const m = at.caveMiddle;
  return (
    <>
      <At at={{ ...m, yaw: at.skull.yaw }} m={70}>
        <GlowLamp at={[-5.6, 0, -3.6]} lamp={3.4} />
        <GlowLamp at={[5.8, 0, -3]} lamp={3.4} />
        <GlowLamp at={[-1.9, 0, 6.2]} />
      </At>
      <At at={at.gate} m={260}><JawGate open={open} wide={6} /></At>
      <At at={at.caveBox} m={70}><Strongbox open={taken} /></At>
    </>
  );
}

// ---- The ghost ship ---------------------------------------------------------------------------------------------------------

const PALE = new THREE.Color('#A9F5DC'), HOT = new THREE.Color('#F4FFE8');
interface ShipMade { group: THREE.Group; pose(look: object, t: number): void; dispose(): void }
interface ShipAssets { solid: THREE.MeshStandardMaterial; lit: THREE.MeshStandardMaterial; canvas: THREE.MeshStandardMaterial }
/** The player's own ship in moonlight: her wood gone pale and thin, and what was gold burning green. */
function haunt(a: ShipAssets) {
  const solid = new THREE.MeshStandardMaterial({ map: a.solid.map, normalMap: a.solid.normalMap, vertexColors: true, color: '#C4F2E8', emissive: '#6CF0D2', emissiveMap: a.solid.map, emissiveIntensity: 0.5, roughness: 0.55, metalness: 0.1, transparent: true, opacity: 0.93 });
  const lit = new THREE.MeshStandardMaterial({ color: '#CFFFE9', emissive: '#7CFFD0', emissiveIntensity: 2.4, toneMapped: false });
  const canvas = new THREE.MeshStandardMaterial({ map: a.canvas.map, normalMap: a.canvas.normalMap, color: '#CFF7EC', emissive: '#7CF5D6', emissiveMap: a.canvas.map, emissiveIntensity: 0.4, roughness: 0.9, side: THREE.DoubleSide, transparent: true, opacity: 0.84 });
  return { solid, lit, canvas, dispose: () => [solid, lit, canvas].forEach((m) => m.dispose()) };
}

function GhostShip({ run }: RunProps) {
  const root = useRef<THREE.Group>(null), light = useRef<THREE.PointLight>(null), puffs = useRef<THREE.Group>(null);
  const soft = useMemo(softDot, []);
  useEffect(() => () => soft.dispose(), [soft]);
  const [ship, setShip] = useState<(ShipMade & { skin: ReturnType<typeof haunt> }) | null>(null);
  useEffect(() => {
    let gone = false, made: (ShipMade & { skin: ReturnType<typeof haunt> }) | null = null;
    (preloadShip() as Promise<ShipAssets>).then((a) => {
      if (gone) return;
      const skin = haunt(a);
      made = Object.assign(makeShip({ ...a, ...skin } as never) as ShipMade, { skin });
      setShip(made);
    }).catch(() => {});
    return () => { gone = true; made?.dispose(); made?.skin.dispose(); };
  }, []);
  const look = useMemo(() => ({ set: 1, fill: 0.8, side: 0.4, wheel: 0, rudder: 0, gunYaw: 0, gunPitch: 0.2, recoil: 0, night: 0 }), []);
  useFrame(() => {
    const g = root.current, { ghost } = run;
    if (!g) return;
    const shown = ghost.shown();
    g.visible = shown;
    if (light.current) light.current.intensity = shown ? 14 + 40 * ghost.reel() * (ghost.sink() > 0 ? 0.6 : 1) : 0;
    if (!shown || !ship) return;
    const h = ghost.hull, s = ghost.sink(), t = worldNow() / 1000, reel = ghost.reel();
    const down = ease((s - 0.12) / 0.88);
    g.position.set(h.x, h.y - down * 21 + 0.25 * Math.sin(t * 0.8), h.z);
    g.rotation.set(h.pitch + down * 0.75, h.yaw + down * 0.7, h.roll + Math.sin(t * 34) * 0.05 * reel + down * 0.5, 'YXZ');
    look.side = h.spin > 0 ? 0.42 : -0.42;
    look.fill = 0.65 + 0.3 * Math.sin(t * 0.6);
    look.rudder = h.rudder * 0.55;
    ship.pose(look, t);
    // pose() sets the lamps as the player's ship has them; hers flare at a blow instead.
    const flare = Math.max(reel * reel, s > 0 ? 0.5 + 0.5 * Math.sin(t * 9) : 0);
    // She is her own moonlight: faint by day, and after dark the brightest thing on the sea.
    const dark = useGameStore.getState().isDay === false ? 1 : 0;
    ship.skin.solid.emissive.set('#6CF0D2').lerp(HOT, flare * 0.8);
    ship.skin.solid.emissiveIntensity = 0.45 + 0.75 * dark + 0.12 * Math.sin(t * 1.7) + flare * 1.8;
    ship.skin.canvas.emissive.set('#7CF5D6').lerp(PALE, flare);
    ship.skin.canvas.emissiveIntensity = 0.3 + 0.3 * dark + flare * 0.9;
    // Mist at her waterline, falling astern.
    puffs.current?.children.forEach((q, i) => {
      const u = (t * 0.11 + i / PUFFS) % 1, a = i * 2.4, wide = 2.6 + 1.4 * u;
      q.position.set(Math.cos(a) * wide, 0.5 + 0.9 * u, -8 + 19 * ((i * 0.618 + t * 0.05) % 1));
      q.scale.setScalar(4.5 + 4 * u);
      (q as THREE.Sprite).material.opacity = 0.34 * Math.sin(Math.PI * u) * (1 - down);
    });
    ship.skin.lit.emissiveIntensity = 2.4 + flare * 3;
  });
  return (
    <group ref={root} visible={false}>
      {ship && <primitive object={ship.group} />}
      <group ref={puffs}>{Array.from({ length: PUFFS }, (_, i) => <sprite key={i}><spriteMaterial map={soft} color="#BFFBEA" transparent opacity={0} depthWrite={false} /></sprite>)}</group>
      <PooledLight ref={light} position={[0, 5, 0]} intensity={0} distance={34} decay={1.3} color="#6CFFCB" />
    </group>
  );
}

const PUFFS = 12;
/** A round of light, gone at its edge. */
function softDot() {
  const n = 32, data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) { const d = Math.hypot((i % n) - 15.5, Math.floor(i / n) - 15.5) / 15.5; data.set([255, 255, 255, 255 * ease(1 - d)], i * 4); }
  const t = new THREE.DataTexture(data, n, n);
  t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

const MOST = 8, AROUND = 44;
/** Where her shots will fall: a ring as wide as the hurt, and a second that closes on it. Each lies on the waves. */
function Rings({ run }: RunProps) {
  const mesh = useRef<THREE.Mesh>(null), balls = useRef<THREE.InstancedMesh>(null);
  const g = useMemo(() => {
    const quads = MOST * 2 * AROUND, geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(quads * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(quads * 2 * 4), 4).setUsage(THREE.DynamicDrawUsage));
    const index: number[] = [];
    for (let r = 0; r < MOST * 2; r++) for (let i = 0; i < AROUND; i++) { const a = (r * AROUND + i) * 2, b = (r * AROUND + ((i + 1) % AROUND)) * 2; index.push(a, b, a + 1, b, b + 1, a + 1); }
    geometry.setIndex(index);
    return geometry;
  }, []);
  const m = useMemo(() => new THREE.Matrix4(), []);
  useEffect(() => () => g.dispose(), [g]);
  useFrame(() => {
    const it = mesh.current, b = balls.current;
    if (!it || !b) return;
    const rings = run.ghost.rings(), v = run.ghost.volley();
    it.visible = b.visible = rings.length > 0;
    for (const s of run.ghost.landed) gun.landed.push({ x: s.x, y: SEA_LEVEL, z: s.z, water: true });
    run.ghost.landed.length = 0;
    if (!it.visible) return;
    const P = g.attributes.position as THREE.BufferAttribute, C = g.attributes.color as THREE.BufferAttribute;
    let n = 0;
    const ring = (x: number, z: number, r: number, wide: number, red: number, a: number) => {
      for (let i = 0; i < AROUND; i++) {
        const c = Math.cos((i / AROUND) * Math.PI * 2), s = Math.sin((i / AROUND) * Math.PI * 2);
        for (const rr of [r - wide, r]) { const px = x + c * rr, pz = z + s * rr; P.setXYZ(n, px, seaFaceAt(px, pz) + 0.35, pz); C.setXYZW(n, 1, red, red * 0.55, a); n++; }
      }
    };
    for (const r of rings.slice(0, MOST)) {
      const k = 1 - r.left;
      ring(r.x, r.z, SHIP_HIT_M, 0.7, 0.22, 0.45 + 0.55 * k);
      ring(r.x, r.z, SHIP_HIT_M * (0.25 + 2.1 * r.left), 0.5 + 0.4 * k, 0.6, 0.35 + 0.65 * k);
    }
    g.setDrawRange(0, Math.min(rings.length, MOST) * 2 * AROUND * 6);
    P.needsUpdate = C.needsUpdate = true;
    // The shots themselves, up and over.
    b.count = 0;
    if (v) rings.forEach((r, i) => {
      const t = Math.min(1, run.ghost.flown() / FLIGHT_S);
      m.makeScale(0.5, 0.5, 0.5).setPosition(v.from.x + (r.x - v.from.x) * t, SEA_LEVEL + 3 * (1 - t) + 26 * 4 * t * (1 - t) * 0.6, v.from.z + (r.z - v.from.z) * t);
      b.setMatrixAt(i, m);
      b.count = i + 1;
    });
    b.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <mesh ref={mesh} geometry={g} frustumCulled={false} renderOrder={12} visible={false}>
        <meshBasicMaterial vertexColors transparent depthWrite={false} side={THREE.DoubleSide} toneMapped={false} fog={false} />
      </mesh>
      <instancedMesh ref={balls} args={[undefined, undefined, MOST]} frustumCulled={false} visible={false}>
        <sphereGeometry args={[1, 14, 10]} />
        <meshStandardMaterial color="#D8FFEF" emissive="#6CFFCB" emissiveIntensity={3} toneMapped={false} />
      </instancedMesh>
    </>
  );
}

/** A thing worth finding, seen from far off: a thin stand of light over it. */
function Beam({ color, tall = 26 }: { color: string; tall?: number }) {
  const mesh = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>(null);
  const g = useMemo(() => {
    const c = new THREE.CylinderGeometry(0.5, 0.9, tall, 16, 1, true).translate(0, tall / 2, 0), n = c.getAttribute('position').count, a = new Float32Array(n * 4), y = c.getAttribute('position');
    for (let i = 0; i < n; i++) a.set([1, 1, 1, 0.55 * (1 - y.getY(i) / tall)], i * 4);
    c.setAttribute('color', new THREE.BufferAttribute(a, 4));
    return c;
  }, [tall]);
  useEffect(() => () => g.dispose(), [g]);
  useFrame(() => { if (mesh.current) mesh.current.material.opacity = 0.6 + 0.25 * Math.sin(worldNow() / 420); });
  return <mesh ref={mesh} geometry={g} frustumCulled={false}><meshBasicMaterial color={color} vertexColors transparent depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} toneMapped={false} /></mesh>;
}

function Afloat({ run }: RunProps) {
  const root = useRef<THREE.Group>(null);
  useFrame(() => {
    const g = root.current;
    if (!g) return;
    g.visible = run.ghost.bottled();
    if (!g.visible) return;
    const b: Flat = run.bottleAt(), t = worldNow() / 1000;
    g.position.set(b.x, seaFaceAt(b.x, b.z) + 0.15, b.z);
    g.rotation.set(0.25 * Math.sin(t * 1.3), t * 0.3, 0.3 * Math.sin(t * 1.1 + 1), 'YXZ');
  });
  return <group ref={root} visible={false}><Suspense fallback={null}><group scale={1.7}><Bottle /></group></Suspense><Beam color="#8CFFE0" /></group>;
}

/** The piece just won, up out of its box and turning, till it is put away. */
function Won({ run, at }: RunProps & { at: Places }) {
  const root = useRef<THREE.Group>(null);
  const [piece, setPiece] = useState<0 | 1 | null>(null);
  useFrame(() => {
    const w = run.times().taken, age = w ? (worldNow() - w.at) / 1000 : 99;
    const now = w && age < 3.4 && w.piece !== 'reef' ? (w.piece === 'wreck' ? 0 : 1) : null;
    if (now !== piece) setPiece(now);
    if (!root.current || now === null) return;
    const box = now ? at.caveBox : at.wreckBox;
    root.current.position.set(box.x, box.y + 0.5 + 1.1 * ease(age / 0.9), box.z);
    root.current.rotation.y = age * 2.4 * (1 - 0.6 * ease(age / 1.5));
    root.current.scale.setScalar(Math.max(0.01, 1.5 * ease(age / 0.5) * (1 - ease((age - 2.9) / 0.5))));
  });
  return piece === null ? null : <group ref={root}><Suspense fallback={null}><MapPiece piece={piece} /></Suspense><PooledLight position={[0, 0.3, 0]} intensity={5} distance={7} color="#FFE2A0" /></group>;
}

// ---- Sleeper's Isle ----------------------------------------------------------------------------------------------------------

function Fog({ at, whole }: { at: Places; whole: boolean }) {
  const [thick, setThick] = useState(whole ? 0 : 1);
  const left = useRef(thick);
  useFrame((_, delta) => {
    if (left.current === (whole ? 0 : 1)) return;
    left.current = whole ? Math.max(0, left.current - worldDelta(delta) / 9) : 1;
    // A step at a time: the bank is only told when it can be seen to have thinned.
    if (Math.abs(left.current - thick) > 0.03 || left.current === 0 || left.current === 1) setThick(left.current);
  });
  const i = at.isle('sleeper');
  return thick > 0 ? <group position={[i.x, SEA_LEVEL, i.z]}><Suspense fallback={null}><FogBank r={84} thick={thick} /></Suspense></group> : null;
}

const COINS = 90;
/** The chest comes up out of the hole, and when it is opened the gold cannot wait to be out. */
function Treasure({ run, open }: RunProps & { open: boolean }) {
  const root = useRef<THREE.Group>(null), coins = useRef<THREE.InstancedMesh>(null), light = useRef<THREE.PointLight>(null), openedAt = useRef(open ? -Infinity : 0);
  const luck = useMemo(() => Array.from({ length: COINS }, (_, i) => { const r = (k: number) => { const v = Math.sin(i * 91.7 + k * 47.3) * 9871.31; return v - Math.floor(v); }; return { a: r(1) * 6.283, out: 0.8 + r(2) * 2.6, up: 5 + r(3) * 4.5, spin: 4 + r(4) * 9, wait: r(5) * 0.7 }; }), []);
  const m = useMemo(() => new THREE.Matrix4(), []), q = useMemo(() => new THREE.Quaternion(), []), e = useMemo(() => new THREE.Euler(), []), p = useMemo(() => new THREE.Vector3(), []), s = useMemo(() => new THREE.Vector3(), []);
  if (open && openedAt.current === 0) openedAt.current = worldNow();
  useFrame(() => {
    const t = worldNow(), up = ease((t - run.times().chest - 350) / 1300), g = root.current;
    if (g) { g.position.y = -1.7 + 1.62 * (run.times().chest === -Infinity ? 1 : up); g.rotation.z = Math.sin(t / 38) * 0.05 * (up < 1 ? 1 : 0); }
    if (light.current) light.current.intensity = open ? 11 + 2 * Math.sin(t / 210) : 3;
    const c = coins.current, age = open ? (t - openedAt.current) / 1000 : 0;
    if (!c) return;
    c.visible = open && age < 5;
    if (!c.visible) return;
    luck.forEach((l, i) => {
      const k = Math.max(0, age - l.wait), y = Math.max(0.06, 0.9 + l.up * k - 7.5 * k * k), still = 0.9 + l.up * k - 7.5 * k * k < 0.06;
      const kk = still ? (l.up + Math.sqrt(l.up * l.up + 25)) / 15 : k;
      p.set(Math.cos(l.a) * l.out * kk, y, Math.sin(l.a) * l.out * kk);
      c.setMatrixAt(i, m.compose(p, q.setFromEuler(e.set(still ? 0 : k * l.spin, l.a, still ? 0 : k * l.spin * 0.7)), s.setScalar(k > 0 ? Math.min(1, (5 - age) * 2) : 0.001)));
    });
    c.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <group ref={root}><TreasureChest open={open} /></group>
      <PooledLight ref={light} position={[0, 1.8, -0.4]} intensity={3} distance={12} color="#FFD36A" />
      <instancedMesh ref={coins} args={[undefined, undefined, COINS]} frustumCulled={false} visible={false} castShadow>
        <cylinderGeometry args={[0.13, 0.13, 0.03, 16]} />
        <meshStandardMaterial color="#FFCB3D" metalness={0.75} roughness={0.28} emissive="#A86A00" emissiveIntensity={0.55} />
      </instancedMesh>
    </>
  );
}

// ---- The ship's sails --------------------------------------------------------------------------------------------------------

/** What each secret island's hoard dyes the ship's own sails, and the light through them. */
const SAILS = ['#FFFFFF', '#FF7458', '#6FA8FF', '#FFD44A', '#6FDC8E', '#BE86FF'];
function useSails(sail: number) {
  useEffect(() => {
    let gone = false;
    (preloadShip() as Promise<ShipAssets>).then((a) => { if (gone) return; a.canvas.color.set(SAILS[sail]); a.canvas.emissive.set('#fff1d8').multiply(new THREE.Color(SAILS[sail])); }).catch(() => {});
    return () => { gone = true; };
  }, [sail]);
}

/** Smoke, planks and light, where the powder went up. */
function Boom({ run, at }: RunProps & { at: Vec }) {
  const light = useRef<THREE.PointLight>(null), told = useRef(-Infinity), spark = useRef(0);
  useFrame((_, delta) => {
    const t = worldNow(), { wrecked, fuse } = run.times(), age = (t - wrecked) / 1000;
    const s = useGameStore.getState() as { triggerGPUSparks?(at: Vec, kind: string, n: number, element?: string): void };
    if (light.current) light.current.intensity = age < 1.2 ? 90 * (1 - age / 1.2) ** 2 : fuse > t ? 5 + 5 * Math.random() : 0;
    spark.current -= worldDelta(delta);
    if (fuse > t && spark.current < 0) { spark.current = 0.09; s.triggerGPUSparks?.({ x: at.x, y: at.y + 1.1, z: at.z }, '#FFC860', 5); }
    if (age < 2 && told.current !== wrecked) {
      told.current = wrecked;
      for (let i = 0; i < 5; i++) s.triggerGPUSparks?.({ x: at.x + (i - 2) * 0.8, y: at.y + 0.6 + (i % 2), z: at.z }, i % 2 ? '#FF9A3D' : '#FFE08A', 40);
      for (let i = 0; i < 3; i++) gun.landed.push({ x: at.x + (i - 1) * 1.6, y: at.y + 0.4 + i * 0.5, z: at.z, water: false });
    }
  });
  return <PooledLight ref={light} position={[at.x, at.y + 2.4, at.z]} intensity={0} distance={34} decay={1.2} color="#FFB154" />;
}

export function MapsScene({ run }: RunProps) {
  const at = run.places()!;
  const raw = useGameStore((s) => s.missions?.maps);
  const r = useMemo(() => sanitize(raw), [raw]);
  const night = useNight();
  const whole = joined(r), both = r.eyes === 3;
  // Where the giant sleeps under it, what is left of the X is its story to tell.
  const giant = r.done && 'giant' in missionRuns();
  useSails(r.sail);
  useFrame((_, delta) => run.frame(worldDelta(delta)));
  // The wreck stands in her own shoal: the ship is kept off her as off the dock.
  useEffect(() => {
    GameMethods.ship?.setStands([{ x: at.wreck.x, z: at.wreck.z, half: [10.4, 4.6], yaw: at.wreck.yaw }], 'wreck');
    return () => GameMethods.ship?.setStands([], 'wreck');
  }, [at]);
  return (
    <>
      <At at={at.tavern} m={260}><Tavern night={night} /></At>
      <At at={at.captain} m={120}><Captain run={run} at={at} /></At>
      <At at={at.wreck} m={420}><Wreck open={r.wreck} /></At>
      <At at={at.wreckBox} m={60}><Strongbox open={r.m1} /></At>
      <Boom run={run} at={at.kegs} />
      <group position={[at.skull.x, SEA_LEVEL, at.skull.z]} rotation={[0, at.skull.yaw, 0]}><Face /></group>
      {at.eyes.map((e, i) => <Eye key={i} at={e} lit={(r.eyes & (1 << i)) !== 0} both={both} />)}
      <Cave at={at} open={both} taken={r.m2} />
      <GhostShip run={run} />
      <Rings run={run} />
      {r.ghost >= BLOWS && !r.m3 && <Afloat run={run} />}
      <Won run={run} at={at} />
      <Fog at={at} whole={whole} />
      {whole && !giant && (
        <At at={at.x} m={220}>
          <TreasureX dug={r.digs / DIGS} />
          {!r.digs && <Beam color="#FF8A5C" tall={34} />}
          {r.dig && <Treasure run={run} open={r.done} />}
        </At>
      )}
      {at.hoards.slice(0, HOARDS).map((h, i) => {
        const open = (r.hoards & (1 << i)) !== 0;
        return <At key={i} at={h} m={150}><HoardChest open={open} />{!open && <PooledLight position={[0, 1.2, -0.3]} intensity={3} distance={7} color="#FFD36A" />}</At>;
      })}
    </>
  );
}
