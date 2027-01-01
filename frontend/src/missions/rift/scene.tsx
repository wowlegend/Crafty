// scene.tsx — the Ember Rift as it is drawn: from far off the island, its burning belly, the tear in the sky over it and the
// beam up to it; close by, the heart that begins a run, the three stones, the ground about to split and the embers. All of
// it is drawn from the run (run.ts); nothing here decides anything.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { CuboidCollider, RigidBody, TrimeshCollider, useRapier } from '@react-three/rapier';
import { useGameStore } from '../../store/useGameStore';
import { realDelta, worldDelta, worldNow } from '../../game/worldClock.js';
import { PaintedTexture } from '../../render/paintedTexture.ts';
import { PooledLight } from '../../render/lightPool.jsx';
import { surface, surfacesHere } from '../../render/surface.ts';
import { t } from '../../i18n/i18n.js';
import { siteYaw } from '../sites.ts';
import { BEAM } from './site.ts';
import { column, pillar } from '../pillar.ts';
import { BOONS, boonWords, held, isGold, pairOf, type Boons } from './boons.ts';
import { tiersOf } from './forGood.ts';
import { shapesOf } from './icons.ts';
import { relicSays } from '../../arms/relicPowers.ts';
import { FACE, lines } from './lines.ts';
import { plates } from './plates.ts';
import { STONES, WALL_H, curtain, markAt, underSolid, wall } from './rock.ts';
import { receive } from '../../render/placeFile.ts';
import { workOf } from '../halls/quarry.ts';
import { clothes } from '../../world/landMesh.ts';
import { VENT, type Offer, type RiftRun } from './run.ts';
import cracks from './pictures/cracks.webp?url';
import tear from './pictures/tear.webp?url';

interface RunProps { run: RiftRun }
type Light = { intensity: number };
const SEEN_M = 1100, NEAR_M = 160, BLADES_M = 60;
/** The island's own rock is a hill's, so its picture is laid larger than on a stone one can touch. */
const CLIFF = { color: '#C6C1B6', tile: 7, shaded: true, rough: 0.85 };
const STONE = { color: '#C6C1B6', tile: 3.4, shaded: true, rough: 0.85 };
const GOLD = '#FFB23E';

const FILES = { cracks, tear };
const loader = new THREE.TextureLoader();
const pictures = new Map<string, THREE.Texture>();
function picture(name: keyof typeof FILES) {
  let p = pictures.get(name);
  if (!p) { p = loader.load(FILES[name]); p.colorSpace = THREE.SRGBColorSpace; p.anisotropy = 4; pictures.set(name, p); }
  return p;
}
/** Light laid over what is there: no fog, no shade, and as bright as `color` says. */
const light = (map: THREE.Texture | null, more: THREE.MeshBasicMaterialParameters = {}) =>
  new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, ...more });

/** Gold run into the stone: the picture's own dark edge takes the stone's place, and its light does not care for the sun. */
const inlay = () => light(picture('cracks'), { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });

const drawn = (w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) => {
  const map = new PaintedTexture(w, h);
  if (map.ctx) paint(map.ctx);
  map.take();
  map.anisotropy = 4;
  return map;
};
/** Threads of light that run up the beam, brightest in the middle of its height and gone at both ends. */
const streaks = () => {
  const map = drawn(256, 256, (c) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, 256, 256);
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 64; i++) {
      const x = (i * 97) % 256, y = (i * 61) % 256, h = 60 + ((i * 53) % 120), w = 1 + (i % 4), k = 0.1 + ((i * 29) % 10) / 28;
      for (const o of [0, -256]) {
        const g = c.createLinearGradient(0, y + o, 0, y + o + h);
        g.addColorStop(0, 'rgba(255,214,130,0)'); g.addColorStop(0.5, `rgba(255,214,130,${k})`); g.addColorStop(1, 'rgba(255,214,130,0)');
        c.fillStyle = g; c.fillRect(x, y + o, w, h);
      }
    }
    c.fillStyle = 'rgba(255,190,90,0.13)'; c.fillRect(0, 0, 256, 256);
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
};
const round = (inner: number, soft = 1) => drawn(128, 128, (c) => {
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 63);
  g.addColorStop(0, `rgba(255,255,255,${1 - inner})`); g.addColorStop(Math.max(0.01, inner * 0.86), `rgba(255,255,255,${inner ? 0.16 : 0.45})`); g.addColorStop(Math.min(0.98, Math.max(0.05, inner)), `rgba(255,255,255,${inner ? 1 : 0.4})`);
  g.addColorStop(1, `rgba(255,255,255,${1 - soft})`);
  c.fillStyle = g; c.fillRect(0, 0, 128, 128);
});

/** The shape of the tear, solid in its middle and soft at its edge. */
const deep = () => drawn(64, 128, (c) => {
  c.scale(1, 2);
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 31);
  g.addColorStop(0, 'rgba(255,255,255,0.96)'); g.addColorStop(0.6, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
});

/** An open tube with its colour let go at both ends, so no edge of it shows. */
function shaft(r: number, h: number, top = 0) {
  const g = new THREE.CylinderGeometry(r, r, h, 28, 8, true).translate(0, h / 2, 0), y = g.getAttribute('position'), c = new Float32Array(y.count * 3);
  for (let i = 0; i < y.count; i++) { const k = y.getY(i) / h; c.fill(Math.min(1, (1 - k) / (0.16 + top)) * Math.min(1, 0.25 + k * 9), i * 3, i * 3 + 3); }
  return g.setAttribute('color', new THREE.BufferAttribute(c, 3));
}

const once = <T,>(make: () => T) => { let made: T | undefined; return Object.assign(() => (made ??= make()), { made: () => made !== undefined }); };
/** Its shapes, made off the page: here, all of them for whoever came near before they were ready, they were the longest frame of a new player's first walk. */
async function made() {
  const { top, under, green, stones, drift } = await workOf('rift');
  return { island: { top: receive(top), under: receive(under), green: receive(green) }, stones: receive(stones), drift: drift.map((d) => ({ stone: receive(d.stone), green: receive(d.green) })) };
}
let shapes: Awaited<ReturnType<typeof made>> | null = null, coming: Promise<void> | undefined;
const shaped = () => (coming ??= made().then((all) => { shapes = all; }));
function useShaped() {
  const [are, setAre] = useState(!!shapes);
  useEffect(() => { let on = true; if (!are) void shaped().then(() => { if (on) setAre(true); }); return () => { on = false; }; }, [are]);
  return are;
}
/** The one set of shapes and stuffs, made the first time anyone comes in sight of it; once its shapes are here. */
const kit = once(() => {
  const beam = streaks(), glow = round(0), ring = round(0.9);
  beam.repeat.set(2, 5);
  return {
    ...shapes!, beam, ring,
    plates: plates(), floor: inlay(), belly: inlay(), green: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), tear: light(picture('tear'), { side: THREE.DoubleSide }),
    // What is seen through the tear is darker than any sky.
    dark: new THREE.MeshBasicMaterial({ map: deep(), color: '#140309', transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide }),
    shaft: light(beam, { vertexColors: true, side: THREE.DoubleSide }), halo: light(glow, { color: GOLD }), foot: light(ring, { color: '#FFCB70' }),
    runes: light(null, { color: '#FFFFFF' }), blast: light(beam, { vertexColors: true, side: THREE.DoubleSide, color: '#FFCB70' }),
  };
});

const away = (run: RiftRun) => {
  const s = run.site(), p = useGameStore.getState().playerPosition as { x: number; z: number } | null;
  return s && p ? Math.hypot(p.x - s.x, p.z - s.z) : Infinity;
};
const pulse = (now: number, ms: number, k = 0) => 0.5 + 0.5 * Math.sin((now / ms) * Math.PI * 2 + k);
/** How bright the island's gold burns: low until a run, higher with every wave, and a surge as each begins. */
const heatOf = (run: RiftRun, now: number) => {
  const r = run.record().run, since = now - run.wavedAt();
  return (r ? 0.75 + Math.min(1.5, r.wave * 0.1) : 0.5) + (since >= 0 && since < 1400 ? 1.6 * (1 - since / 1400) ** 2 : 0) + 0.12 * pulse(now, 3100);
};

export function RiftFar({ run }: RunProps) {
  const site = run.site()!;
  const { camera } = useThree(), { world } = useRapier();
  const [here, setHere] = useState(false), [ground, setGround] = useState<number | null>(null);
  const root = useRef<THREE.Group>(null), tear = useRef<THREE.Group>(null), rocks = useRef<(THREE.Group | null)[]>([]), runes = useRef<THREE.InstancedMesh>(null);
  const foot = useRef<THREE.Group>(null), looked = useRef(0);
  useEffect(() => { let on = true; Promise.all([surfacesHere(['rock']), shaped()]).then(() => { if (on) setHere(true); }); return () => { on = false; }; }, []);
  useEffect(() => { clothes.on = here; return () => { clothes.on = false; }; }, [here]);
  // Before the lights, the player and the picture: a ride moves the player here.
  useFrame((_, delta) => {
    run.frame({ camera, world, body: useGameStore.getState().playerRigidBodyRef?.current as never ?? null, dt: worldDelta(delta) });
  }, -1);
  useFrame((_, delta) => {
    if (!root.current) return;
    const d = away(run), now = worldNow(), k = kit(), dt = worldDelta(delta);
    root.current.visible = d < SEEN_M;
    if (d >= SEEN_M) return;
    for (const g of [k.island, ...k.drift]) g.green.setDrawRange(0, d < BLADES_M ? Infinity : g.green.userData.stay);
    if (++looked.current % 40 === 1 && d < NEAR_M) { const y = run.ground(); if (y !== null && y !== ground) setGround(y); }
    const heat = heatOf(run, now), r = run.record().run;
    k.floor.color.setScalar(1.7 * heat);
    k.belly.color.setScalar(1.5 * heat);
    k.beam.offset.y = -(now / 1500) % 1;
    k.shaft.color.setRGB(1.5, 1.15, 0.6).multiplyScalar(0.55 + 0.1 * pulse(now, 1700));
    k.foot.color.setRGB(1.6, 1.15, 0.5).multiplyScalar(0.7 + 0.4 * pulse(now, 1300));
    if (tear.current) {
      tear.current.rotation.y = Math.atan2(camera.position.x - site.x, camera.position.z - site.z) - siteYaw(site);
      const s = 0.72 + 0.2 * Math.min(1.4, heat) + 0.02 * pulse(now, 900);
      tear.current.scale.set(s * (r ? 1 : 0.62) * (1 + 0.05 * pulse(now, 610, 1)), s, 1);
      k.tear.color.setScalar(1.5 + 0.8 * heat);
      k.halo.color.set(GOLD).multiplyScalar(0.34 * heat);
    }
    rocks.current.forEach((g, i) => { if (g) { g.rotation.y += dt * (i ? -0.021 : 0.03); g.position.y = Math.sin(now / 2600 + i * 2) * 0.6; } });
    if (runes.current) {
      // A stone lights for every wave that has fallen, ten to a round.
      const won = r ? (r.phase === 'rest' ? r.wave : r.wave - 1) : 0, lit = won && won % 10 === 0 && r?.phase === 'rest' ? 10 : won % 10;
      STONES.forEach((_s, i) => { const on = !r || i < lit; runes.current!.setColorAt(i, _c.setRGB(1.9, 1.2, 0.42).multiplyScalar(on ? (r ? 1.2 : 0.5) + 0.35 * pulse(now, 1900, i * 0.7) : 0.07)); });
      if (runes.current.instanceColor) runes.current.instanceColor.needsUpdate = true;
    }
    if (foot.current) foot.current.visible = d < 260;
  });
  useEffect(() => {
    const m = runes.current;
    if (!m) return;
    STONES.forEach((s, i) => m.setMatrixAt(i, markAt(s)));
    m.instanceMatrix.needsUpdate = true;
  }, [here]);
  if (!here) return null;
  const k = kit(), rock = surface('rock', STONE), cliff = surface('rock', CLIFF), low = ground ?? 50;
  return (
    <group ref={root} position={[site.x, site.floor, site.z]} rotation={[0, siteYaw(site), 0]}>
      <mesh geometry={k.island.top} material={k.plates} receiveShadow />
      <mesh geometry={k.island.under} material={cliff} castShadow receiveShadow />
      <mesh geometry={k.island.under} material={k.belly} scale={[1.004, 1.006, 1.004]} renderOrder={3} />
      <mesh geometry={k.island.top} material={k.floor} position={[0, 0.03, 0]} renderOrder={3} />
      <mesh geometry={k.island.green} material={k.green} receiveShadow />
      <mesh geometry={k.stones} material={rock} castShadow receiveShadow />
      <instancedMesh ref={runes} args={[undefined, undefined, STONES.length]} material={k.runes} frustumCulled={false} renderOrder={4}><planeGeometry args={[1, 1]} /></instancedMesh>
      {k.drift.map((g, i) => <group key={i} ref={(o) => { rocks.current[i] = o; }}><mesh geometry={g.stone} material={rock} receiveShadow /><mesh geometry={g.green} material={k.green} receiveShadow /></group>)}
      <group ref={tear} position={[0, 13.5, 0]}>
        <mesh material={k.halo} scale={[21, 25, 1]} position={[0, 0, -0.4]} renderOrder={5}><planeGeometry args={[1, 1]} /></mesh>
        <mesh material={k.dark} scale={[6.4, 14.4, 1]} position={[0, 0, -0.2]} renderOrder={5}><planeGeometry args={[1, 1]} /></mesh>
        <mesh material={k.tear} scale={[8, 15.5, 1]} renderOrder={6}><planeGeometry args={[1, 1]} /></mesh>
      </group>
      <group ref={foot} position={[BEAM.x, low - site.floor, BEAM.z]}>
        <Shaft h={site.floor - low + 9} />
        <mesh material={k.foot} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.14, 0]} scale={BEAM.r * 2.5} renderOrder={4}><planeGeometry args={[1, 1]} /></mesh>
        {[0, 1, 2, 3, 4].map((i) => {
          const a = (i / 5) * Math.PI * 2 + 0.63;
          return <mesh key={i} geometry={blade()} material={rock} castShadow receiveShadow position={[Math.sin(a) * 3.3, 0.55 + (i % 2) * 0.25, Math.cos(a) * 3.3]} rotation={[0.16, a, 0]} scale={[1, 1.9 + (i % 2) * 0.6, 1]} />;
        })}
        <PooledLight position={[0, 2.4, 0]} intensity={9} distance={15} color="#FFC766" />
      </group>
    </group>
  );
}
const _c = new THREE.Color();
let footStone: THREE.BufferGeometry | null = null;
function blade() {
  if (!footStone) {
    footStone = new THREE.CylinderGeometry(0.24, 0.42, 1, 6, 3).toNonIndexed();
    footStone.computeVertexNormals();
    footStone.deleteAttribute('uv'); // as the island's rock has none, and with it the same shader
    footStone.setAttribute('color', new THREE.BufferAttribute(new Float32Array(footStone.getAttribute('position').count * 3).fill(0.85), 3));
  }
  return footStone;
}
const Shaft = React.memo(function Shaft({ h }: { h: number }) {
  const [out, inner] = useMemo(() => [shaft(BEAM.r, h), shaft(BEAM.r * 0.45, h)], [h]);
  useEffect(() => () => { out.dispose(); inner.dispose(); }, [out, inner]);
  return <>{[out, inner].map((g, i) => <mesh key={i} geometry={g} material={kit().shaft} renderOrder={5} />)}</>;
});

/** What is there only for whoever is near: it mounts as the player comes up to the beam. */
export function RiftScene({ run }: RunProps) {
  const site = run.site()!, are = useShaped();
  const rock = useMemo(() => { const g = underSolid(); return [g.getAttribute('position').array as Float32Array, new Uint32Array(g.index!.array)] as [Float32Array, Uint32Array]; }, []);
  return (
    <>
      <group position={[site.x, site.floor, site.z]} rotation={[0, siteYaw(site), 0]}>
        <RigidBody type="fixed" colliders={false}>
          {STONES.map((s, i) => <CuboidCollider key={i} args={[s.w * 0.7, s.h / 2, s.w * 0.45]} position={[s.x, s.h / 2, s.z]} rotation={[0, s.a, 0]} />)}
          <TrimeshCollider args={rock} />
        </RigidBody>
        {are && <><Wall run={run} /><WayHome run={run} /><Heart run={run} /><Embers run={run} /></>}
        <PooledLight position={[0, 7, 0]} intensity={22} distance={34} color="#FFC05A" />
        <PooledLight position={[0, 3, 27]} intensity={5} distance={14} color="#FFC766" />
      </group>
      {are && <><Offers run={run} /><Vents run={run} /></>}
    </>
  );
}

/** The wall of heat round the edge, for as long as a run lasts. */
function Wall({ run }: RunProps) {
  const [up, setUp] = useState(false), shown = useRef(0);
  const [geometry, fire, sides] = useMemo(() => {
    const pts = wall();
    const s = pts.slice(1).map((b, i) => { const a = pts[i]; return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, half: Math.hypot(b.x - a.x, b.z - a.z) / 2 + 0.05, turn: -Math.atan2(b.z - a.z, b.x - a.x) }; });
    return [curtain(3.4), light(kit().beam, { vertexColors: true, side: THREE.DoubleSide }), s] as const;
  }, []);
  useEffect(() => () => { geometry.dispose(); fire.dispose(); }, [geometry, fire]);
  useFrame((_, delta) => {
    const on = !!run.record().run;
    if (on !== up) setUp(on);
    shown.current += ((on ? 1 : 0) - shown.current) * Math.min(1, worldDelta(delta) * 3);
    fire.color.setRGB(2.6, 1.6, 0.5).multiplyScalar(shown.current * (0.8 + 0.2 * pulse(worldNow(), 1500)));
    fire.visible = shown.current > 0.01;
  });
  return (
    <>
      <mesh geometry={geometry} material={fire} renderOrder={5} />
      {up && <RigidBody type="fixed" colliders={false}>{sides.map((s, i) => <CuboidCollider key={i} args={[s.half, WALL_H / 2, 0.12]} position={[s.x, WALL_H / 2 - 0.5, s.z]} rotation={[0, s.turn, 0]} />)}</RigidBody>}
    </>
  );
}

/** Between two waves the light that takes them home stands tall over the edge: by day the beam under the island is not seen from the top of it. */
function WayHome({ run }: RunProps) {
  const mesh = useRef<THREE.Mesh>(null), [geometry, light] = useMemo(() => [column(), pillar()] as const, []);
  useEffect(() => () => { geometry.dispose(); light.dispose(); }, [geometry, light]);
  useFrame((_, delta) => {
    light.strong.value += ((run.leaving() ? 1.1 : 0) - light.strong.value) * Math.min(1, worldDelta(delta) * 2.5);
    if (mesh.current) mesh.current.visible = light.strong.value > 0.01;
  });
  return <mesh ref={mesh} geometry={geometry} material={light} position={[BEAM.x, -1, BEAM.z]} scale={[BEAM.r, 26, BEAM.r]} renderOrder={5} visible={false} />;
}

/** The heart: a coal the size of a door that hangs in the middle, until someone touches it. */
function Heart({ run }: RunProps) {
  const root = useRef<THREE.Group>(null), core = useRef<THREE.Mesh>(null), shell = useRef<THREE.Group>(null), lamp = useRef<Light | null>(null), size = useRef(0);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#FFFFFF', toneMapped: false, fog: false }), []);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame((_, delta) => {
    if (!root.current || !core.current || !shell.current) return;
    const now = worldNow(), on = run.record().run ? 0 : 1;
    size.current += (on - size.current) * Math.min(1, worldDelta(delta) * (on ? 2.5 : 9));
    root.current.visible = size.current > 0.02;
    root.current.position.y = 1.75 + Math.sin(now / 900) * 0.14;
    const beat = 1 + 0.09 * Math.max(0, Math.sin(now / 260)) ** 6 + 0.06 * Math.max(0, Math.sin(now / 260 + 0.9)) ** 6;
    root.current.scale.setScalar(size.current);
    core.current.scale.setScalar(0.62 * beat);
    mat.color.setRGB(3.4, 2.1, 0.7).multiplyScalar(0.7 + (beat - 1) * 7);
    shell.current.rotation.y = now / 2600;
    shell.current.rotation.z = Math.sin(now / 1900) * 0.2;
    if (lamp.current) lamp.current.intensity = 16 * size.current * beat;
  });
  return (
    <group ref={root}>
      <mesh ref={core} material={mat}><icosahedronGeometry args={[1, 1]} /></mesh>
      <group ref={shell}>
        {Array.from({ length: 7 }, (_, i) => {
          const a = i * 2.4, y = 0.9 - (i / 6) * 1.8, r = Math.sqrt(Math.max(0.1, 1 - y * y));
          return <mesh key={i} geometry={blade()} material={surface('rock', STONE)} position={[Math.cos(a) * r * 0.86, y * 0.8, Math.sin(a) * r * 0.86]} rotation={[a, i, a * 0.7]} scale={[0.75, 0.72, 0.5]} castShadow receiveShadow />;
        })}
      </group>
      <mesh material={kit().halo} scale={3.6} position={[0, 0, 0]}><planeGeometry args={[1, 1]} /></mesh>
      <PooledLight ref={lamp} position={[0, 0.2, 0]} intensity={16} distance={14} color={GOLD} />
    </group>
  );
}

const EMBERS = 170;
/** Sparks that rise out of the cracks, more of them the hotter it burns. */
function Embers({ run }: RunProps) {
  const points = useRef<THREE.Points>(null);
  const [geometry, material, seeds] = useMemo(() => {
    const g = new THREE.BufferGeometry(), at = new Float32Array(EMBERS * 3), s = Array.from({ length: EMBERS }, (_, i) => ({ a: i * 2.399, r: 21 * Math.sqrt((i + 0.5) / EMBERS), k: (i * 0.618) % 1, v: 0.6 + ((i * 0.37) % 1) }));
    g.setAttribute('position', new THREE.BufferAttribute(at, 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 8, 0), 34);
    return [g, new THREE.PointsMaterial({ map: round(0), size: 0.17, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(2.6, 1.6, 0.5), toneMapped: false, fog: false }), s] as const;
  }, []);
  useEffect(() => () => { geometry.dispose(); material.map?.dispose(); material.dispose(); }, [geometry, material]);
  useFrame(() => {
    const now = worldNow() / 1000, p = geometry.getAttribute('position'), heat = heatOf(run, now * 1000);
    if (!points.current) return;
    for (let i = 0; i < EMBERS; i++) {
      const s = seeds[i], k = (s.k + now * 0.09 * s.v * (0.6 + 0.4 * Math.min(1.6, heat))) % 1, y = k * 15;
      p.setXYZ(i, Math.sin(s.a + k * 1.3) * s.r + Math.sin(now * 1.1 + i) * k * 1.4, y - 0.2, Math.cos(s.a + k * 1.3) * s.r + Math.cos(now * 0.9 + i * 2) * k * 1.4);
    }
    p.needsUpdate = true;
    material.opacity = Math.min(1, 0.45 + heat * 0.35);
  });
  return <points ref={points} geometry={geometry} material={material} />;
}

const STONE_W = 1.9, STONE_H = 2.85;
/** One that stands nearer to the eye than this is between it and the hero, and was a black wall over the whole picture. */
const IN_THE_EYE_M = 2.2;
/** A power's stone as it is written: its picture, its name, and what it would do to whoever takes it now. */
function writing(o: Offer, have: number, half: ReturnType<typeof pairOf>) {
  const { color } = BOONS[o.id], gold = isGold(o.id);
  return drawn(512, 768, (c) => {
    const back = c.createLinearGradient(0, 0, 0, 768);
    back.addColorStop(0, '#2A2226'); back.addColorStop(1, '#120D10');
    c.fillStyle = back; c.fillRect(0, 0, 512, 768);
    const halo = c.createRadialGradient(256, 230, 10, 256, 230, 250);
    halo.addColorStop(0, `${color}66`); halo.addColorStop(1, `${color}00`);
    c.fillStyle = halo; c.fillRect(0, 0, 512, 500);
    c.strokeStyle = color; c.lineWidth = gold ? 14 : 7; c.strokeRect(16, 16, 480, 736);
    if (gold) { c.lineWidth = 3; c.strokeRect(34, 34, 444, 700); }
    const shapes = shapesOf(o.id), size = shapes.length > 1 ? 190 : 250;
    shapes.forEach((d, i) => {
      c.save();
      c.translate(256 + (shapes.length > 1 ? (i - 0.5) * 215 : 0) - size / 2, 228 - size / 2);
      c.scale(size / 24, size / 24);
      c.fillStyle = color; c.shadowColor = color; c.shadowBlur = 26;
      c.fill(new Path2D(d), 'evenodd');
      c.restore();
    });
    c.textAlign = 'center';
    c.fillStyle = '#FFF6E6';
    let px = 74;
    // What is given for good is said as the bag will say it, at the tier it will have.
    const [name, does] = o.relic ? relicSays(t, o.relic, have + 1) : [t(`rift.boon.${o.id}`), t(...boonWords(o.id, have + 1))];
    do { c.font = `600 ${px}px Grenze, "XiaoWei Core", "XiaoWei Rest", "Songti SC", serif`; px -= 4; } while (c.measureText(name).width > 440 && px > 30);
    c.fillText(name, 256, 462);
    c.font = `600 ${FACE.px}px "Alegreya Sans", "PuHuiTi Core", "PuHuiTi Rest", "PingFang SC", "Microsoft YaHei", sans-serif`;
    c.fillStyle = '#FBEFDD';
    lines((w) => c.measureText(w).width, does, FACE.wide).slice(0, FACE.lines).forEach((line, i) => c.fillText(line, 256, 532 + i * 52));
    // Two that make a golden one say so on the stone itself: in small letters over the fight, a player of nine hundred hours of such games found it on her second day.
    if (half) {
      const words = t(half.near ? 'rift.whole' : 'rift.half', { a: t(`rift.boon.${half.with}`), b: t(`rift.boon.${half.into}`) }), tint = BOONS[half.into].color;
      if (half.near) { c.fillStyle = tint; c.fillRect(19, 672, 474, 77); c.lineWidth = 10; c.strokeStyle = tint; c.strokeRect(16, 16, 480, 736); }
      let size = half.near ? 48 : 38;
      do { c.font = `600 ${size}px Grenze, "XiaoWei Core", "XiaoWei Rest", "Songti SC", serif`; size -= 2; } while (c.measureText(words).width > 440 && size > 22);
      c.fillStyle = half.near ? '#2A1A05' : tint; c.fillText(words, 256, 724);
    }
    for (let i = 0; i < have; i++) { c.fillStyle = color; c.beginPath(); c.arc(256 + (i - (have - 1) / 2) * 34, 728, 9, 0, 7); c.fill(); }
  });
}

/** The stones that powers are chosen from, wherever one is held out: on the Rift, and on the Lantern Road (missions/lanterns/). */
interface Offering { offers(): readonly Offer[]; boons(): Boons | null; /** The one the player looks at. */ looked?(): Offer | null }
export function Powers({ run }: { run: Offering }) { return useShaped() ? <Offers run={run} /> : null; }
function Offers({ run }: { run: Offering }) {
  const [shown, setShown] = useState<readonly Offer[]>([]);
  useFrame(() => { const now = run.offers(); if (now !== shown) setShown(now); });
  return <>{shown.map((o, i) => <Stone key={`${o.id}:${o.x}`} o={o} i={i} run={run} half={o.relic ? null : pairOf(o.id, run.boons())} have={o.relic ? tiersOf(useGameStore.getState(), o.relic) : held(run.boons(), o.id)} />)}</>;
}
function Stone({ o, i, have, half, run }: { o: Offer; i: number; have: number; half: ReturnType<typeof pairOf>; run: Offering }) {
  const { camera } = useThree();
  const root = useRef<THREE.Group>(null), ring = useRef<THREE.Mesh>(null), born = useRef(worldNow()), seen = useRef(0);
  const [face, map, edge, slab] = useMemo(() => {
    const m = writing(o, have, half);
    return [new THREE.MeshBasicMaterial({ map: m, toneMapped: false, fog: false }), m, light(kit().ring, { color: BOONS[o.id].color }), new THREE.BoxGeometry(STONE_W + 0.16, STONE_H + 0.16, 0.2)] as const;
  }, [o, have]);
  useEffect(() => () => { face.dispose(); map.dispose(); edge.dispose(); slab.dispose(); }, [face, map, edge, slab]);
  useFrame((_, delta) => {
    if (!root.current || !ring.current) return;
    // The one looked at comes forward, the others step back into the dusk: it is the one the key takes.
    const eyed = run.looked?.(); seen.current += ((eyed ? (eyed === o ? 1 : -1) : 0) - seen.current) * Math.min(1, realDelta(delta) * 10);
    face.color.setScalar(1 + Math.min(0, seen.current) * 0.55);
    const now = worldNow(), k = Math.min(1, Math.max(0, (now - born.current - i * 110) / 480)), e = 1 - (1 - k) ** 3;
    root.current.position.set(o.x, o.y + 0.75 + STONE_H / 2 + (e - 1) * 3.4 + Math.sin(now / 700 + i) * 0.05, o.z);
    root.current.rotation.y = Math.atan2(camera.position.x - o.x, camera.position.z - o.z);
    root.current.scale.setScalar(1 + o.taking * 0.12 + seen.current * 0.07);
    root.current.visible = k > 0 && Math.hypot(camera.position.x - o.x, camera.position.z - o.z) > IN_THE_EYE_M;
    ring.current.position.set(o.x, o.y + 0.1, o.z);
    ring.current.scale.setScalar(2.5 + 0.2 * pulse(now, 900, i) - o.taking * 0.9);
    edge.opacity = e * (0.75 + o.taking + Math.max(0, seen.current) * 0.3);
  });
  return (
    <>
      <group ref={root}>
        <mesh geometry={slab} material={surface('rock', { color: '#C6C1B6', rough: 0.85 })} castShadow />
        <mesh material={face} position={[0, 0, 0.105]}><planeGeometry args={[STONE_W, STONE_H]} /></mesh>
      </group>
      <mesh ref={ring} material={edge} rotation={[-Math.PI / 2, 0, 0]} renderOrder={4}><planeGeometry args={[1, 1]} /></mesh>
    </>
  );
}

const VENTS = 6;
/** The ground about to split: a ring where it will, filling, and then fire out of it. */
function Vents({ run }: RunProps) {
  const rings = useRef<(THREE.Mesh | null)[]>([]), fills = useRef<(THREE.Mesh | null)[]>([]), fires = useRef<(THREE.Mesh | null)[]>([]);
  const [column, ring, fill] = useMemo(() => [shaft(VENT.r * 0.8, 7, 0.7), light(kit().ring, { color: '#FF5A1E' }), light(kit().halo.map, { color: '#FF5A1E' })] as const, []);
  useEffect(() => () => { column.dispose(); ring.dispose(); fill.dispose(); }, [column, ring, fill]);
  useFrame(() => {
    const vents = run.vents(), now = worldNow();
    ring.color.setRGB(2.6, 0.75, 0.2).multiplyScalar(0.8 + 0.5 * pulse(now, 480));
    fill.color.setRGB(2.4, 0.6, 0.15);
    kit().blast.color.setRGB(3, 1.4, 0.5);
    for (let i = 0; i < VENTS; i++) {
      const v = vents[i], r = rings.current[i], f = fills.current[i], b = fires.current[i];
      if (!r || !f || !b) continue;
      const left = v ? (v.at - now) / VENT.fuseMs : 0;
      r.visible = f.visible = !!v && left > 0;
      b.visible = !!v && left <= 0;
      if (!v) continue;
      const w = VENT.r * 2.15;
      r.position.set(v.x, v.y + 0.11, v.z); r.scale.setScalar(w);
      f.position.set(v.x, v.y + 0.12, v.z); f.scale.setScalar(w * Math.max(0.05, 1 - left) * 1.3);
      const out = Math.min(1, (now - v.at) / 620);
      b.position.set(v.x, v.y - 0.2, v.z); b.scale.set(1 - out * 0.45, 0.35 + 0.9 * Math.sin(Math.min(1, out * 1.6) * Math.PI * 0.62), 1 - out * 0.45);
      if (out >= 1) b.visible = false;
    }
  });
  const each = Array.from({ length: VENTS }, (_, i) => i);
  return (
    <>
      {each.map((i) => <mesh key={`r${i}`} ref={(m) => { rings.current[i] = m; }} material={ring} rotation={[-Math.PI / 2, 0, 0]} visible={false} renderOrder={4}><planeGeometry args={[1, 1]} /></mesh>)}
      {each.map((i) => <mesh key={`f${i}`} ref={(m) => { fills.current[i] = m; }} material={fill} rotation={[-Math.PI / 2, 0, 0]} visible={false} renderOrder={4}><planeGeometry args={[1, 1]} /></mesh>)}
      {each.map((i) => <mesh key={`b${i}`} ref={(m) => { fires.current[i] = m; }} geometry={column} material={kit().blast} visible={false} renderOrder={5} />)}
    </>
  );
}
