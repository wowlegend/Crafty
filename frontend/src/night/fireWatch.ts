// fireWatch.ts: the moment the last fire goes out, and the moment a shrine's light brings it back (night/bringLight.ts), as everyone in the world sees and hears
// them: the voice, the sparks, and the words over the fight (night/lords/hud.tsx reads `fireSays`).
import { Vector3 } from 'three';
import type { StoreApi } from 'zustand';
import type { on as listen } from '../game/eventBus.ts';
import type { GameState } from '../store/gameState.ts';
import type { Point } from '../types/place.ts';
import type { show as showPicture } from '../arms/armsWorld.ts';
import { EVENTS } from '../game/eventBus.ts';
import { fireIsOut } from '../game/fireOut.ts';
import { HEARTH_BRAZIER, HEARTH_Y } from '../world/homeAnchor.ts';
import { WAVE_M } from './bringLight.ts';

/** What the screen says of the fire, since when in play time (game/clock.ts), and for how long. */
export const fireSays: { is: 'out' | 'home' | null; at: number } = { is: null, at: 0 };
export const FIRE_WORDS_MS = 5600;

/** Where a sound of the fire is heard: at the fire, or toward it from who is too far to hear it, for they are told all the same. */
export function heardAt(p: Point): [number, number, number] {
  const dx = HEARTH_BRAZIER.x - p.x, dz = HEARTH_BRAZIER.z - p.z, d = Math.hypot(dx, dz);
  return d < 26 ? [HEARTH_BRAZIER.x, HEARTH_Y + 1.5, HEARTH_BRAZIER.z] : [p.x + (dx / d) * 14, p.y + 1, p.z + (dz / d) * 14];
}

export interface WatchDeps extends Pick<StoreApi<GameState>, 'getState' | 'setState' | 'subscribe'> {
  on: typeof listen;
  me: () => Point;
  leads: () => boolean;
  playNow: () => number;
  show: typeof showPicture;
}

export function watchFire({ getState, setState, subscribe, on, me, leads, playNow, show }: WatchDeps) {
  const says = (is: 'out' | 'home') => { fireSays.is = is; fireSays.at = playNow(); };
  const at = () => new Vector3(HEARTH_BRAZIER.x, HEARTH_Y + 1.4, HEARTH_BRAZIER.z);
  const offs = [
    subscribe((s, was) => {
      if (s.worldLoadedAt !== was.worldLoadedAt || !s.gameStarted || !fireIsOut(s)) return;
      const dies = was.hearthFlame > 0, dusk = was.isDay && !s.isDay;
      if (!dies && !dusk) return;
      says('out');
      if (leads() && !s.isDay) setState({ fireOutOn: s.nightCount });
      if (!dies) return;
      s.playSpatialSound?.('fireDies', heardAt(me()), 1, 60, false);
      s.triggerGPUSparks?.(at(), '#7C8794', 70, 'fireball');
      s.triggerCameraShake?.(0.7);
    }),
    on(EVENTS.lightHome, () => {
      const s = getState();
      says('home');
      s.triggerBloomSpike?.(900);
      show('quake', 1500, { x: HEARTH_BRAZIER.x, y: HEARTH_Y + 0.15, z: HEARTH_BRAZIER.z, r: WAVE_M, color: '#FFC24A', seed: 0.4, told: true });
      s.triggerGPUSparks?.(at(), '#FFC24A', 160, 'fireball');
      s.playSpatialSound?.('ignite', heardAt(me()), 0.6, 60);
      s.playSpatialSound?.('dawnSwell', heardAt(me()), 1.15, 60, false);
      s.triggerCameraShake?.(1.2);
    }),
  ];
  return () => { for (const off of offs) off(); };
}
