// feel.ts: what a blow does to the clock, the view and the ear. The systems that make the sounds and the sparks lend theirs as they mount.
import type { DamageKind } from '../GameMethods.ts';
import type { PlaySpatial } from '../audio/voiceNames.ts';
import { addShake, decayShake } from '../game/cameraShakeChannel.ts';
import { mayLight, type Whose } from '../game/flashes.ts';
import { stackHitstop } from '../game/hitstop.ts';
import { slowMoBlocksHitstop, slowMoLost } from '../game/slowMo.ts';
import type { Point, Triple } from '../types/place.ts';
import type { GetState, Published, SetState, Slice } from './gameState.ts';

/** The bloom sinks over its last so many ms (render/bloomIntensity.ts): raised again in them it would be another flash. */
const SINKS_MS = 80;
/** It comes up from the dark no oftener than this. A swell as long as the second of these is a great moment's, and comes late sooner than never. */
const LIT_APART_MS = 420, SWELL_MS = 300;
let litAt = -Infinity;

export interface FeelFields {
  /** A sound at a place in the world, muffled by the walls between (render/SpatialAudioController.jsx). */
  playSpatialSound: PlaySpatial | null;
  playAttackSounds: Published<(heavy: boolean) => void>;
  playHitSound: Published<() => void>;
  playDefeatSound: Published<() => void>;
  /** What flies from `at` (scatter/scatter.ts): sparks, or for an element its embers, its frost, its bolts or its motes. */
  triggerGPUSparks: Published<(at: Point, color: string | number, count?: number, kind?: DamageKind, dir?: Point | Triple | null, whose?: Whose) => void>;
}
export interface FeelTakes {
  /** `weight` 1 is a blow; (dirX, dirZ) is the way it throws the view. */
  triggerCameraShake: [weight?: number, dirX?: number, dirZ?: number];
  decayCameraShake: [seconds: number];
  triggerHitstop: [ms: number];
  triggerSlowMo: [at: number];
  triggerBloomSpike: [ms?: number];
}

export const feel = (set: SetState, get: GetState) => ({
  // While now is before `hitstopUntil` the world holds still (game/hitstop.ts worldTimeScale). `triggerHitstop` is the one writer: it stacks
  // a burst of hits and caps it, counted from `hitstopStart`. Every finished burst's span is banked as the next begins, so the world's clock
  // (game/worldClock.ts) is exact however the frames fall.
  hitstopUntil: 0,
  hitstopStart: 0,
  hitstopFrozenTotal: 0,
  triggerHitstop: (ms) => {
    const cur = get();
    // A freeze inside the killing blow's slow motion would cut it short; none is taken until the ramp ends.
    if (slowMoBlocksHitstop(performance.now(), cur.slowMoStart)) return;
    const next = stackHitstop({ until: cur.hitstopUntil, start: cur.hitstopStart }, performance.now(), ms);
    if (next.until !== cur.hitstopUntil || next.start !== cur.hitstopStart) {
      const banked = next.start !== cur.hitstopStart ? Math.max(0, cur.hitstopUntil - cur.hitstopStart) : 0;
      set({ hitstopUntil: next.until, hitstopStart: next.start, hitstopFrozenTotal: (cur.hitstopFrozenTotal || 0) + banked });
    }
  },
  // The killing blow's slow motion (game/slowMo.ts): when the one in force began, 0 for none, and the world time that every earlier one took.
  slowMoStart: 0,
  slowMoLostTotal: 0,
  triggerSlowMo: (at) => {
    const cur = get();
    set({ slowMoStart: at, slowMoLostTotal: (cur.slowMoLostTotal || 0) + slowMoLost(at, cur.slowMoStart) });
  },
  // The bloom rises until then and eases back.
  bloomSpikeUntil: 0,
  triggerBloomSpike: (ms = 80) => {
    const now = performance.now(), { bloomSpikeUntil } = get();
    if (bloomSpikeUntil - now < SINKS_MS) {
      const same = now < bloomSpikeUntil && now - litAt < SINKS_MS; // a greater one in the same moment
      if (!same && (now - litAt < LIT_APART_MS || !mayLight('great', now))) {
        if (ms >= SWELL_MS) setTimeout(() => get().triggerBloomSpike(ms), LIT_APART_MS / 4);
        return;
      }
      if (!same) litAt = now;
    }
    set({ bloomSpikeUntil: Math.max(bloomSpikeUntil, now + ms) });
  },
  // The shake itself is in game/cameraShakeChannel.ts and not here: it runs down every frame, and a write a frame would ask every reader of
  // the store whether it had changed.
  triggerCameraShake: (weight = 1.0, dirX, dirZ) => { addShake(weight, dirX, dirZ); },
  decayCameraShake: (dt) => { decayShake(dt); },

  // Null until the system that has each mounts.
  playSpatialSound: null, // render/SpatialAudioController.jsx
  playAttackSounds: null, // App.jsx: the swing and the hit sound of a melee attack
  playHitSound: null, // App.jsx
  playDefeatSound: null, // App.jsx
  triggerGPUSparks: null, // scatter/ScatterView.tsx
}) satisfies Slice;
