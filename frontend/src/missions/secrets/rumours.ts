// rumours.ts: what the village has heard of. Its own stories told (tales.ts), whoever comes home by day hears of the nearest wonder they have not been to: a bay that knocks back,
// a light under the sea, a hill in the sky. The compass then holds it, as it holds a story, till they stand before it; there it speaks for itself.
import { me } from '../../net/players.ts';
import { useGameStore } from '../../store/useGameStore.tsx';
import { hasStood, wasPaid, withStood } from '../../travel/gear.ts';
import type { Flat } from '../../types/place.ts';
import { climateNoise, getClimateSeed, surfaceBlockUnderfoot } from '../../world/climate.ts';
import { bayOf } from '../../world/bayHere.ts';
import { BAY_SQUARE_M } from '../../world/frozenBays.ts';
import { GROTTO_SQUARE_M, grottoIn } from '../../world/grottos.ts';
import type { LandmarkKind } from '../../world/landmarkDesigns.ts';
import { iceInSea, waveHere } from '../../world/standingWaveHere.ts';
import { WRECK_SQUARE_M, wreckIn } from '../../world/wrecks.ts';
import { OPEN, type Shared } from './kind.ts';
import { statuesNear } from './statues.ts';
import type { Teller } from './tales.ts';

/** Who has heard of each, and it says which words are theirs (words.ts `rumour.*`). */
export const HEARD = { bay: 'healer', grotto: 'guide', wreck: 'guide', loft: 'merchant', whale: 'merchant', hotspring: 'healer', spirit: 'healer', skull: 'smith', gate: 'smith', icebound: 'guide' } as const satisfies Record<string, Teller>;
export type Rumour = keyof typeof HEARD;
interface Wonder extends Flat { kind: Rumour; key: string }
/** In the water: how large its squares are, and what lies in one. What it is called in what was paid (travel/gear.ts) is its kind and its key. */
const WET = {
  bay: [BAY_SQUARE_M, bayOf], grotto: [GROTTO_SQUARE_M, (i: number, j: number) => grottoIn(i, j, surfaceBlockUnderfoot, climateNoise(), iceInSea())],
  wreck: [WRECK_SQUARE_M, (i: number, j: number) => wreckIn(i, j, climateNoise(), iceInSea())],
} as const;
const STONE = ['loft', 'whale', 'hotspring', 'spirit', 'skull', 'gate'] as const satisfies readonly (Rumour & LandmarkKind)[];
const FAR_M = 1500, HOME_M = 45, THERE_M = 75;
/** The great wave, which there is one of, is found by a helper in its own time; and one is there as one stands before it. */
const wave = (): Wonder[] => { const w = waveHere(); return w ? [{ kind: 'icebound', key: 'wave', x: w.x, z: w.z }] : []; };
const WAVE_M = 150;
/** Between one and the next, ms of the world's clock. */
const AGAIN_MS = 5 * 60_000;

export function makeRumours({ found, say, away }: Shared, now: () => number) {
  let all: Wonder[] | null = null, todo: (() => Wonder[])[] = [], seed: number | string = NaN, on: Wonder | null = null, next = 0;
  /** Everything there is to hear of round the village, looked for a square a call: it takes milliseconds each. */
  function gather() {
    if (seed !== getClimateSeed()) {
      seed = getClimateSeed(); all = null;
      todo = [() => statuesNear({ x: 0, z: 0 }, FAR_M, STONE).map((s) => ({ kind: s.kind as Rumour, key: s.key, x: s.x, z: s.z }))];
      for (const kind of ['bay', 'grotto', 'wreck'] as const) {
        const [side, find] = WET[kind], r = Math.ceil(FAR_M / side);
        for (let i = -r; i < r; i++) for (let j = -r; j < r; j++) todo.push(() => { const it = find(i, j); return it ? [{ kind, key: it.key, x: it.x, z: it.z }] : []; });
      }
    }
    const look = todo.pop();
    if (look) { (all ??= []).push(...look()); return false; }
    return true;
  }
  const name = (w: Wonder) => `${w.kind} ${w.key}`;
  /** Solved, or stood before: what it wants of them it says there, and the village has others to tell of. */
  const known = (w: Wonder) => hasStood(useGameStore.getState().travelGear, getClimateSeed(), name(w)) || (w.kind in WET || w.kind === 'icebound' ? wasPaid(useGameStore.getState().travelGear, getClimateSeed(), name(w)) : found(w.key) >= OPEN);
  return {
    /** Where the one they are after is, and who told them. */
    leads: (): (Flat & { of: Teller; to: null }) | null => (on ? { x: on.x, z: on.z, of: HEARD[on.kind], to: null } : null),
    /** Four times a second; `quiet`: the village has nothing of more weight to say. */
    tick(quiet: boolean) {
      const p = me(), s = useGameStore.getState();
      if (on && away(p, on) < (on.kind === 'icebound' ? WAVE_M : THERE_M)) useGameStore.setState({ travelGear: withStood(s.travelGear, getClimateSeed(), name(on)) });
      if (on && known(on)) { on = null; next = now() + AGAIN_MS; }
      if (on || !quiet || now() < next || s.isDay === false || Math.hypot(p.x, p.z) > HOME_M || !gather()) return;
      const by = [...all!, ...wave()].filter((w) => Math.hypot(w.x, w.z) < FAR_M && !known(w)).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
      if (!by) { next = Infinity; return; }
      on = by;
      say(`rumour.${by.kind}`, { far: Math.round(Math.hypot(by.x - p.x, by.z - p.z) / 10) * 10 });
    },
    reset() { on = null; next = 0; seed = NaN; },
  };
}
