// scene.jsx — what stands in the Sunken Bell beside its stone: the water, the bells and the stripes that say how high each
// calls it, the bars, the gate, the chests, the drowned lights and the wall that shows what sleeps under the island. All of
// it is drawn from the run (missions/bell/run.js) and the plan's numbers; nothing here decides anything.
import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { RigidBody, CuboidCollider, CylinderCollider } from '@react-three/rapier';
import { useGameStore } from '../../store/useGameStore';
import { worldDelta, worldNow } from '../../game/worldClock.js';
import { mobsQuery } from '../../ecs/world';
import { Cube, Emissive } from '../../render/mascots/voxelKit.jsx';
import { MobToonMaterial } from '../../render/MobToonMaterial';
import { Outlines } from '../../render/Outlines.jsx';
import { OUTLINE } from '../../render/characterStyle';
import { PooledLight } from '../../render/lightPool.jsx';
import { RoomWater } from '../water.jsx';
import { siteYaw } from '../sites.js';
import { BARS, BELLS, GATE, GRATE, GREAT_BELL, HALL_Z, HIGH, MID, POWER_CHEST, TREASURE, WATER, WELL_FACE } from './plan.js';
import { TOLL } from './run.js';
import { WARDEN } from './warden.js';
import { sanitize } from './rules.js';

const BRONZE = '#B9823C', VERDIGRIS = '#5FA58E', STONE = '#8FB0A4', CRUST = '#D0625C', TIP = '#F2A07A';
const TIDE_GLOW = ['#5AA9FF', '#3FE0C8', '#FFE08A'];
const SEA_GLOW = '#6FF2DC';

/** A bell's outline from lip to crown, for one a metre tall and one wide at the lip. */
const PROFILE = [[0.5, 0], [0.47, 0.06], [0.4, 0.2], [0.34, 0.42], [0.31, 0.62], [0.25, 0.8], [0.12, 0.92], [0.05, 1], [0, 1]].map(([x, y]) => new THREE.Vector2(x, y));

function BellShape({ height, radius, color, children }) {
  const geometry = useMemo(() => {
    const g = new THREE.LatheGeometry(PROFILE, 14);
    g.scale(radius * 2, height, radius * 2);
    g.computeVertexNormals();
    return g;
  }, [height, radius]);
  return (
    <mesh geometry={geometry} castShadow>
      <MobToonMaterial color={color} side={THREE.DoubleSide} />
      <Outlines thickness={OUTLINE.prop.thickness} color={OUTLINE.color} toneMapped={false} />
      {children}
    </mesh>
  );
}

/** How far a struck bell swings, radians, `ms` after the blow. */
const swingOf = (ms, reach, slow = 1) => (ms > 0 && ms < 9000 ? reach * Math.sin((ms / 1000) * 5.2 * slow) * Math.exp(-(ms / 1000) * 0.9 * slow) : 0);

/** A tide bell on its bracket, with a stripe for each mark it calls the water to. */
function TideBell({ run, name, back }) {
  const swing = useRef(null);
  const { at, tide } = BELLS[name];
  useFrame(() => { if (swing.current) swing.current.rotation.x = swingOf(worldNow() - run.rungAt(name), 0.55); });
  return (
    <group position={[at.x, at.h, at.z]} rotation={[0, back, 0]}>
      <Cube position={[0, 0.95, -0.35]} size={[0.22, 0.2, 1.1]} color={STONE} castShadow={false} />
      <group ref={swing} position={[0, 0.85, 0]}>
        <group position={[0, -1.3, 0]}>
          <BellShape height={1.2} radius={0.62} color={BRONZE} />
          {Array.from({ length: tide + 1 }, (_, i) => (
            <mesh key={i} position={[0, 0.2 + i * 0.17, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.5 - i * 0.045, 0.035, 6, 20]} />
              <meshStandardMaterial color={TIDE_GLOW[tide]} emissive={TIDE_GLOW[tide]} emissiveIntensity={2.2} toneMapped={false} />
            </mesh>
          ))}
          <Cube position={[0, -0.02, 0]} size={0.24} color="#5A3E20" outline={0} castShadow={false} />
        </group>
      </group>
    </group>
  );
}

/** Fixed knuckles of coral over a shape: [x, y, z, size], the same on every screen. */
const CLUMPS = [[1.9, 0.5, 0.6, 0.5], [-1.4, 0.9, 1.5, 0.62], [0.3, 0.3, -2.1, 0.55], [-2.0, 1.4, -0.4, 0.44], [1.3, 2.0, -1.2, 0.5], [0.8, 1.6, 1.6, 0.4], [-0.9, 2.6, -1.1, 0.46], [1.2, 3.1, 0.5, 0.36]];

function Clump({ at, size }) {
  return (
    <group position={at}>
      <mesh castShadow><icosahedronGeometry args={[size, 0]} /><MobToonMaterial color={CRUST} /></mesh>
      <mesh position={[size * 0.3, size * 0.6, size * 0.2]}><icosahedronGeometry args={[size * 0.45, 0]} /><MobToonMaterial color={TIP} /></mesh>
    </group>
  );
}

function GreatBell({ run, tolled }) {
  const swing = useRef(null);
  const { at, height, radius } = GREAT_BELL;
  useFrame(() => { if (swing.current) swing.current.rotation.z = swingOf(worldNow() - run.rungAt('great'), run.record().tolled ? 0.2 : 0.02, 0.45); });
  const top = 17 - at.h;
  return (
    <group position={[at.x, at.h, at.z]}>
      <group ref={swing} position={[0, top, 0]}>
        <Cube position={[0, -(top - height) / 2, 0]} size={[0.36, top - height, 0.36]} color="#4E4634" castShadow={false} />
        <group position={[0, -top, 0]}>
          <BellShape height={height} radius={radius} color={tolled ? BRONZE : VERDIGRIS} />
          {[0.18, 0.62].map((k) => (
            <mesh key={k} position={[0, height * k, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[radius * (k < 0.5 ? 0.86 : 0.66), 0.09, 6, 28]} />
              <meshStandardMaterial color="#FFD98A" emissive="#FFB347" emissiveIntensity={tolled ? 1.1 : 0.5} toneMapped={false} />
            </mesh>
          ))}
          {!tolled && CLUMPS.map(([x, y, z, s], i) => <Clump key={i} at={[x * 0.86, y, z * 0.86]} size={s} />)}
          <Cube position={[0, 0.1, 0]} size={[0.7, 0.9, 0.7]} color="#5A3E20" outline={0} castShadow={false} />
        </group>
      </group>
      <RigidBody type="fixed" colliders={false}><CylinderCollider args={[height / 2, radius * 0.82]} position={[0, height / 2, 0]} /></RigidBody>
    </group>
  );
}

/** A light that grew in the drowned hall: a knot of glowing bulbs on a stalk. Only some carry a lamp of the pool. */
function SeaLamp({ at, lamp = 0, color = SEA_GLOW }) {
  return (
    <group position={at}>
      <Cube position={[0, 0.22, 0]} size={[0.14, 0.44, 0.14]} color="#2E6E62" outline={0} castShadow={false} />
      <Emissive position={[0, 0.55, 0]} size={0.32} color={color} intensity={1.9} />
      <Emissive position={[0.2, 0.36, 0.08]} size={0.17} color={color} intensity={1.6} />
      <Emissive position={[-0.16, 0.3, -0.12]} size={0.14} color={color} intensity={1.6} />
      {lamp > 0 && <PooledLight position={[0, 1, 0]} intensity={lamp} distance={18} color={color} />}
    </group>
  );
}

function Chest({ at, yaw = 0, open, glow }) {
  return (
    <group position={[at.x, at.h + 0.4, at.z]} rotation={[0, yaw, 0]}>
      <Cube size={[1.3, 0.8, 0.95]} color="#7A5230" />
      <Cube position={[0, 0.02, 0.48]} size={[1.36, 0.14, 0.06]} color={BRONZE} outline={0} castShadow={false} />
      <group position={[0, 0.4, -0.47]} rotation={[open ? -1.9 : 0, 0, 0]}>
        <Cube position={[0, 0.17, 0.47]} size={[1.36, 0.34, 1.0]} color="#8E6238" />
        <Cube position={[0, 0.12, 0.99]} size={[0.26, 0.3, 0.08]} color={BRONZE} outline={0} castShadow={false} />
      </group>
      {!open && <Emissive position={[0, 1.15, 0]} size={0.2} color={glow} intensity={2.4} />}
      {!open && <PooledLight position={[0, 1.3, 0]} intensity={2.2} distance={9} color={glow} />}
    </group>
  );
}

/** The gate of the sanctum: a slab with a bell cut in it, that sinks into the floor when the Warden falls. */
function Gate({ open }) {
  const slab = useRef(null);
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
        <Cube position={[0, h / 2, 0]} size={[3.1, h, 0.5]} color="#6E8E84" />
        <mesh position={[0, h * 0.42, 0.27]} scale={[0.95, 0.95, 0.12]}>
          <latheGeometry args={[PROFILE.map((v) => new THREE.Vector2(v.x * 1.5, v.y * 1.5)), 12]} />
          <meshStandardMaterial color="#FFD98A" emissive="#FFB347" emissiveIntensity={1.1} toneMapped={false} />
        </mesh>
      </group>
      {!open && <RigidBody type="fixed" colliders={false}><CuboidCollider args={[1.55, h / 2, 0.25]} position={[0, h / 2, 0]} /></RigidBody>}
    </group>
  );
}

function Bars() {
  const w = BARS.x[1] - BARS.x[0], h = BARS.h[1] - BARS.h[0];
  const cx = (BARS.x[0] + BARS.x[1]) / 2;
  return (
    <group position={[cx, BARS.h[0], BARS.z]}>
      {[-1.5, -0.5, 0.5, 1.5].map((x) => <Cube key={x} position={[x, h / 2, 0]} size={[0.13, h, 0.13]} color="#7B6A3E" castShadow={false} />)}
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
      {[-1, 0, 1].map((k) => <Cube key={`x${k}`} position={[k, 0, 0]} size={[0.14, 0.14, 3]} color="#7B6A3E" castShadow={false} />)}
      {[-1, 0, 1].map((k) => <Cube key={`z${k}`} position={[0, 0, k]} size={[3, 0.14, 0.14]} color="#7B6A3E" castShadow={false} />)}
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
        <mesh key={k} position={[0, 0.12 + k * 0.26, 0]}>
          <boxGeometry args={[5, 0.09, 0.08]} />
          <meshStandardMaterial color={TIDE_GLOW[i + 1]} emissive={TIDE_GLOW[i + 1]} emissiveIntensity={1.5} toneMapped={false} />
        </mesh>
      ))}
    </group>
  ));
}

/** The sanctum's wall: an island on the sea, five lights over it, and an eye under the water. */
function Mural({ lit }) {
  const relief = '#6F9187', dark = '#4C6A66';
  return (
    <group position={[0.5, 0, HALL_Z - 22.9]}>
      <Cube position={[0, 3.1, -0.06]} size={[8.4, 5.2, 0.1]} color={dark} outline={0} castShadow={false} />
      <Cube position={[0, 2.5, 0.06]} size={[8, 0.12, 0.16]} color={SEA_GLOW} outline={0} castShadow={false} />
      {[[3.6, 0.5, 2.8], [2.7, 0.55, 3.3], [1.7, 0.6, 3.85], [0.8, 0.5, 4.35]].map(([w, h, y]) => <Cube key={y} position={[0, y, 0.08]} size={[w, h, 0.2]} color={relief} outline={0} castShadow={false} />)}
      {[[5.4, 0.5, 2.15], [6.4, 0.55, 1.65], [5.2, 0.5, 1.15]].map(([w, h, y]) => <Cube key={y} position={[0, y, 0.04]} size={[w, h, 0.12]} color="#3E5957" outline={0} castShadow={false} />)}
      <Emissive position={[1.5, 1.65, 0.16]} size={[0.62, 0.2, 0.1]} color="#FFB347" intensity={lit ? 2.6 : 1.2} />
      {[-3, -1.5, 0, 1.5, 3].map((x, i) => (
        <Emissive key={x} position={[x, 5.15 + 0.22 * Math.cos(x * 0.6), 0.12]} size={[0.34, 0.34, 0.12]} color={i === 0 && lit ? '#FFD98A' : '#33504E'} intensity={i === 0 && lit ? 3 : 0.15} />
      ))}
    </group>
  );
}

/** Rings that run out over the floor: the Toll's, and the Warden's wave with the glow that warns of it. Drawn in the
 *  world, not the site's frame. */
function Rings({ run }) {
  const toll = useRef(null), wave = useRef(null), warn = useRef(null);
  useFrame(() => {
    const t = worldNow();
    const show = (ref, on, x, y, z, r, opacity) => {
      if (!ref.current) return;
      ref.current.visible = on;
      if (!on) return;
      ref.current.position.set(x, y, z);
      ref.current.scale.set(r, 1, r);
      ref.current.material.opacity = opacity;
    };
    const f = run.fx.toll;
    const k = f ? (t - f.t) / 520 : 2;
    show(toll, k < 1, f?.x, (f?.y ?? 0) + 0.2, f?.z, 0.6 + TOLL.reach * Math.sqrt(k), 0.9 * (1 - k));
    const w = run.wave();
    show(wave, !!w, w?.x, (w?.y ?? 0) + 0.22, w?.z, Math.max(0.1, w?.r ?? 0), 0.95);
    let told = null;
    for (const e of mobsQuery.entities) if (e.warden && e.warnAt && e.health > 0) told = e;
    const g = told ? (t - told.warnAt) / WARDEN.stampWarnMs : 0;
    show(warn, !!told, told?.position.x, run.site().floor + 0.08, told?.position.z, 1.2 + 2.2 * g, 0.35 + 0.45 * g);
  });
  const ring = (ref, inner, color, h) => (
    <mesh ref={ref} visible={false} renderOrder={4}>
      <cylinderGeometry args={[1, inner, h, 48, 1, true]} />
      <meshBasicMaterial color={color} transparent opacity={0.8} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
    </mesh>
  );
  return <>{ring(toll, 0.9, '#FFE2A0', 0.5)}{ring(wave, 0.93, SEA_GLOW, 0.6)}{ring(warn, 0.75, '#FF6A4A', 0.06)}</>;
}

const SHELL = [[0, 2.25, -0.15, 0.62], [0.72, 1.85, 0, 0.5], [-0.72, 1.85, 0, 0.5], [0.45, 1.3, -0.62, 0.52], [-0.45, 1.35, -0.62, 0.5], [0, 1.6, 0.62, 0.4], [0.8, 1.0, 0.3, 0.34], [-0.8, 1.0, 0.3, 0.34], [0, 2.75, 0, 0.36]];

/** The Warden's crust, worn over the brute while it holds. */
function WardenCrust() {
  const group = useRef(null);
  useFrame(() => {
    if (!group.current) return;
    let e = null;
    for (const m of mobsQuery.entities) if (m.warden && m.health > 0 && !m.dyingUntil) e = m;
    const on = !!e?.crusted;
    group.current.visible = on;
    if (!on) return;
    group.current.position.copy(e.position);
    group.current.position.y -= 0.5;
    group.current.rotation.y = e.rotation || 0;
  });
  return <group ref={group} visible={false}>{SHELL.map(([x, y, z, s], i) => <Clump key={i} at={[x, y, z]} size={s} />)}</group>;
}

export function BellScene({ run }) {
  const site = run.site();
  // The record re-renders the few things that open; the water and the bells move on the frame.
  const raw = useGameStore((s) => s.missions?.bell);
  const r = useMemo(() => sanitize(raw), [raw]);
  useFrame((_, delta) => {
    const body = useGameStore.getState().playerRigidBodyRef?.current;
    const p = body?.translation?.();
    run.frame(worldDelta(delta), p ? { x: p.x, y: p.y - 0.9, z: p.z } : null);
  });
  const face = run.face;
  const west = () => (face() > MID ? Math.min(face(), MID + 3.6) : null);
  const joined = () => (run.dug() ? face() : null);
  return (
    <>
      <group position={[site.x, site.floor, site.z]} rotation={[0, siteYaw(site), 0]}>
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
        <Bars />
        <Gate open={r.warden} />
        {!r.done && <Grate />}
        <Chest at={POWER_CHEST} yaw={-Math.PI / 2} open={r.power} glow="#FFE2A0" />
        <Chest at={TREASURE} open={r.done} glow="#FFD98A" />
        <Mural lit={r.done} />
        <SeaLamp at={[2.6, HIGH, HALL_Z + 8.2]} lamp={7} />
        <SeaLamp at={[-6.4, 0, HALL_Z + 2]} lamp={7} />
        <SeaLamp at={[6.4, 0, HALL_Z - 5.4]} lamp={7} />
        <SeaLamp at={[-8.4, MID, HALL_Z + 2.4]} />
        <SeaLamp at={[-12.8, MID, HALL_Z + 3.6]} lamp={6} />
        <SeaLamp at={[-16.4, MID, HALL_Z - 11.4]} lamp={5} color={TIDE_GLOW[0]} />
        <SeaLamp at={[14.4, 0, HALL_Z + 1.4]} lamp={5} />
        <SeaLamp at={[-4.3, 0, HALL_Z - 13.8]} lamp={6} />
        <SeaLamp at={[5.3, 0, HALL_Z - 13.8]} />
      </group>
      <Rings run={run} />
      <WardenCrust />
    </>
  );
}
