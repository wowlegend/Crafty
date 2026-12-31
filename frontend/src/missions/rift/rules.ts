// rules.ts — the Ember Rift's record and its waves, pure. The record is the world's (missions/kit.ts): { heard, seen, best,
// run }. A run is { id, wave, phase }: `fight` until the wave has fallen, `rest` while everyone there picks a power.
import { readable, set, whole } from '../record.ts';

import { NOVICE, type Might } from '../../night/might.ts';
import { AFFIXES, rollTrait, type Affix, type Trait } from '../../game/traits.ts';

export interface Run { readonly id: number; readonly wave: number; readonly phase: 'fight' | 'rest' }
export interface RiftStory { readonly heard: boolean; readonly seen: boolean; readonly best: number; readonly run: Run | null }
export const FRESH: RiftStory = Object.freeze({ heard: false, seen: false, best: 0, run: null });

const MOST = 999;

/** A record from a save or a friend: anything may stand in it. */
export function sanitize(raw: { readonly [K in keyof RiftStory]?: unknown } | null | undefined): RiftStory {
  if (!readable(raw)) return FRESH;
  const r = raw.run as { id?: unknown; wave?: unknown; phase?: unknown } | null | undefined;
  const wave = whole(r?.wave, MOST), id = whole(r?.id, Number.MAX_SAFE_INTEGER);
  const best = whole(raw.best, MOST);
  return { heard: raw.heard === true || best > 0, seen: raw.seen === true || best > 0, best, run: wave && id ? { id, wave, phase: r?.phase === 'rest' ? 'rest' : 'fight' } : null };
}

export function step(s: RiftStory, event: string, arg?: unknown): RiftStory {
  switch (event) {
    case 'heard': return set(s, 'heard');
    case 'seen': return s.seen ? s : { ...s, heard: true, seen: true };
    case 'begin': return s.run || !whole(arg, Number.MAX_SAFE_INTEGER) ? s : { ...s, heard: true, seen: true, run: { id: arg as number, wave: 1, phase: 'fight' } };
    case 'clear': return s.run?.phase === 'fight' && s.run.wave === arg ? { ...s, best: Math.max(s.best, s.run.wave), run: { ...s.run, phase: 'rest' } } : s;
    case 'next': return s.run?.phase === 'rest' && s.run.wave === arg ? { ...s, run: { ...s.run, wave: Math.min(MOST, s.run.wave + 1), phase: 'fight' } } : s;
    case 'end': return s.run ? { ...s, run: null } : s;
    default: return s;
  }
}

/** One of a wave: its kind, and its rank among them. */
export interface Foe { readonly type: string; readonly elite?: 'ember' | 'captain'; readonly boss?: Giant }
export interface Wave { readonly foes: readonly Foe[]; readonly boss: boolean; /** The ground splits under whoever is there. */ readonly fire: boolean }

const some = (type: string, n: number, elite?: Foe['elite']): Foe[] => Array.from({ length: n }, () => (elite ? { type, elite } : { type }));
/** The giants that lead every fifth wave, in turn: how many times the size of their kind, what they have of health, and how near they come. */
export const GIANTS = Object.freeze([
  { type: 'emberhusk', size: 2.3, health: 620, speed: 0.95, stands: 3 }, { type: 'duskhound', size: 2.3, health: 520, speed: 1.05, stands: 4.3 },
  { type: 'moss_brute', size: 1.75, health: 760, speed: 1, stands: 3.4 }, { type: 'spider', size: 3, health: 560, speed: 1, stands: 3.8 },
]);
export type Giant = typeof GIANTS[number];

/** The first nine, each its own idea; past them the same ideas come round, thicker. */
const IDEAS: readonly ((k: number) => Foe[])[] = [
  (k) => [...some('skitterling', 5 + 3 * k), ...some('zombie', 2 + k)],
  (k) => [...some('zombie', 4 + 2 * k), ...some('spider', 3 + k)],
  (k) => [...some('duskhound', 6 + 2 * k), ...some('duskhound', k, 'ember')],
  (k) => [...some('skeleton', 3 + k), ...some('zombie', 5 + k), ...some('zombie', k, 'ember')],
  (k) => some('emberhusk', 4 + 2 * k),
  (k) => [...some('skitterling', 14 + 4 * k), ...some('spider', 2, 'ember')],
  (k) => [...some('moss_brute', 2 + k), ...some('skeleton', 4 + k)],
  (k) => [...some('emberhusk', 6 + 2 * k), ...some('emberhusk', 2 + k, 'ember')],
  (k) => [...some('duskhound', 7 + 2 * k), ...some('moss_brute', 1 + k, 'ember')],
  (k) => [...some('emberhusk', 4 + 2 * k), ...some('spider', 3 + k)],
];

export const isBossWave = (wave: number) => wave % 5 === 0;

/** Who comes in wave `wave`, for `players` of them, biggest last. */
export function waveOf(wave: number, players = 1): Wave {
  const round = Math.floor((wave - 1) / 10), boss = isBossWave(wave);
  const foes = [...IDEAS[(wave - 1) % 10](round)];
  for (const f of [...foes]) for (let i = 1; i < players; i++) if (i % 2 || !f.elite) foes.push(f);
  if (boss) for (let i = 0; i <= round; i++) { const g = GIANTS[(wave / 5 - 1 + i) % GIANTS.length]; foes.unshift({ type: g.type, boss: g }); }
  return { foes, boss, fire: wave >= 4 && wave % 2 === 0 };
}

/** What makes one of a wave its own fight (game/traits.ts): a new trait comes with every fourth wave, and past the first ten some wear a mark. By wave
 *  sixteen a boy of 14 had met the same five monsters over and over. Four rolls in 0..1. */
export function wearsOf(foe: Foe, wave: number, [a, b, c, d]: readonly [number, number, number, number]): { trait: Trait | null; affix: Affix | null } {
  if (foe.boss) return { trait: null, affix: null };
  const trait = foe.elite ? null : rollTrait(foe.type, Math.floor(wave / 4), a, b, Math.min(0.5, 0.16 + wave * 0.012));
  return { trait, affix: !trait && wave > 10 && c < Math.min(0.3, 0.08 + (wave - 10) * 0.015) ? AFFIXES[Math.min(AFFIXES.length - 1, Math.floor(d * AFFIXES.length))] : null };
}

/** What a wave's monsters are worth against the ones outside, for whoever is there (night/might.ts): nearly as strong as they are from the first wave, so that
 *  the powers they pick are what carries them past it. By level alone, a good hammer beat ten waves without a scratch and the eleventh by surprise. */
export function strengthOf(wave: number, { hit, hold }: Might = NOVICE): { health: number; damage: number; speed: number } {
  const w = wave - 1;
  return { health: hit ** 0.85 * 1.15 ** w, damage: 1.25 * hold ** 0.8 * 1.105 ** w, speed: Math.min(1.35, 1 + 0.012 * w) };
}

/** How many may stand at once, so the fight can be read and drawn. */
export const crowdOf = (wave: number, players = 1) => Math.min(20, 8 + Math.floor(wave / 2) + 3 * (players - 1));

/** The waves that hold a prize the first time this world reaches them: the next crate opened is at least that good (game/crates.ts). */
export const PRIZES: readonly (readonly [wave: number, rarity: 'legendary' | 'mythic'])[] = [[15, 'legendary'], [25, 'mythic'], [40, 'mythic']];
/** The first prize past the world's best, or null once all are won. */
export const nextPrize = (best: number) => PRIZES.find(([w]) => w > best) ?? null;

/** What clearing `wave` pays each player there; `first` when nobody in this world had cleared it before. */
export function payOf(wave: number, first: boolean): { coins: number; xp: number; crate: boolean; relic: boolean } {
  return {
    coins: 4 + wave + (first ? 5 : 0),
    xp: 15 + 6 * wave,
    crate: isBossWave(wave) || (first && wave === 3),
    relic: wave % 10 === 0 || (first && wave === 5),
  };
}
