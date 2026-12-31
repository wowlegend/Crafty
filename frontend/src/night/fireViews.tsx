// fireViews.tsx: a shrine's light in the hand of who carries it home (night/bringLight.ts), and the colour that leaves the land round the village while its fire is out.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { fireIsOut } from '../game/fireOut.ts';
import { realDelta, worldNow } from '../game/worldClock.ts';
import { light, patch } from '../missions/glows.ts';
import { lookTold, useOwnLook } from '../game/looks.ts';
import { company } from '../net/company.ts';
import { me, players } from '../net/players.ts';
import { hearthFire } from '../render/fireColour.ts';
import { makeLightRequest, registerPooledLight } from '../render/lightPool.tsx';
import { fireLossRef } from '../render/mood.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { HEARTH_BRAZIER } from '../world/homeAnchor.ts';

/** The dark is whole this near the dead fire, and gone this much further out, metres. */
const DARK_M = 70, FADES_M = 70;

function Dark() {
  useEffect(() => () => { fireLossRef.current = 0; }, []);
  useFrame((_, dt) => {
    const s = useGameStore.getState(), p = me(), far = Math.hypot(p.x - HEARTH_BRAZIER.x, p.z - HEARTH_BRAZIER.z);
    const want = fireIsOut(s) && !s.isDay && s.gameStarted ? Math.min(1, Math.max(0, 1 - (far - DARK_M) / FADES_M)) : 0;
    const was = fireLossRef.current;
    if (was !== want) fireLossRef.current = Math.abs(want - was) < 0.004 ? want : was + (want - was) * Math.min(1, realDelta(dt) * (want > was ? 1.6 : 3.2));
  });
  return null;
}

const MOTES = 7;
const _look = new THREE.Vector3();
/** The light itself, wherever `at` puts it: a small sun, with sparks that fall behind it as it goes. A friend's is the same one (net/ui/FriendWays.tsx). */
export function HandLight({ at }: { at: (camera: THREE.Camera, out: THREE.Vector3) => void }) {
  const group = useRef<THREE.Group>(null), motes = useRef<(THREE.Mesh | null)[]>([]);
  const request = useRef(makeLightRequest()), trail = useRef(Array.from({ length: MOTES }, () => new THREE.Vector4(0, -999, 0, 0)));
  const [core, soft, white, gold, spark] = useMemo(() => [patch(1.2), patch(2.6), light('#FFF3D0', 1), light('#FFB43A', 0.62), light('#FFC24A', 0.9)] as const, []);
  useEffect(() => {
    request.current.color.set('#FFC670');
    const off = registerPooledLight(request.current);
    return () => { off(); for (const one of [core, soft, white, gold, spark]) one.dispose(); };
  }, [core, soft, white, gold, spark]);
  useFrame(({ camera }) => {
    const g = group.current;
    if (!g) return;
    const t = worldNow() / 1000;
    at(camera, g.position);
    g.position.y += Math.sin(t * 2.3) * 0.05;
    g.quaternion.copy(camera.quaternion);
    const beat = 1 + Math.sin(t * 9.1) * 0.05 + Math.sin(t * 5.3) * 0.06;
    g.scale.setScalar(beat);
    const r = request.current;
    r.anchor = g; r.intensity = 7 * beat; r.distance = 22; r.decay = 1.35;
    trail.current.forEach((m, i) => {
      const mesh = motes.current[i], age = t - m.w;
      if (age > 1.3 || age < 0) m.set(g.position.x, g.position.y, g.position.z, t - (age > 5 || age < 0 ? (i / MOTES) * 1.3 : 0));
      if (!mesh) return;
      const k = Math.min(1, (t - m.w) / 1.3);
      mesh.position.set(m.x + Math.sin(i * 2.4 + t) * 0.12 * k, m.y - k * 0.55, m.z + Math.cos(i * 1.7 + t) * 0.12 * k);
      mesh.quaternion.copy(camera.quaternion);
      mesh.scale.setScalar(0.085 * (1 - k));
    });
  });
  return (
    <>
      <group ref={group}>
        <mesh geometry={soft} material={gold} scale={0.8} renderOrder={6} />
        <mesh geometry={core} material={white} scale={0.17} renderOrder={7} />
      </group>
      {trail.current.map((_, i) => <mesh key={i} ref={(m) => { motes.current[i] = m; }} geometry={core} material={spark} renderOrder={6} />)}
    </>
  );
}

/** Over the player's own right hand, ahead of them and to the side, so that it is in the picture through their eyes too. */
function byMyHand(camera: THREE.Camera, out: THREE.Vector3) {
  const p = me(), d = camera.getWorldDirection(_look), flat = Math.hypot(d.x, d.z) || 1, fx = d.x / flat, fz = d.z / flat;
  out.set(p.x + fx * 0.75 - fz * 0.62, p.y + 0.02, p.z + fz * 0.75 + fx * 0.62);
}

/** The Hearth burns in the colour of whoever keeps it: the player whose world it is. */
function Keeper() {
  const heard = useRef({ dyes: '', n: 0 });
  useFrame(() => {
    if (company.role !== 'guest') { hearthFire.n = useOwnLook.getState().look.fire; return; }
    const keeper = players().find((p) => !p.self && p.id === 0);
    const dyes = keeper?.dyes ?? '';
    if (dyes !== heard.current.dyes) heard.current = { dyes, n: lookTold(dyes).fire };
    hearthFire.n = heard.current.n;
  });
  return null;
}

export function FireWorld() {
  const carried = useGameStore((s) => s.lightCarried);
  return <><Dark /><Keeper />{carried && <HandLight at={byMyHand} />}</>;
}
