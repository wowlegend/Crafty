// deeds.ts: what it did in this step, seen and heard here, and landed on the player at this page.
import { Vector3 } from 'three';
import { DRAGON_HEARD_M, dragonVoice } from '../audio/dragonVoice.ts';
import { fightHurts } from '../fight/hurts.ts';
import { bossCombat } from '../game/bossCombat.ts';
import { DRAGON_GROWN } from '../game/dragonMoves.ts';
import type { DragonEvent, DragonMove } from '../game/dragonMoves.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Triple } from '../types/place.ts';
import { showMark } from './GroundMarks.tsx';
import { hurts } from './hurts.ts';
import { pourLava } from './Lava.tsx';
import { decalFor } from './marks.ts';
import type { Frame, Self } from './self.ts';
import { throwFireball } from './shots.tsx';
import { lavaAt } from './step.ts';

/** How far off its roar and its landing shake the camera: a friend may fight it across the map. */
export const FELT_M = 48;
// The damage sources a hit reports (attribution in the DEV console; store/hero.ts damagePlayer).
const STRIKE_SOURCE: Partial<Record<DragonMove, string>> = { bite: 'Shadow Dragon Bite', swoop: 'Shadow Dragon Dive', roar: 'Shadow Dragon Shockwave',
  diveBomb: 'Shadow Dragon Dive-Bomb', tailSweep: 'Shadow Dragon Tail', breath: 'Shadow Dragon Fire', charge: 'Shadow Dragon Charge' };

export function tellDeeds(d: Self, f: Frame) {
  const { x, y, z, yaw } = d.place, at: Triple = [x, y, z], s = useGameStore.getState();
  const felt = Math.hypot(f.camera.position.x - x, f.camera.position.z - z) < FELT_M;
  const shake = (weight: number) => { if (felt) s.triggerCameraShake?.(weight); };
  const slam = (rate: number) => s.playSpatialSound?.('slam', at, rate, DRAGON_HEARD_M);
  for (const ev of f.did.events) {
    const voice = dragonVoice(ev);
    if (voice) s.playSpatialSound?.(voice[0], at, voice[1], DRAGON_HEARD_M);
    if (ev.type === 'windup') showMark(d, decalFor(ev, bossCombat.position), ev.until, ev.until - f.now);
    else if (ev.type === 'strike') strike(d, ev, at);
    else if (ev.type === 'launch') {
      // From the mouth (where the dragon's own turn puts it) to the mark its windup showed, not to wherever the player has moved since.
      throwFireball(d, new Vector3(0, 1.2, 1.5).multiplyScalar(DRAGON_GROWN).applyEuler(f.group.rotation).add(new Vector3(x, y, z)), ev.at);
    } else if (ev.type === 'lava') {
      const [lx, ly, lz] = lavaAt(ev.at);
      pourLava(d, new Vector3(lx, ly + 0.05, lz));
    } else if (ev.type === 'barrage') {
      for (const m of ev.marks) d.rain.push({ at: m, due: f.now + m.afterMs });
    } else if (ev.type === 'fall') shake(0.8);
    else if (ev.type === 'crash') {
      shake(1.8);
      d.fire.burst(x + Math.sin(yaw) * 4, y + 0.5, z + Math.cos(yaw) * 4, 36, 9, 3.2, 0.9, 'dust', -4);
      slam(0.7);
    }
    // A dive-bomb lands and a roar happens whether or not either caught the player: the camera shakes (it dies away by itself), and the
    // ground breaks where they are (step.ts).
    if (ev.type === 'strike' || ev.type === 'whiff') {
      if (ev.move === 'diveBomb') shake(1.6);
      if (ev.move === 'roar' || ev.move === 'rage') shake(1.8);
    }
  }
  if (f.did.met === 'landed') {
    // Shot or dodged out of the sky: the ground it falls on knows it.
    shake(2);
    d.fire.burst(x, f.did.ground + 0.3, z, 56, 14, 3.6, 1.1, 'dust', -5);
    slam(0.6);
  }
}

function strike(d: Self, ev: Extract<DragonEvent, { type: 'strike' }>, at: Triple) {
  const s = useGameStore.getState();
  // The wind of its takeoff and of its rage throws and does not hurt; a blow of 0 handed on would take 1, the least any does.
  fightHurts.stood = false;
  if (ev.damage > 0) s.damagePlayer?.(hurts(ev.damage), STRIKE_SOURCE[ev.move], at, ev.move === 'breath' ? `breath ${d.lick = 1 - d.lick}` : undefined);
  if (ev.knockback && !fightHurts.stood) s.playerRigidBodyRef?.current?.applyImpulse(ev.knockback, true);
}
