// WornDragon.tsx: the dragon a player has become: the Shadow Dragon's own body (dragon/Body.tsx), a young one, flown by whoever wears
// it. The player's own reads powers/form.ts, a friend's what their browser told.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { DRAGON_CLIP_S, type DragonPose } from '../../dragon/pose.ts';
import { dragonModel, loadDragonModel } from '../../dragon/model.ts';
import { worldDelta, worldNow } from '../../game/worldClock.ts';
import type { Point } from '../../types/place.ts';
import { WINGS } from '../form.ts';
import { breaths } from '../titan.ts';

/** What there is to know of it this frame: where its middle is, the way it looks (a camera's yaw), how fast it goes, and what its jaws do. */
export interface Flown { on: number; x: number; y: number; z: number; yaw: number; pitch?: number; vx: number; vy: number; vz: number; breathes: boolean; threwAt: number }

const EDGE = '#C89BFF';
const _v = new THREE.Vector3();
const wrap = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));
/** `mouth`: the player's own, which says where its jaws are. */
export function WornDragon({ read, mouth, onReady }: { read: () => Flown | null; mouth?: (at: Point | null) => void; onReady?: () => void }) {
  const [model, setModel] = useState(dragonModel);
  useEffect(() => { let on = true; if (!model) void loadDragonModel().then((m) => { if (on && m) setModel(m); }); return () => { on = false; }; }, [model]);
  const group = useRef<THREE.Group>(null), glow = useRef(null), head = useRef<THREE.Object3D | null>(null);
  const flown = useMemo(() => ({ now: null as Flown | null, yaw: NaN, pitch: 0, roll: 0, loop: 'hover' as DragonPose['loop'], since: 0 }), []);

  useFrame((_, frameDelta) => {
    const delta = worldDelta(frameDelta), g = group.current, f = read(), w = flown;
    w.now = f;
    if (!g) return;
    g.visible = !!f && f.on > 0.01;
    if (!f || !g.visible) { w.yaw = NaN; mouth?.(null); return; }
    const speed = Math.hypot(f.vx, f.vz), k = 1 - Math.exp(-delta * 7), to = f.yaw + Math.PI;
    if (Number.isNaN(w.yaw)) w.yaw = to;
    const turn = wrap(to - w.yaw);
    w.yaw += turn * k;
    w.roll += (Math.max(-0.7, Math.min(0.7, -turn * 1.5 + (f.vx * Math.cos(f.yaw) - f.vz * Math.sin(f.yaw)) * -0.028)) - w.roll) * k * 0.7;
    w.pitch += (Math.max(-0.6, Math.min(0.5, -Math.atan2(f.vy, Math.max(7, speed)) * 0.7)) - w.pitch) * k;
    g.position.set(f.x, f.y - 1.9 * WINGS, f.z); // the player's middle is its breast
    g.rotation.set(w.pitch, w.yaw, w.roll, 'YXZ');
    // It comes out of the player and goes back into them.
    g.scale.setScalar(WINGS * (0.25 + 0.75 * f.on));
    head.current ??= g.getObjectByName('head') ?? g.getObjectByName('jaw') ?? null;
    if (mouth && head.current) { g.updateMatrixWorld(true); head.current.getWorldPosition(_v); mouth({ x: _v.x, y: _v.y, z: _v.z }); }
    // The player's own is aimed by the powers; a friend's goes the way they look.
    if (!mouth && f.breathes && head.current) {
      g.updateMatrixWorld(true);
      const c = Math.cos(f.pitch ?? 0);
      breaths.push({ from: head.current.getWorldPosition(new THREE.Vector3()), dir: new THREE.Vector3(-Math.sin(f.yaw) * c, Math.sin(f.pitch ?? 0), -Math.cos(f.yaw) * c) });
    }
  });

  const poses = useMemo(() => (dt: number, out: DragonPose) => {
    const f = flown.now, now = worldNow();
    if (!f) return out;
    const speed = Math.hypot(f.vx, f.vz), want = f.vy > 2.5 ? 'flap' : speed > 6 ? (f.vy < -1.5 ? 'glide' : 'flap') : 'hover';
    flown.since = want === flown.loop ? 0 : flown.since + dt;
    if (flown.since > 0.15) { flown.loop = want; flown.since = 0; }
    out.loop = flown.loop; out.rate = flown.loop === 'flap' ? 1.25 : 1; out.held = null; out.t = 0;
    const threw = (now - f.threwAt) / 1000;
    if (f.breathes) { out.held = 'breath'; out.t = 5 / 24; } else if (threw >= 0 && threw < DRAGON_CLIP_S.breath) { out.held = 'breath'; out.t = threw; }
    return out;
  }, [flown]);

  if (!model) return null;
  const { gltf, Body: Drawn } = model;
  return (
    <group ref={group} visible={false} name="worn-dragon">
      <Drawn gltf={gltf} edgeColor={EDGE} bossPhase={0} glowIntensity={0.6} headMatRef={glow} holdRamp={0} poses={poses} own={!!mouth} onReady={onReady} />
    </group>
  );
}
