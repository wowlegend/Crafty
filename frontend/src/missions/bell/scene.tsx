// scene.tsx — what stands in the Sunken Bell beside its stone: the water, the bells and the stripes that say how high each
// calls it, the bars, the gate, the chests, the drowned lights and the wall that shows what sleeps under the island. All of
// it is drawn from the run (missions/bell/run.ts) and the plan's numbers; nothing here decides anything.
import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { attribute, uniform } from 'three/tsl';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { useFrame } from '@react-three/fiber';
import { RigidBody, CuboidCollider, CylinderCollider } from '@react-three/rapier';
import { ShutDoor } from '../ShutDoor.tsx';
import { useGameStore } from '../../store/useGameStore.jsx';
import { worldDelta, worldNow } from '../../game/worldClock.ts';
import type { Mob } from '../../ecs/entity.ts';
import { mobsQuery } from '../../ecs/world.ts';
import { PooledLight } from '../../render/lightPool.jsx';
import { BRONZE, Bell, Block, GILT, Glow, IRON, OAK, Post, Ring, Rock, glowing, type Look } from '../pieces.tsx';
import { loadCharacterModel, WARDEN_MODEL_URL } from '../../render/characterModels.ts';
import { RoomWater } from '../water.tsx';
import { Chest, GlowLamp, SEA_GLOW } from '../props.tsx';
import { siteYaw, toWorld } from '../sites.ts';
import { placeLandmark, removeLandmark } from '../../world/landmarkDesigns.ts';
import { FALLEN_KING } from './site.ts';
import { HallView } from '../halls/HallView.tsx';
import { ShutIn } from '../halls/ShutIn.tsx';
import { BELL_SOLIDS } from './hall.ts';
import { CHAIN_AT, MOUTH_SOLIDS } from './mouth.ts';
import { Burst } from '../Burst.tsx';
import { bellPlan, ARCH, BOWL_H, BARS, BELLS, CHAIN_M, GATE, GRATE, GREAT_BELL, HALL_Z, HIGH, MID, POWER_CHEST, TREASURE, WATER, WELL_FACE, type BellKey } from './plan.ts';
import { reef } from './reef.ts';
import { RISE, type BellRun } from './run.ts';
import { WARDEN } from './warden.ts';
import { wallLook, wallShape, washLook, washShape } from './wave.ts';
import { quake } from '../../arms/armsLight.ts';
import { makeWarmUp } from '../../render/warmUp.ts';
import { sanitize } from './rules.ts';

interface RunProps { run: BellRun }

const SLAB: Look = { kind: 'marble', color: '#8FC9BC' };
const TIDE_GLOW = ['#5AA9FF', '#3FE0C8', '#FFE08A'];

/** How far a struck bell swings, radians, `ms` after the blow. */
const swingOf = (ms: number, reach: number, slow = 1) => (ms > 0 && ms < 9000 ? reach * Math.sin((ms / 1000) * 5.2 * slow) * Math.exp(-(ms / 1000) * 0.9 * slow) : 0);

/** A tide bell on its bracket, with a stripe for each mark it calls the water to. */
function TideBell({ run, name, back }: RunProps & { name: BellKey; back: number }) {
  const swing = useRef<THREE.Group>(null);
  const { at, tide } = BELLS[name];
  useFrame(() => { if (swing.current) { swing.current.rotation.x = swingOf(worldNow() - run.rungAt(name), 0.55); } });
  return (
    <group position={[at.x, at.h, at.z]} rotation={[0, back, 0]}>
      <Block position={[0, 0.95, -0.35]} size={[0.22, 0.2, 1.1]} look={IRON} />
      <Block position={[0, 0.7, -0.84]} size={[0.5, 0.9, 0.14]} look={IRON} />
      <group ref={swing} position={[0, 0.85, 0]}>
        <group position={[0, -1.3, 0]}>
          <Bell height={1.2} radius={0.62} look={BRONZE} />
          {Array.from({ length: tide + 1 }, (_, i) => (
            <Ring key={i} r={0.515 - i * 0.032} thick={0.028} look={{ kind: 'metal', color: TIDE_GLOW[tide], glow: TIDE_GLOW[tide], glowing: 2.2 }} position={[0, 0.24 + i * 0.17, 0]} rotation={[Math.PI / 2, 0, 0]} />
          ))}
          <Rock position={[0, 0, 0]} scale={0.14} look={IRON} />
        </group>
      </group>
      <RigidBody type="fixed" colliders={false}><CylinderCollider args={[0.55, 0.42]} position={[0, 0.1, 0]} /></RigidBody>
    </group>
  );
}

let coral: MeshStandardNodeMaterial | null = null;
/** The reef on the great bell: its tips hold a light of their own. */
const reefLook = () => {
  if (coral) return coral;
  const own = attribute<'vec4'>('color', 'vec4');
  coral = new MeshStandardNodeMaterial({ roughness: 0.72 });
  coral.colorNode = own.rgb; coral.emissiveNode = own.rgb.mul(own.a.mul(0.9).add(0.12));
  return coral;
};

/** The Toll, as it comes out of its chest: a bell's tongue, ringed with light. */
const TONGUE = (
  <group>
    <Post r={0.07} r1={0.1} h={0.8} look={BRONZE} position={[0, 0.2, 0]} />
    <Rock seed={2} scale={0.34} look={GILT} position={[0, -0.28, 0]} />
    <Ring r={0.36} thick={0.03} look={{ ...GILT, glow: '#FFE2A0', glowing: 2 }} position={[0, -0.28, 0]} rotation={[Math.PI / 2, 0, 0]} />
  </group>
);
const STEEL: Look = { kind: 'metal', color: '#DDE6F0', rough: 0.2 };
const SWORD = (
  <group rotation={[0, 0, Math.PI]}>
    <Block size={[0.11, 0.95, 0.04]} look={STEEL} position={[0, -0.32, 0]} />
    <Block size={[0.46, 0.08, 0.1]} look={GILT} position={[0, 0.2, 0]} />
    <Post r={0.045} h={0.28} look={OAK} position={[0, 0.36, 0]} />
    <Rock seed={1} scale={0.12} look={GILT} position={[0, 0.53, 0]} />
  </group>
);
const SHED: Look = { kind: 'rock', color: '#FF8A73' }, SILT: Look = { kind: 'rock', color: '#6E6A52', rough: 1 };
const SEA_LIGHT = { face: -0.6, strength: 1.7, dry: true };
const RUNG: Look = { ...GILT, glow: '#FFB347', glowing: 0.9 };
function GreatBell({ run, tolled }: RunProps & { tolled: boolean }) {
  const swing = useRef<THREE.Group>(null);
  const { at, height, radius } = GREAT_BELL;
  useFrame(() => { if (swing.current) { swing.current.rotation.z = swingOf(worldNow() - run.rungAt('great'), run.record().tolled ? 0.2 : 0.02, 0.45); } });
  const top = 17 - at.h;
  return (
    <group position={[at.x, at.h, at.z]}>
      <group ref={swing} position={[0, top, 0]}>
        <group position={[0, height - top + 0.1, 0]}><HallView name="bellChain" water={SEA_LIGHT} /></group>
        <group position={[0, -top, 0]}>
          <HallView name="greatBell" water={SEA_LIGHT} />
          {!tolled && <mesh geometry={reef()} material={reefLook()} castShadow receiveShadow />}
          <Post r={0.1} h={3} look={IRON} position={[0, 1.6, 0]} />
          <Rock position={[0, 0.1, 0]} scale={0.5} look={IRON} />
        </group>
      </group>
      <RigidBody type="fixed" colliders={false}><CylinderCollider args={[height / 2, radius * 0.82]} position={[0, height / 2, 0]} /></RigidBody>
    </group>
  );
}

/** The gate of the sanctum: a slab with a bell cut in it, that sinks into the floor when the Warden falls. */
function Gate({ open }: { open: boolean }) {
  const slab = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (!slab.current) return;
    const to = open ? -(GATE.h[1] + 0.4) : 0;
    const step = worldDelta(delta) * 1.9;
    slab.current.position.y += Math.max(-step, Math.min(step, to - slab.current.position.y));
  });
  const x = (GATE.x[0] + GATE.x[1]) / 2, h = GATE.h[1];
  return (
    <group position={[x, 0, GATE.z]}>
      <group ref={slab}>
        <Block position={[0, h / 2, 0]} size={[3.1, h, 0.5]} look={SLAB} />
        {[0.12, h - 0.35].map((y) => <Block key={y} position={[0, y + 0.1, 0]} size={[3.14, 0.22, 0.58]} look={BRONZE} />)}
        <group position={[0, h * 0.28, 0.26]} scale={[1, 1, 0.2]}><Bell height={1.6} radius={0.8} look={RUNG} /></group>
      </group>
      {!open && <ShutDoor half={[1.55, h / 2, 0.25]} at={[0, h / 2, 0]} />}
    </group>
  );
}

function Bars() {
  const w = BARS.x[1] - BARS.x[0], h = BARS.h[1] - BARS.h[0];
  const cx = (BARS.x[0] + BARS.x[1]) / 2;
  return (
    <group position={[cx, BARS.h[0], BARS.z]}>
      {[-1.5, -0.5, 0.5, 1.5].map((x) => <Post key={x} r={0.065} h={h} look={BRONZE} position={[x, h / 2, 0]} />)}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[w / 2, (BARS.solid[1] - BARS.solid[0]) / 2, 0.1]} position={[0, (BARS.solid[0] + BARS.solid[1]) / 2 - BARS.h[0], 0]} />
      </RigidBody>
    </group>
  );
}

function Grate() {
  const cx = (GRATE.x[0] + GRATE.x[1]) / 2, cz = (GRATE.z[0] + GRATE.z[1]) / 2;
  return (
    <group position={[cx, GRATE.h, cz]}>
      {[-1, 0, 1].map((k) => <Block key={`x${k}`} position={[k, 0, 0]} size={[0.14, 0.14, 3]} look={BRONZE} />)}
      {[-1, 0, 1].map((k) => <Block key={`z${k}`} position={[0, 0, k]} size={[3, 0.14, 0.14]} look={BRONZE} />)}
      <RigidBody type="fixed" colliders={false}><CuboidCollider args={[1.5, 0.1, 1.5]} /></RigidBody>
    </group>
  );
}

/** The marks the water is called to, on the hall's walls: as many stripes as the bell that calls it there. */
function TideMarks() {
  const z = HALL_Z - 8.86;
  return [MID, HIGH].map((h, i) => (
    <group key={h} position={[0.5, h, z]}>
      {Array.from({ length: i + 2 }, (_, k) => (
        <mesh key={k} position={[0, 0.12 + k * 0.26, 0]} material={glowing(TIDE_GLOW[i + 1], 1.5)}>
          <boxGeometry args={[5, 0.09, 0.08]} />
        </mesh>
      ))}
    </group>
  ));
}

/** The island on the sanctum's wall, as steps of a hill, and its foot under the water. */
const HILL = [[3.7, 2.68], [3.0, 3.1], [2.3, 3.55], [1.5, 4.0], [0.8, 4.4]], FOOT = [[5.4, 2.1], [6.4, 1.6], [5.2, 1.1]];
const PANEL: Look = { kind: 'marble', color: '#3FB4C8', glow: '#1B7F98', glowing: 0.35 }, SAND: Look = { kind: 'marble', color: '#FFE2A0', glow: '#C98F3E', glowing: 0.3 }, DEEP: Look = { kind: 'marble', color: '#1F6F86' };

/** The sanctum's wall: an island on the sea, over it a light for each piece of the great ring (mend/arcs.ts), and an eye under the water. */
function Mural({ lit }: { lit: boolean }) {
  return (
    <group position={[0.5, 0, HALL_Z - 22.9]}>
      <Block position={[0, 3.1, -0.02]} size={[8.6, 5.4, 0.12]} look={PANEL} />
      {[0.42, 5.78].map((y) => <Block key={y} position={[0, y, 0.02]} size={[8.9, 0.2, 0.24]} look={GILT} />)}
      {[-4.35, 4.35].map((x) => <Block key={x} position={[x, 3.1, 0.02]} size={[0.2, 5.5, 0.24]} look={GILT} />)}
      <Block position={[0, 2.4, 0.09]} size={[8.4, 0.1, 0.12]} look={{ ...GILT, glow: SEA_GLOW, glowing: 0.8 }} />
      {HILL.map(([w, y]) => <Block key={y} position={[0, y, 0.09]} size={[w, 0.5, 0.2]} look={SAND} round={0.09} />)}
      {FOOT.map(([w, y]) => <Block key={y} position={[0, y, 0.07]} size={[w, 0.54, 0.16]} look={DEEP} round={0.07} />)}
      <group position={[1.5, 1.6, 0.17]} scale={[1, 0.42, 0.3]}><Glow size={0.62} color="#FFB347" intensity={lit ? 2.6 : 1.2} /></group>
      {[-3, -1.8, -0.6, 0.6, 1.8, 3].map((x, i) => (
        <group key={x} position={[x, 5.15 + 0.22 * Math.cos(x * 0.6), 0.08]} scale={[1, 1, 0.4]}>
          {i === 0 && lit ? <Glow size={0.4} color="#FFD98A" intensity={3} /> : <Rock seed={i} scale={0.19} look={DEEP} />}
          <Ring r={0.26} thick={0.035} look={GILT} />
        </group>
      ))}
      <PooledLight position={[0, 4.6, 2.4]} intensity={4} distance={11} color="#FFE2B0" />
    </group>
  );
}

/** The Warden's wave as it runs out over the floor, with the ground that breaks under its stamp to warn of it. Drawn in the world, not the site's frame. */
function Rings({ run }: RunProps) {
  const kit = useMemo(() => {
    const root = new THREE.Group(), behind = uniform(0.6), crack = quake();
    const one = (shape: THREE.BufferGeometry, look: THREE.Material) => { const m = new THREE.Mesh(shape, look); m.renderOrder = 4; m.frustumCulled = false; root.add(m); return m; };
    crack.look.color.set('#FF6A3A').multiplyScalar(1.5);
    return { root, behind, warn: one(crack.shape, crack.look), look: crack.look, wash: one(washShape(), washLook(behind)), wall: one(wallShape(), wallLook()), ready: makeWarmUp() };
  }, []);
  useEffect(() => () => { for (const m of [kit.warn, kit.wash, kit.wall]) { m.geometry.dispose(); m.material.dispose(); } }, [kit]);
  useFrame(({ camera }) => {
    const t = worldNow(), w = run.wave(), { warn, wash, wall, behind, look } = kit;
    let told: Mob | null = null;
    for (const e of mobsQuery.entities) if (e.warden && e.warnAt && e.health > 0) told = e;
    const g = told?.warnAt ? Math.min(1, (t - told.warnAt) / WARDEN.stampWarnMs) : 0;
    wall.visible = wash.visible = !!w;
    warn.visible = !!told;
    if (w) {
      const r = Math.max(0.1, w.r), low = Math.min(1, r / 1.5, Math.max(0, (WARDEN.waveReach - r) / 2.5 + 0.2));
      wall.position.set(w.x, w.y, w.z); wall.scale.set(r, 1.15 * low, r);
      wash.position.set(w.x, w.y + 0.05, w.z); wash.scale.set(r * 0.945, 1, r * 0.945); // its edge is under the wall's foot
      behind.value = Math.min(1, 3.4 / r);
    }
    if (told) { const r = 1.2 + 2.2 * g; warn.position.set(told.position.x, (run.site()?.floor ?? 0) + 0.08, told.position.z); warn.scale.set(r, 1, r); look.opacity = 0.55 + 0.45 * g; }
    // Too small to see, until their programs are built: the first wave ran unseen.
    if (kit.ready()) for (const m of [warn, wash, wall]) if (!m.visible) { m.visible = true; m.position.copy(camera.position); m.scale.setScalar(1e-4); }
  });
  return <primitive object={kit.root} />;
}

/** The way in, to be known from afar: a bell cut over its arch, sea lamps by the steps and light down the stair. */
function WayIn({ shut }: { shut: boolean }) {
  return (
    <>
      <group position={[ARCH.x, ARCH.h - 0.75, ARCH.z + 0.06]} scale={[1, 1, 0.35]}><Bell height={1.3} radius={0.66} look={RUNG} /></group>
      <Block position={[ARCH.x, ARCH.h - 1.02, ARCH.z + 0.06]} size={[3.6, 0.2, 0.3]} look={GILT} />
      <GlowLamp at={[-2.9, BOWL_H, 3.4]} lamp={4} />
      <GlowLamp at={[3.9, BOWL_H, 3.4]} />
      {shut && <PooledLight position={[ARCH.x, BOWL_H + 0.6, ARCH.z + 0.9]} intensity={3.4} distance={7} color={SEA_GLOW} />}
      <GlowLamp at={[1.5, BOWL_H - 6, -3.6]} lamp={5} />
      <GlowLamp at={[-0.6, BOWL_H - 10, -7.6]} lamp={5} />
    </>
  );
}

/** What is seen from the way there: the tower's great arch, and the head of the king whose hall this was. */
export function BellFar({ run }: RunProps) {
  const site = run.site();
  useEffect(() => {
    if (!site) return;
    placeLandmark({ key: 'bell-king', kind: 'king', ...toWorld(site, FALLEN_KING.x, FALLEN_KING.z), yaw: siteYaw(site) });
    return () => removeLandmark('bell-king');
  }, [site]);
  if (!site) return null;
  return (
    <group name="landmark-bell" position={[site.x, site.floor, site.z]} rotation={[0, siteYaw(site), 0]}>
      <HallView name="bellMouth" water={SEA_LIGHT} casts />
      <TornChain />
    </group>
  );
}
/** The chain the great bell tore from, still under the arch: the wind stirs it. */
function TornChain() {
  const hung = useRef<THREE.Group>(null);
  useFrame(({ clock }) => { const t = clock.elapsedTime; hung.current?.rotation.set(0.035 * Math.sin(t * 0.9) + 0.015 * Math.sin(t * 2.3), 0, 0.03 * Math.sin(t * 0.7 + 1)); });
  return <group ref={hung} position={[...CHAIN_AT]}><group position={[0, -CHAIN_M, 0]}><HallView name="bellChain" water={SEA_LIGHT} casts /></group></group>;
}

export function BellScene({ run }: RunProps) {
  const site = run.site();
  // The guardian's body, fetched before it rises.
  useEffect(() => { loadCharacterModel(WARDEN_MODEL_URL); }, []);
  // The record re-renders the few things that open; the water and the bells move on the frame.
  const raw = useGameStore((s) => s.missions?.bell);
  const r = useMemo(() => sanitize(raw), [raw]);
  useFrame((_, delta) => {
    const body = useGameStore.getState().playerRigidBodyRef?.current;
    const p = body?.translation?.();
    run.frame(worldDelta(delta), p ? { x: p.x, y: p.y - 0.9, z: p.z } : null);
  });
  const face = run.face;
  useFrame(() => { SEA_LIGHT.face = (site?.floor ?? 0) + face(); SEA_LIGHT.dry = face() < 0.2; });
  const west = () => (face() > MID ? Math.min(face(), MID + 3.6) : null);
  const joined = () => (run.dug() ? face() : null);
  if (!site) return null;
  return (
    <>
      <group position={[site.x, site.floor, site.z]} rotation={[0, siteYaw(site), 0]}>
        <HallView name="bell" water={SEA_LIGHT} />
        <ShutIn sight="bellSight" plan={bellPlan()} site={site} />
        <RigidBody type="fixed" colliders={false}>{BELL_SOLIDS.map(([half, at, turn], i) => <CuboidCollider key={i} args={[...half]} position={[...at]} rotation={[0, turn, 0]} />)}{MOUTH_SOLIDS.map(([half, at, turn], i) => <CuboidCollider key={`mouth${i}`} args={[...half]} position={[...at]} rotation={[...turn]} />)}</RigidBody>
        <RoomWater box={WATER.hall} faceAt={face} />
        <RoomWater box={WATER.west} faceAt={west} floor={MID} />
        <RoomWater box={WATER.shaft} faceAt={joined} />
        <RoomWater box={WATER.shelf} faceAt={joined} floor={HIGH} />
        <RoomWater box={WATER.well} faceAt={() => WELL_FACE} />
        <TideBell run={run} name="mid" back={Math.PI} />
        <TideBell run={run} name="high" back={Math.PI / 2} />
        <TideBell run={run} name="low" back={0} />
        <GreatBell run={run} tolled={r.tolled} />
        <TideMarks />
        <WayIn shut={!r.seen} />
        <Burst when={() => run.fx.shed} n={46} ring={2.4} up={7} out={5} size={0.62} secs={2.6} look={SHED} position={[GREAT_BELL.at.x, GREAT_BELL.at.h + 2, GREAT_BELL.at.z]} />
        <Burst when={() => run.fx.rise} n={70} ring={1.5} up={9} out={4.6} size={0.62} secs={1.9} look={SILT} position={[RISE.x, 0, RISE.z]} />
        <Bars />
        <Gate open={r.warden} />
        {!r.done && <Grate />}
        <Chest at={POWER_CHEST} yaw={-Math.PI / 2} open={r.power} glow="#FFE2A0" prize={TONGUE} />
        <Chest at={TREASURE} open={r.done} glow="#FFD98A" prize={SWORD} />
        <Mural lit={r.done} />
        <GlowLamp at={[2.6, HIGH, HALL_Z + 8.2]} lamp={7} />
        <GlowLamp at={[-6.4, 0, HALL_Z + 2]} lamp={7} />
        <GlowLamp at={[6.4, 0, HALL_Z - 5.4]} lamp={7} />
        <GlowLamp at={[-8.4, MID, HALL_Z + 2.4]} />
        <GlowLamp at={[-12.8, MID, HALL_Z + 3.6]} lamp={6} />
        <GlowLamp at={[-16.4, MID, HALL_Z - 11.4]} lamp={5} color={TIDE_GLOW[0]} />
        <GlowLamp at={[14.4, 0, HALL_Z + 1.4]} lamp={5} />
        <GlowLamp at={[-4.3, 0, HALL_Z - 13.8]} lamp={6} />
        <GlowLamp at={[5.3, 0, HALL_Z - 13.8]} />
      </group>
      <Rings run={run} />
    </>
  );
}
