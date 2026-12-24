// scene.tsx — the giant as it is seen. GiantFar is its body, drawn wherever it can be seen from, on the pose the physics
// holds, and near it what stops and carries a player; GiantScene is everything the fight throws about.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { useGameStore } from '../../store/useGameStore';
import { worldDelta, worldNow } from '../../game/worldClock.ts';
import { skyFrameRef } from '../../render/mood.js';
import { stepCarriers } from '../../game/movingGround.ts';
import { preloadEnding, showEnding } from '../../ui/ending/ending.ts';
import { Chest } from '../props.jsx';
import { Jewel } from './treasure.tsx';
import { bringGiant, loadGiantBody, type GiantBody, type LimbName } from './body.ts';
import { ALL_CRYSTALS } from './rules.ts';
import { BARNACLES } from './plan.ts';
import type { GiantRun } from './run.ts';
import { GiantFx } from './fx.tsx';
import { CELL, fightSheet, onCell, paintAhead } from './fxArt.ts';

interface RunProps { run: GiantRun }
/** How far off its body is fetched and drawn, metres: the whole of the sea it lies in. */
const SEEN_M = 900;
/** How near it is solid. */
const SOLID_M = 170;
/** The camera takes up this much of the way to the player's body each frame (player/view.ts): what they ride does the same, or it trembles under them. */
const FOLLOW = 0.85;
const CROWN = [0, 1, 2, 3] as const;

let body: Promise<GiantBody> | null = null;
/** The map that leads here is found, so its body is brought ahead: three megabytes that no other visit pays for (vite.config.js MET), and who
 *  sails without a line meets it all the same. */
let brought = false;
function bringAhead() {
  if (brought || useGameStore.getState().missions?.maps?.seen !== true) return;
  brought = true;
  bringGiant().catch(() => { setTimeout(() => { brought = false; }, 60_000); });
}
/** Its pictures and its shapes are some hundred megabytes, more than all the rest of its sea: whoever has sailed away or gone home gives them back. */
function letGo() {
  void body?.then((g) => g.dispose(), () => {});
  body = null;
}

export function GiantFar({ run }: RunProps) {
  const [near, setNear] = useState(false), [close, setClose] = useState(false);
  const wait = useRef(0), painting = useRef(false);
  useEffect(() => { run.onWin(() => showEnding()); return () => run.onWin(null); }, [run]);
  useFrame(({ camera }) => {
    if (painting.current) painting.current = !paintAhead();
    if (wait.current-- > 0) return;
    wait.current = 30;
    bringAhead();
    const s = run.site();
    const d = s ? Math.hypot(camera.position.x - s.x, camera.position.z - s.z) : Infinity;
    if (d < SEEN_M + 300 && !near) painting.current = true;
    if (d < SEEN_M) setNear(true); else if (d > SEEN_M + 80) { if (near) setNear(false); else letGo(); }
    if (d < SOLID_M) setClose(true); else if (d > SOLID_M + 40) setClose(false);
  });
  return near ? <><Body run={run} />{close && <Ground run={run} />}</> : null;
}

/** What stops and carries a player: up wherever they are near it, whichever mission has them (the map's X is on its crown). */
function Ground({ run }: RunProps) {
  const { world, rapier } = useRapier();
  useEffect(() => run.attach(world as never, rapier as never), [run, world, rapier]);
  // The player's loop moves what they stand on; where it returned early (dead, a panel up), this does.
  useFrame((state, delta) => { stepCarriers(state.clock.elapsedTime, worldDelta(delta)); });
  return null;
}

function Body({ run }: RunProps) {
  const [giant, setGiant] = useState<GiantBody | null>(null), [tries, setTries] = useState(0);
  useEffect(() => {
    let on = true, again = 0;
    const asked = body ??= loadGiantBody();
    asked.then((g) => { if (on) setGiant(g); }, () => { if (body === asked) body = null; if (on) again = window.setTimeout(() => setTries((n) => n + 1), 4000); });
    return () => { on = false; clearTimeout(again); };
  }, [tries]);
  const tmp = useMemo(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3(), fresh: true }), []);
  const limbs = useMemo(() => (giant ? (Object.keys(giant.limbs) as LimbName[]).map((n) => [n, giant.limbs[n]] as const) : []), [giant]);
  const top = useRef<THREE.Group>(null);
  useFrame(({ camera }, delta) => {
    if (!giant) return;
    if (!run.attached()) run.step(worldDelta(delta));
    const s = run.site();
    if (!s) return;
    const { root } = giant, { pose, rig } = run, f = run.fight(), t = worldNow() / 1000, sec = run.into();
    // Where the physics has it: the pose its last step left, which is where a rider stands.
    const at = run.colliders()?.shell.collider(0);
    if (at) { const p = at.translation(), q = at.rotation(); tmp.p.set(p.x, p.y, p.z); tmp.q.set(q.x, q.y, q.z, q.w); }
    else { rig.body.decompose(tmp.p, tmp.q, tmp.s); tmp.p.x += s.x; tmp.p.y += s.floor; tmp.p.z += s.z; }
    const k = tmp.fresh || root.position.distanceTo(tmp.p) > 12 ? 1 : FOLLOW;
    tmp.fresh = false;
    root.position.lerp(tmp.p, k); root.quaternion.slerp(tmp.q, k);
    for (const [n, bone] of limbs) { bone.matrix.copy(rig.limbs[n]); bone.matrixWorldNeedsUpdate = true; }

    const r = run.record(), blink = Math.sin(t * 0.7) > 0.985 ? 0.1 : 1;
    giant.eyes(pose.eyes * blink, pose.heat, pose.look, f?.act === 'swat' ? 0.5 : f?.act === 'volley' ? 0.3 : -0.1);
    giant.mouth(pose.mouth * 0.9 + (f ? 0.08 + 0.07 * Math.sin(t * 9) : 0));
    giant.crown(pose.crown);
    const broken = run.broken(), beam = f?.act === 'beam' || f?.act === 'storm';
    for (const i of CROWN) {
      const next = i === broken, bare = next && !!f && f.crust <= 0;
      const pulse = 1 + 0.25 * Math.sin(t * (bare ? 6 : 2) + i);
      giant.crystal(i, i < broken ? 'broken' : bare ? 'bare' : 'crusted', !f ? 0.35 : next ? pulse * (bare ? 1.5 : 1.1) + (beam ? Math.min(1, sec) : 0) + (bare ? 2.4 * run.jolt() : 0) : 0.6);
    }
    for (let i = 0; i < BARNACLES.length; i++) giant.barnacle(i, f && !f.buds[i] ? 'vent' : run.swell[i] ? 'open' : 'shut');
    giant.tier(run.tier());
    // Asleep in peace it is mended whole; woken for a rematch, only as far as this fight has got.
    giant.gold.run(f ? f.crystal : r.done ? ALL_CRYSTALS : broken, worldDelta(delta));
    giant.gold.light(skyFrameRef.current, camera.position.distanceTo(root.position), t);
    if (top.current) { top.current.position.copy(root.position); top.current.quaternion.copy(root.quaternion); }
  });
  useEffect(() => () => { giant?.root.removeFromParent(); }, [giant]);
  if (!giant) return null;
  return (
    <>
      <primitive object={giant.root} dispose={null} />
      <group ref={top}><Treasure run={run} /></group>
    </>
  );
}

const TREASURE = <Jewel />;
/** The chest on its crown while it sleeps, and in the hollow of its shell once it is won. */
function Treasure({ run }: RunProps) {
  const group = useRef<THREE.Group>(null), mark = useRef<THREE.Group>(null);
  const open = useGameStore((s) => (s.missions?.giant as { open?: boolean } | undefined)?.open === true);
  // Lifted out while its crown is still open round whoever took it, and shut on top again once that has closed.
  const [lifted, setLifted] = useState(false), [painted, setPainted] = useState(false);
  const taken = useRef(0), stroke = useMemo(() => onCell(new THREE.PlaneGeometry(0.78, 4.3), CELL.paint), []);
  useFrame((_, delta) => {
    if (!group.current || !mark.current) return;
    const f = run.fight(), dt = worldDelta(delta), out = !open && run.hollow(), won = open || out || (f?.crystal ?? 0) > 3, c = won ? { x: 0, y: 14.72, z: 0 } : run.chestAt();
    // As the giant stirs its treasure sinks out of reach.
    const sink = f && !won ? Math.min(1, taken.current + dt * 0.55) : 0;
    taken.current = sink;
    group.current.position.set(c.x, c.y - sink * 2.2, c.z);
    const mapped = run.mapped(); // the map's own X is there (missions/maps/scene.tsx)
    group.current.visible = sink < 1 && !mapped;
    mark.current.visible = !f && !won && !mapped;
    if (out !== lifted) setLifted(out);
    if (!painted && paintAhead()) setPainted(true);
  });
  return (
    <>
      <group ref={group}><Chest at={{ x: 0, h: 0, z: 0 }} yaw={Math.PI / 2} open={lifted} glow="#FFD36B" prize={TREASURE} /></group>
      <group ref={mark} position={[3.1, 16.25, 0]}>
        {painted && [0.78, -0.72].map((a, i) => (
          <mesh key={a} geometry={stroke} rotation={[-Math.PI / 2, 0, a]} position={[0, 0.06 + i * 0.012, 0]} receiveShadow>
            <meshStandardMaterial map={fightSheet()} color="#D93421" roughness={0.85} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-2 - i} />
          </mesh>
        ))}
      </group>
    </>
  );
}

export function GiantScene({ run }: RunProps) {
  const awake = useGameStore((s) => !!s.giantFight);
  useEffect(() => { if (awake && !run.record().done) preloadEnding(); }, [awake, run]);
  return <GiantFx run={run} />;
}
