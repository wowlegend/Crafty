// FriendHounds.tsx: the storm hounds of a friend, as their own page tells of them (net/ways.ts): what carries them (ride.ts), and the pup at their
// heels with its bites, its howl and its joy (petBrain.ts). What a bite does to a monster is theirs to say; here it is seen.
import { useMemo, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import { worldDelta, worldNow } from '../game/worldClock.ts';
import { maySound } from '../net/gentle.ts';
import { soon, turned, type Ways } from '../net/ways.ts';
import { Vector3 } from 'three';
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { HoundBody, type HoundAt } from './HoundBody.tsx';
import { AGES, type Stage } from './pup.ts';
import { MOUNTS, carries, type MountKind } from './mounts.ts';

const _deck = new Vector3();

interface Rider { x: number; y: number; z: number; alive: boolean; ways: Ways }
/** A pup further from its player than this is a word that makes no sense, and one that moved further at once was put there. */
const FAR_M = 80, JUMP_M = 12;
/** As far off as a friend's own body is drawn (net/ui/Friends.tsx). */
const SEEN_M = 170;

/** `seat`: what carries `f` and which way it heads. */
export default function FriendHounds({ f, seat }: { f: Rider; seat: Readonly<{ on: MountKind | null; heading: number }> }) {
  const [up, setUp] = useState<MountKind | null>(null), [stage, setStage] = useState<Stage | 0>(0);
  const pup = useMemo(() => ({ here: false, seen: false, sea: false, x: 0, y: 0, z: 0, yaw: 0, stamps: [0, 0, 0], mind: { lastAttackTime: 0, howlUntil: 0, happyUntil: 0, follows: true, pace: null as number | null } }), []);
  useFrame(({ camera }, delta) => {
    pup.seen = Math.hypot(f.x - camera.position.x, f.z - camera.position.z) < SEEN_M;
    if (seat.on && seat.on !== up && !carries(seat.on)) setUp(seat.on); // once ridden it stays at hand: they are up and down again in a moment
    const w = f.ways.pup, s = useGameStore.getState();
    const to = w && w.length >= 8 && w[0] >= 1 && w[0] <= 3 ? { x: w[1] / 100, y: w[2] / 100, z: w[3] / 100 } : null;
    // On the ship it is told where on her: she is a little elsewhere on every page.
    const sea = w?.[8] === 1, ship = sea ? GameMethods.ship : null, stands = to && (ship ? ship.onShip(to, _deck) : to);
    if (!w || !to || !stands || (sea && !ship) || Math.hypot(stands.x - f.x, stands.z - f.z) > FAR_M) { pup.here = false; return; }
    if (w[0] !== stage) setStage(w[0] as Stage);
    const dt = worldDelta(delta), k = !pup.here || pup.sea !== sea || Math.hypot(to.x - pup.x, to.y - pup.y, to.z - pup.z) > JUMP_M ? 1 : soon(dt);
    if (dt > 0) pup.mind.pace = sea ? (k === 1 ? 0 : (pup.mind.pace ?? 0) + ((Math.hypot(to.x - pup.x, to.z - pup.z) * k) / dt - (pup.mind.pace ?? 0)) * Math.min(1, dt * 12)) : null;
    pup.sea = sea;
    pup.x += (to.x - pup.x) * k; pup.y += (to.y - pup.y) * k; pup.z += (to.z - pup.z) * k;
    pup.yaw = turned(pup.yaw, w[4] / 100, k);
    const now = worldNow(), { mind, stamps } = pup, [bit, howled, glad] = stamps.map((was, i) => pup.here && w[5 + i] !== was);
    for (let i = 0; i < 3; i++) stamps[i] = w[5 + i];
    pup.here = true;
    const at = stands; // where it is heard
    if (bit) mind.lastAttackTime = now;
    if (howled) {
      mind.howlUntil = now + 900;
      if (maySound()) s.playSpatialSound?.('stormHowl', [at.x, at.y + 1, at.z], 1, 60);
      s.triggerGPUSparks?.({ x: at.x, y: at.y + 1.2, z: at.z }, '#8FD8FF', 40, 'lightning');
    }
    if (glad) {
      mind.happyUntil = now + 1600;
      if (maySound()) s.playSpatialSound?.('pupYip', [at.x, at.y + 0.5, at.z], 1.15 - w[0] * 0.15, 20);
      s.triggerGPUSparks?.({ x: at.x, y: at.y + 0.6, z: at.z }, '#FF9BC2', 24, 'arcane');
    }
  });
  const read = useMemo(() => {
    const at = {} as HoundAt, under = {} as HoundAt;
    return {
      pup: () => {
        const ship = pup.sea ? GameMethods.ship : null;
        if (!pup.here || !pup.seen || (pup.sea && !ship)) return null;
        const { x, y, z } = ship ? ship.onShip(pup, _deck) : pup;
        return Object.assign(at, { x, y, z, yaw: pup.yaw, on: ship?.turn ?? null });
      },
      // Their record holds the eye they would have on foot, so the feet of what they ride are where theirs would be.
      mount: () => (seat.on && !carries(seat.on) && pup.seen ? Object.assign(under, { x: f.x - Math.sin(seat.heading) * MOUNTS[seat.on].back, y: f.y - EYE_HEIGHT_M - 0.9, z: f.z - Math.cos(seat.heading) * MOUNTS[seat.on].back, yaw: seat.heading + Math.PI }) : null),
    };
  }, [f, pup, seat]);
  return <>{up && <HoundBody key={up} kind={up === 'pup' ? 'grown' : 'mother'} read={read.mount} />}{stage !== 0 && <HoundBody key="pet" kind={AGES[stage]} read={read.pup} mind={pup.mind} />}</>;
}
