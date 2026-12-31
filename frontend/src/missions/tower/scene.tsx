// scene.tsx — the Upside-Down Tower as it is drawn. There is one set of rooms and parts, stood in whichever copy of the tower
// the player is in (plan.ts); a turn moves it over in the same frame as the player, so nothing they see changes place. The
// outside is seen from far off and always stands in the copy that is found on its head.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { RigidBody, CuboidCollider, useRapier } from '@react-three/rapier';
import { useGameStore } from '../../store/useGameStore';
import { worldDelta, worldNow } from '../../game/worldClock.js';
import { WINDUP_MS } from '../../game/attackTelegraph.js';
import { PooledLight } from '../../render/lightPool.jsx';
import { siteYaw } from '../sites.ts';
import { LAMPS } from './inside.ts';
import { buildNext, builtSoFar, groupOf, letGo, models, type Models } from './models.ts';
import { sanitize, stoneHome } from './rules.ts';
import { SLABBACK, type TowerRun } from './run.ts';
import { STANDING, movingSolids } from './solids.ts';
import type { Solid } from './shapes.ts';
import { ShutDoor } from '../ShutDoor.tsx';
import { makeVeil } from './turn.ts';
import { ownFrame } from './roomLight.ts';
import { leaveCountryOut } from '../../render/country.ts';
import {
  COPIES, DOOR_Z, DOWN_H, FRONT, GATE, GLASSES, GREAT_GLASS, HATCHES, PLATE, ROOMS, TOP_N, TREASURE, roomAt, type Copy, type RoomName,
} from './plan.ts';
import { metresTo } from '../away.ts';
import { wrapAngle } from '../../utils/maths.ts';

interface RunProps { run: TowerRun }
type Request = { intensity: number };

const middle = ([a, b]: readonly [number, number]) => (a + b) / 2;
/** Where a copy stands in the site's frame: the tower's own frame as it is, or turned over. */
const POSE: Record<Copy, { y: number; roll: number }> = { up: { y: TOP_N, roll: Math.PI }, down: { y: -DOWN_H, roll: 0 } };
/** Where the outside is drawn from, where the rooms are built from, and from where on they are given back: no spot between the last two does both by turns. */
const FAR_M = 720, BUILD_M = 300, LEAVE_M = 400;


/** The tower from outside, wherever the player is; and the rest of it built piece by piece as they come near. */
export function TowerFar({ run }: RunProps) {
  const site = run.site()!;
  const [outside, setOutside] = useState<THREE.Group | null>(() => models().outside ?? null);
  const group = useRef<THREE.Group>(null), wait = useRef(0);
  useFrame(() => {
    const d = metresTo(run.site());
    if (group.current) {
      // From inside only the attic's hole and the open front door look out.
      const m = d < 40 ? run.mine() : null, room = m && roomAt(m.at);
      group.current.visible = d < FAR_M && !(m && (m.copy === 'down' || room === 'library' || room === 'works'));
    }
    if (++wait.current % 5) return;
    if (d > LEAVE_M && useGameStore.getState().missionHere !== run.id) letGo();
    if (d > FAR_M) return;
    if (!outside) { buildNext('outside'); setOutside(models().outside ?? null); return; }
    if (d < BUILD_M) buildNext();
  });
  if (!outside) return null;
  return (
    <group ref={group} position={[site.x, site.floor, site.z]} rotation={[0, siteYaw(site), 0]}>
      <group position={[0, POSE.up.y, 0]} rotation={[0, 0, POSE.up.roll]}><primitive object={outside} /></group>
    </group>
  );
}

const Box = ({ solid: { half, at, turnY = 0 } }: { solid: Solid }) => <CuboidCollider args={[half[0], half[1], half[2]]} position={[at[0], at[1], at[2]]} rotation={[0, turnY, 0]} />;

/** What stops a body, in both copies. */
export const Solids = React.memo(function Solids({ run }: RunProps) {
  const raw = useGameStore((s) => s.missions?.tower);
  const story = useMemo(() => sanitize(raw), [raw]);
  // The hall's bars close behind whoever wakes its tortoise, which no record says; and they are there from the first, for whoever left the game on them.
  const [barred, setBarred] = useState(() => run.shut('works'));
  useFrame(() => { const now = run.shut('works'); if (now !== barred) setBarred(now); });
  return COPIES.map((copy) => (
    <group key={copy} position={[0, POSE[copy].y, 0]} rotation={[0, 0, POSE[copy].roll]}>
      <RigidBody type="fixed" colliders={false}>{STANDING[copy].map((s, i) => <Box key={i} solid={s} />)}</RigidBody>
      {Object.entries(movingSolids(story, copy, (h) => (h === 'works' ? barred : !story.library))).map(([name, [stands, box]]) => {
        if (!stands) return null;
        const key = `${name}:${box.at.join()}`;
        return name === 'stone' ? <RigidBody key={key} type="fixed" colliders={false}><Box solid={box} /></RigidBody> : <ShutDoor key={key} {...box} />;
      })}
    </group>
  ));
});

/** Stand each part in its place in the tower's own frame, once it is built. */
function stand(root: THREE.Group, m: Models) {
  const put = (part: { group: THREE.Group } | THREE.Group | undefined, x = 0, y = 0, z = 0, flip = false) => {
    if (!part) return;
    const g = groupOf(part);
    if (g.parent === root) return;
    g.position.set(x, y, z);
    if (flip) g.rotation.z = Math.PI;
    root.add(g);
  };
  put(m.up); put(m.down); put(m.rails); put(m.thorns);
  put(m.great, GREAT_GLASS.x, ROOMS.attic.n[0], GREAT_GLASS.z);
  m.glasses?.forEach((g, i) => put(g, GLASSES[i].x, GLASSES[i].n, GLASSES[i].z, GLASSES[i].up < 0));
  put(m.plate, PLATE.x, PLATE.n, PLATE.z, true);
  for (const h of ['library', 'works'] as const) put(m[h], middle(HATCHES[h].x), middle(HATCHES[h].n), middle(HATCHES[h].z));
  put(m.stone);
  put(m.gate, GATE.x, GATE.n, GATE.z);
  put(m.door, middle(FRONT.x), FRONT.n[0], DOOR_Z);
  put(m.chest, TREASURE.x, TREASURE.n, TREASURE.z);
}

const toward = (v: number, to: number, step: number) => v + Math.max(-step, Math.min(step, to - v));
const HUNG_M = ROOMS.hall.n[1] - 2.64; // from the old floor to where its shell meets the new one

/** The tortoise, drawn on the mob that fights: what it does is read off the mob's own fields. */
function useTortoise(run: TowerRun) {
  const v = useRef({ over: 0, rise: 0, asleep: 1, strike: 1, windup: 0, dead: 0, gait: 0, fellAt: -Infinity, landed: true, side: 1, x: 0, z: 0, yaw: 0, speed: 0, id: 0, crusted: true });
  return (t: number, dt: number) => {
    const model = models().tortoise, e = run.body();
    if (!model) return;
    model.group.visible = model.shade.visible = !!e;
    if (!e) return;
    const s = v.current, store = useGameStore.getState();
    if (e.id !== s.id) Object.assign(s, { id: e.id, over: 0, rise: 0, dead: 0, asleep: e.missionAsleep ? 1 : 0, x: e.position.x, z: e.position.z, yaw: e.rotation, crusted: true, landed: true });
    if (!e.crusted && s.crusted && !e.dyingUntil) {
      // Thrown: it hangs from the old floor by its feet for a moment, then comes down on its shell.
      Object.assign(s, { over: 1, rise: 0, fellAt: t, landed: false, x: e.position.x, z: e.position.z, yaw: e.rotation });
      const m = store.playerPosition as { x: number; z: number };
      s.side = (m.x - e.position.x) * Math.cos(e.rotation) - (m.z - e.position.z) * Math.sin(e.rotation) >= 0 ? 1 : -1;
    }
    s.crusted = !!e.crusted;
    if (e.crusted && s.over > 0) {
      s.rise = Math.min(1, s.rise + (dt * 1000) / SLABBACK.riseMs);
      if (s.rise >= 1) { s.over = 0; s.rise = 0; }
    }
    const k = Math.min(1, dt * 9), dx = (e.position.x - s.x) * k, dz = (e.position.z - s.z) * k;
    s.x += dx; s.z += dz;
    const moved = s.over ? 0 : Math.hypot(dx, dz);
    s.gait += moved;
    s.speed += ((dt > 0 ? moved / dt : 0) - s.speed) * Math.min(1, dt * 8);
    s.yaw += wrapAngle(e.rotation - s.yaw) * Math.min(1, dt * 6);
    s.asleep = toward(s.asleep, e.missionAsleep ? 1 : 0, dt * 0.9);
    const until = e.windupUntil ?? 0;
    if (until > t) { s.windup = Math.min(1, 1 - (until - t) / (e.windupMs || WINDUP_MS)); s.strike = 0; } else if (s.windup > 0) {
      s.strike = Math.min(1, s.strike + dt * 6);
      if (s.strike >= 1) { s.windup = 0; }
    } else s.strike = toward(s.strike, 0, dt * 5);
    s.dead = toward(s.dead, e.dyingUntil ? 1 : 0, dt * 1.4);
    const fall = Math.max(0, (t - s.fellAt - 120) / 1000), up = s.over && !s.landed ? Math.max(0, HUNG_M - 13 * fall * fall) : 0;
    if (!s.landed && up === 0) { s.landed = true; store.playSpatialSound?.('stoneLand', [s.x, e.position.y, s.z], 0.8, 60); store.triggerCameraShake(1.8); }
    model.group.position.set(s.x, e.position.y - 0.5 + up, s.z);
    model.group.rotation.y = s.yaw;
    model.shade.position.set(s.x, e.position.y - 0.5, s.z);
    model.shade.material.opacity = 0.75 * Math.max(0.15, 1 - up / 5);
    const hit = e.lastHit ? performance.now() - e.lastHit : Infinity;
    model.pose({ t: t / 1000, dt, speed: s.speed, gait: s.gait, side: s.side, windup: s.windup, strike: s.strike, asleep: s.asleep, hurt: hit < 260 ? Math.sin((hit / 260) * Math.PI) : 0, over: s.over, rise: s.rise, dead: s.dead });
  };
}

export function TowerScene({ run }: RunProps) {
  const site = run.site()!;
  const camera = useThree((s) => s.camera), canvas = useThree((s) => s.gl.domElement), scene = useThree((s) => s.scene);
  const { world } = useRapier();
  const root = useRef<THREE.Group>(null), free = useRef<THREE.Group>(null);
  const lamps = useRef<(Request | null)[]>([]), stood = useRef(0);
  const shown = useRef<Copy | null>(null), ease = useRef({ library: 0, works: 0, gate: 0, door: 0, chest: 0, plate: 0, press: 0 });
  const taken = useRef(run.record().done); // whoever comes back to the chest carries what was in it
  const veil = useMemo(() => makeVeil(canvas.parentElement), [canvas]);
  const tortoise = useTortoise(run);

  const show = useMemo(() => (copy: Copy) => {
    const g = root.current, m = models();
    if (!g) return;
    shown.current = copy;
    g.position.y = POSE[copy].y;
    g.rotation.z = POSE[copy].roll;
    if (m.up) m.up.visible = copy === 'up';
    if (m.down) m.down.visible = copy === 'down';
    g.updateMatrixWorld(true);
  }, []);
  useEffect(() => {
    run.stage(show);
    return () => { run.stage(null); veil.show(0, 0); camera.userData.rolling = false; };
  }, [run, show, veil, camera]);

  useEffect(() => () => leaveCountryOut(scene, false), [scene]);

  // Before the lights, the player and the picture (a negative priority leaves the drawing to the game).
  useFrame(() => {
    const v = run.before({ camera, world, body: useGameStore.getState().playerRigidBodyRef?.current ?? null });
    veil.show(v.full, v.edge);
  }, -1);

  useFrame((_, delta) => {
    if (!root.current || !free.current) return;
    const t = worldNow(), dt = worldDelta(delta), m = models(), r = run.record();
    buildNext();
    // Most were built on the way here, or stood in this scene's last life.
    if (stood.current !== builtSoFar()) { stood.current = builtSoFar(); stand(root.current, m); if (shown.current) show(shown.current); }
    const me = run.mine(), room = roomAt(me.at);
    if (me.copy !== shown.current) show(me.copy);
    ownFrame.value.copy(root.current.matrixWorld).invert();
    run.frame();
    // Its windows are leaded and nobody looks out of them. The country is seen through the attic's hole, and through the front door once that is open.
    leaveCountryOut(scene, me.copy === 'down' ? !!room : room === 'works' || (room === 'library' && me.at.n < 29) || (room === 'hall' && ease.current.door === 0), root.current.parent);
    LAMPS.forEach((l, i) => { const req = lamps.current[i]; if (req) req.intensity = l.room === room || (!room && l.room === 'attic') ? l.intensity : 0; });

    const ran = Math.min(1, (t - run.turnedAt()) / run.sandMs()), blow = run.struck();
    const glass = (part: NonNullable<Models['great']>, id: string, foot: 1 | -1, on: RoomName) => {
      part.group.visible = on === room || on === near;
      if (!part.group.visible) return;
      const since = blow.id === id ? (t - blow.at) / 420 : 1;
      part.set({ t: t / 1000, down: (me.copy === 'down') === (foot > 0) ? 1 : -1, run: ran, ready: ran >= 1 ? 1 : 0, struck: since < 1 ? 1 - since : 0 });
    };
    // Through a hatch the next room is in sight.
    const near: RoomName | null = room === 'attic' ? 'library' : room === 'library' ? (me.at.n > 29 ? 'attic' : 'works') : room === 'works' ? (me.at.n > 17 ? 'library' : 'hall') : room === 'hall' ? 'works' : 'attic';
    if (m.great) glass(m.great, 'great', 1, 'attic');
    m.glasses?.forEach((g, i) => glass(g, GLASSES[i].id, GLASSES[i].up, GLASSES[i].room));

    const e = ease.current, slow = dt * 0.45; // slowly enough to be seen going, once the film is on them
    e.library = toward(e.library, run.shut('library') ? 0 : 1, slow);
    e.works = toward(e.works, run.shut('works') ? 0 : 1, slow);
    e.gate = toward(e.gate, r.keeper ? 1 : 0, dt * 0.4);
    e.door = toward(e.door, r.done && me.copy === 'up' ? 1 : 0, dt * 0.5);
    e.chest = toward(e.chest, r.done ? 1 : 0, dt * 1.2);
    e.plate = toward(e.plate, r.library ? 1 : 0, dt * 4);
    const stone = run.stone();
    e.press = toward(e.press, stoneHome(r) && me.copy === 'down' && stone.fallen ? 1 : 0, dt * 5);
    m.library?.set({ open: e.library });
    m.works?.set({ open: e.works });
    m.gate?.set({ open: e.gate });
    m.door?.set({ open: e.door });
    m.chest?.set({ t: t / 1000, open: taken.current ? 1 : e.chest, glow: r.keeper ? 1 : 0.3, taken: taken.current });
    m.plate?.set({ t: t / 1000, pressed: e.plate });
    m.rails?.set({ t: t / 1000, pressed: e.press });
    if (m.stone) { m.stone.group.position.set(stone.x, stone.n, stone.z); m.stone.set({ t: t / 1000, lit: r.works ? 1 : 0.25 }); }

    if (m.tortoise && m.tortoise.group.parent !== free.current) { m.tortoise.group.visible = m.tortoise.shade.visible = false; free.current.add(m.tortoise.group, m.tortoise.shade); }
    if (m.ring && m.ring.group.parent !== free.current) free.current.add(m.ring.group);
    tortoise(t, dt);
    const w = run.wave();
    m.ring?.set(w ? { r: w.r, k: w.k } : { r: 0, k: 1 });
    if (w && m.ring) m.ring.group.position.set(w.x, w.y + 0.03, w.z);
  });

  return (
    <>
      <group position={[site.x, site.floor, site.z]} rotation={[0, siteYaw(site), 0]}>
        <group ref={root}>
          {LAMPS.map((l, i) => (
            <PooledLight key={i} ref={(q: Request | null) => { lamps.current[i] = q; }} position={[l.at[0], l.at[1], l.at[2]]} color={l.color} intensity={l.intensity} distance={l.reach} />
          ))}
        </group>
        <Solids run={run} />
      </group>
      <group ref={free} />
    </>
  );
}
