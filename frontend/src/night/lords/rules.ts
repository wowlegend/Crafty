// rules.ts: the lords of the dark, pure. Each night ends with one: a great body, one to three natures and a name. A nature changes a
// rule of the fight and never only a number, and has at least two answers a player can find. Who comes is settled at the dawn before, by the
// world's seed, the night and how the player fought since the last one (`Tally`): a lord is made against what they lean on. One that
// wins comes back the next night with one nature more, twice at most.
//
// What a world keeps of them is a `Book`: who is coming, who has fallen, and the count so far. It is plain JSON, shared with friends and saved.
import type { DamageKind } from '../../GameMethods.ts';
import type { Depth } from '../../game/dark.ts';
import type { Might } from '../might.ts';

export const NATURES = ['unburnt', 'mirrored', 'stone', 'many', 'thirsting', 'tethered', 'digging', 'veiled', 'thieving', 'twice'] as const;
export type Nature = (typeof NATURES)[number];
export const isNature = (v: unknown): v is Nature => (NATURES as readonly unknown[]).includes(v);

/** The great bodies: how many times the size of their kind, how near they stop, how much they stand and how hard they hit against each other. */
export interface Body { readonly type: string; readonly size: number; readonly stands: number; readonly heft: number; readonly arm: number; readonly pace: number }
export const BODIES = Object.freeze({
  emberhusk: { type: 'emberhusk', size: 2.2, stands: 3, heft: 0.95, arm: 1, pace: 1 },
  duskhound: { type: 'duskhound', size: 2.3, stands: 4.2, heft: 0.85, arm: 0.95, pace: 1.05 },
  moss_brute: { type: 'moss_brute', size: 1.7, stands: 3.4, heft: 1.1, arm: 1.1, pace: 1.1 },
  spider: { type: 'spider', size: 2.8, stands: 3.7, heft: 0.9, arm: 0.95, pace: 1 },
  skeleton: { type: 'skeleton', size: 2.2, stands: 2.6, heft: 0.8, arm: 1, pace: 1 },
  calderox: { type: 'calderox', size: 1.9, stands: 3.9, heft: 1.05, arm: 1, pace: 1.05 },
  pyrehorn: { type: 'pyrehorn', size: 1.75, stands: 3.7, heft: 1, arm: 1, pace: 1.05 },
  geodolith: { type: 'geodolith', size: 1.7, stands: 3.7, heft: 1.15, arm: 1.05, pace: 0.95 },
  glacimane: { type: 'glacimane', size: 1.8, stands: 3.8, heft: 0.95, arm: 0.9, pace: 1.15 },
} satisfies Record<string, Body>);
export type BodyId = keyof typeof BODIES;
/** The bodies a nature is worn by, the likeliest first. */
const WORN_BY: Readonly<Record<Nature, readonly BodyId[]>> = {
  unburnt: ['calderox', 'emberhusk', 'pyrehorn'],
  mirrored: ['glacimane', 'geodolith', 'spider'],
  stone: ['geodolith', 'moss_brute', 'calderox'],
  many: ['spider', 'duskhound', 'glacimane'],
  thirsting: ['moss_brute', 'calderox', 'duskhound'],
  tethered: ['pyrehorn', 'glacimane', 'emberhusk'],
  digging: ['moss_brute', 'spider', 'geodolith'],
  veiled: ['duskhound', 'glacimane', 'spider'],
  thieving: ['emberhusk', 'pyrehorn', 'skeleton'],
  twice: ['skeleton', 'emberhusk', 'moss_brute'],
};

/** Two that spoil each other: both turn the same blow, both take the body away, or together they never end. */
const APART: readonly (readonly [Nature, Nature])[] = [
  ['mirrored', 'thieving'], ['mirrored', 'stone'], ['mirrored', 'unburnt'], ['thieving', 'unburnt'], ['digging', 'thirsting'], ['digging', 'veiled'], ['digging', 'tethered'],
  ['many', 'twice'], ['many', 'tethered'], ['many', 'digging'], ['many', 'stone'], ['thirsting', 'tethered'], ['veiled', 'many'], ['tethered', 'twice'],
];
export const together = (a: Nature, b: Nature) => a !== b && !APART.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
const fits = (n: Nature, among: readonly Nature[]) => among.every((o) => together(n, o));

/** What the player leaned on since the last dawn: hurts in light blows, dodges and kills counted, the rest in seconds. */
export const LEANS = ['fire', 'frost', 'storm', 'void', 'blade', 'great', 'friend', 'dodge', 'still', 'away', 'kills'] as const;
export type Lean = (typeof LEANS)[number];
export type Tally = Readonly<Partial<Record<Lean, number>>>;
/** Less than this, in light blows, says nothing about anybody. */
const TELLING = 25;
/** How much each nature answers what `tally` says, 0 to 1. */
export function answers(tally: Tally): Readonly<Record<Nature, number>> {
  const n = (k: Lean) => Math.max(0, tally[k] ?? 0), most = (v: number) => Math.min(1, v);
  const spells = n('fire') + n('frost') + n('storm') + n('void'), all = spells + n('blade') + n('great') + n('friend');
  const share = (v: number) => (all < TELLING ? 0 : v / all);
  return {
    unburnt: share(n('fire')),
    thieving: share(Math.max(n('frost'), n('storm'), n('void'))),
    mirrored: share(spells) * 0.7,
    stone: share(n('blade')) * 0.9,
    many: share(n('great')) * 1.1,
    tethered: share(n('friend')) * 1.6,
    veiled: most(n('dodge') / 45) * 0.8,
    digging: most(n('still') / 75) * 0.9,
    thirsting: most(n('away') / 50),
    twice: most(n('kills') / 70) * 0.7,
  };
}

/** One lord: `night` is the one it comes on, `saw` the nature it wears against what the player leans on. `beat`: how often it has won, and `how` it
 *  last did: the player fell to it, or the fire went out. */
export interface Lord { readonly night: number; readonly type: BodyId; readonly name: readonly [number, number]; readonly natures: readonly Nature[]; readonly saw: Nature | null; readonly beat: number; readonly how: 'fell' | 'fire' | null }
/** What stays of one that fell, on its stone by the Hearth. */
export interface Mark { readonly name: readonly [number, number]; readonly natures: readonly Nature[]; readonly night: number; readonly beat: number }
export interface Book { readonly coming: Lord | null; readonly marks: readonly Mark[]; readonly tally: Tally }
export const FRESH: Book = Object.freeze({ coming: null, marks: Object.freeze([]), tally: Object.freeze({}) });

/** How many words each half of a name is dealt from (words.ts). */
export const NAMES = Object.freeze([18, 18] as const);
/** The most a lord comes back, and stones that stand by the fire. */
export const MOST_BEATS = 2, MOST_MARKS = 24;
/** One nature until this night, and two from it on; and the most one ever has, by a step of the dark or by coming back. */
const TWO_FROM = 4, MOST_NATURES = 4;
/** For a first night: what a sword, a step aside or a splash of cold answers. */
const FIRST: readonly Nature[] = ['stone', 'digging', 'unburnt'];

function dice(seed: number, night: number) {
  let s = (((seed | 0) ^ Math.imul((night | 0) + 101, 0x9e3779b1)) >>> 0) % 2147483647 || 1;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}
function pick<T>(from: readonly T[], weigh: (v: T) => number, roll: number): T {
  let at = roll * from.reduce((n, v) => n + weigh(v), 0);
  for (const v of from) if ((at -= weigh(v)) < 0) return v;
  return from[from.length - 1];
}

const LEANT = 0.3;
/** Who comes on night `night` of the world of `seed`, made against `tally`; `before` are the natures and the bodies of late, the last one last. */
export function lordOf({ seed, night, tally = {}, before = [] }: { seed: number; night: number; tally?: Tally; before?: readonly Pick<Mark, 'natures'>[] }): Lord {
  const roll = dice(seed, night);
  for (let i = 0; i < 4; i++) roll();
  const leans = answers(tally), late = before.slice(-3).flatMap((b) => b.natures), many = night < TWO_FROM ? 1 : 2;
  const weigh = (n: Nature) => (0.3 + 3.2 * leans[n] ** 1.5) * (late.includes(n) ? 0.12 : 1);
  const natures: Nature[] = [];
  while (natures.length < many) {
    const open = (night <= 1 ? FIRST : NATURES).filter((n) => fits(n, natures) && !natures.includes(n));
    if (!open.length) break;
    natures.push(pick(open, weigh, roll()));
  }
  const bodies = WORN_BY[natures[0]], type = bodies[Math.min(bodies.length - 1, Math.floor(roll() ** 1.3 * bodies.length))];
  const name = [Math.floor(roll() * NAMES[0]), Math.floor(roll() * NAMES[1])] as const;
  return { night, type, name, natures, saw: natures.find((n) => leans[n] >= LEANT) ?? null, beat: 0, how: null };
}
/** `lord` as it comes on a night so deep that it has `more` natures: the same ones each time it is asked. */
export function deeper(lord: Lord, more: number, seed: number): Lord {
  const natures = [...lord.natures], roll = dice(seed, lord.night + 31_337);
  roll();
  for (let i = 0; i < more && natures.length < MOST_NATURES; i++) {
    const open = NATURES.filter((n) => !natures.includes(n) && fits(n, natures));
    if (!open.length) break;
    natures.push(pick(open, () => 1, roll()));
  }
  return natures.length > lord.natures.length ? { ...lord, natures } : lord;
}
/** `lord` won, `how`: the same one the night after, with one nature more against `tally`; null once it has come back as often as it may. */
export function returned(lord: Lord, how: 'fell' | 'fire', { seed, tally = {} }: { seed: number; tally?: Tally }): Lord | null {
  if (lord.beat >= MOST_BEATS) return null;
  const roll = dice(seed, lord.night + 7777 * (lord.beat + 1)), leans = answers(tally);
  roll();
  const open = NATURES.filter((n) => !lord.natures.includes(n) && fits(n, lord.natures));
  const more = lord.natures.length < 3 && open.length ? pick(open, (n) => 0.2 + 3 * leans[n], roll()) : null;
  return { ...lord, night: lord.night + 1, natures: more ? [...lord.natures, more] : lord.natures, saw: more && leans[more] >= LEANT ? more : null, beat: lord.beat + 1, how };
}

/** How much of a body each nature leaves it: what takes the player time some other way needs less of it. */
const LEAVES: Readonly<Record<Nature, number>> = { unburnt: 1, mirrored: 0.95, stone: 0.72, many: 0.82, thirsting: 0.95, tethered: 0.7, digging: 0.78, veiled: 0.85, thieving: 0.95, twice: 0.72 };
const STANDS = Object.freeze({ health: 6800, damage: 20, firstHealth: 0.95, meetsHit: 0.92, meetsHold: 0.35, aNightHealth: 0.04, nights: 6 });
/**
 * What a lord has of health, and what its blows cost, before players this many times a beginner. A world's first has less health, for
 * whoever has held a sword for ten minutes. A later one lasts longer and strikes no harder: its natures are what is hard about it. Nor does one that has won
 * come any stronger: it knows more. What a step of the dark makes of it comes on top (game/dark.ts).
 */
export function strengthOf({ type, night, natures }: Pick<Lord, 'type' | 'night' | 'natures'>, might: Might, { lordTough = 1, lordFierce = 1 }: Partial<Pick<Depth, 'lordTough' | 'lordFierce'>> = {}) {
  const past = Math.min(STANDS.nights, Math.max(0, night - 1)), first = night <= 1, { heft, arm } = BODIES[type];
  return {
    health: Math.round(Math.min(60000, STANDS.health * (first ? STANDS.firstHealth : 1) * heft * might.hit ** STANDS.meetsHit * (1 + STANDS.aNightHealth * past) * natures.reduce((k, n) => k * LEAVES[n], 1) * lordTough)),
    damage: Math.round(Math.min(250, STANDS.damage * arm * might.hold ** STANDS.meetsHold * lordFierce)),
  };
}

/** How a lord stands now, as much of it as a blow asks. */
export interface Mood {
  /** Its mirror is cracked, or its stone face is down. */
  open?: boolean;
  /** Its lamps still burning, for one that has them. */
  lamps?: number;
  /** What it has stolen. */
  stolen?: string;
  /** Cold has made it brittle. */
  brittle?: boolean;
  /** Under the ground, or lying between its two lives. */
  gone?: boolean;
}
export interface Blow { readonly damage: number; readonly type: DamageKind; /** The player's light blow. */ readonly light: number; /** It came at its face. */ readonly front?: boolean; /** Nothing struck it: it burns or freezes. */ readonly seeps?: boolean; /** Whether it was a great one, where that was settled before: by the light blow of the friend who struck it. */ readonly great?: boolean | undefined }
/** What came of a blow besides the hurt. */
export type Deed = 'feeds' | 'chills' | 'shatters' | 'throws' | 'cracks' | 'clangs' | 'slides' | 'gives' | 'drives';
export const GREAT = 1.75;
/** A great blow: of a blade or of a body thrown, and far more than a light one. */
export const isGreat = (b: Pick<Blow, 'damage' | 'type' | 'light' | 'seeps'>) => !b.seeps && b.type === 'physical' && b.damage >= GREAT * Math.max(1, b.light);
/** What a lord takes of a blow by how many of its lamps still burn. */
export const BY_LAMPS: readonly number[] = [1.2, 0.55, 0.3, 0.14];
/** What `blow` does to one of these natures that stands as `mood` says: the damage that is left of it, and what else happens. PURE. */
export function judge(natures: readonly Nature[], mood: Mood, blow: Blow): { damage: number; deeds: Deed[] } {
  const deeds: Deed[] = [], has = (n: Nature) => natures.includes(n), great = blow.great ?? isGreat(blow), spell = blow.type !== 'physical';
  if (mood.gone) return { damage: 0, deeds };
  let k = 1;
  if (has('unburnt')) {
    if (blow.type === 'fireball') { k = 0; deeds.push('feeds'); }
    else if (blow.type === 'iceball') { k *= 1.35; deeds.push('chills'); }
    else if (mood.brittle && !spell) { k *= 1.5; if (great) deeds.push('shatters'); }
  }
  if (has('thieving') && mood.stolen) {
    if (mood.stolen === blow.type) { k = 0; if (!blow.seeps) deeds.push('slides'); }
    else if (great) deeds.push('gives');
  }
  if (has('mirrored')) {
    if (!mood.open && spell) { k = 0; if (!blow.seeps) deeds.push('throws'); }
    else if (!mood.open && great) deeds.push('cracks');
    else if (mood.open && spell) k *= 1.25;
  }
  if (has('stone') && !mood.open && blow.front && !blow.seeps) {
    k *= 0.07;
    deeds.push('clangs');
    if (great) deeds.push('cracks');
  }
  if (has('tethered')) k *= BY_LAMPS[Math.max(0, Math.min(3, mood.lamps ?? 0))];
  if (has('thirsting') && great) deeds.push('drives');
  return { damage: blow.damage * k, deeds };
}

/** Whether a blow from (x, z) comes at the face of a body at `at` turned by `rotation`: within a little more than a quarter turn either side. */
export function atItsFace(at: { x: number; z: number }, rotation: number, x: number, z: number) {
  const dx = x - at.x, dz = z - at.z, d = Math.hypot(dx, dz);
  return d < 1e-3 || (dx * Math.sin(rotation) + dz * Math.cos(rotation)) / d > 0.12;
}

/** The pair of halves a lord that is Many falls into: at this share of its health, how often, and what each half has. */
export const SPLIT = Object.freeze({ at: [0.62, 0.5], size: 0.74, share: 0.55, damage: 0.72 });

// What is read of a save or a friend's word: anything may stand in it.
const whole = (v: unknown, lo: number, hi: number): number | null => (Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi ? v as number : null);
const nameFrom = (v: unknown): [number, number] | null => {
  if (!Array.isArray(v)) return null;
  const a = whole(v[0], 0, NAMES[0] - 1), b = whole(v[1], 0, NAMES[1] - 1);
  return a === null || b === null ? null : [a, b];
};
const naturesFrom = (v: unknown): Nature[] => (Array.isArray(v) ? [...new Set(v.filter(isNature))].slice(0, MOST_NATURES) : []);
type Raw = Readonly<Record<string, unknown>>;
function lordFrom(v: unknown): Lord | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Raw, night = whole(r.night, 1, 1e6), name = nameFrom(r.name), natures = naturesFrom(r.natures);
  if (night === null || !name || !natures.length || typeof r.type !== 'string' || !Object.hasOwn(BODIES, r.type)) return null;
  return { night, type: r.type as BodyId, name, natures, saw: isNature(r.saw) ? r.saw : null, beat: whole(r.beat, 0, MOST_BEATS) ?? 0, how: r.how === 'fell' || r.how === 'fire' ? r.how : null };
}
export function sanitize(raw: unknown): Book {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return FRESH;
  const r = raw as Raw, t = (r.tally && typeof r.tally === 'object' ? r.tally : {}) as Raw;
  const marks = (Array.isArray(r.marks) ? r.marks : []).flatMap((m: Raw | null): Mark[] => {
    const name = nameFrom(m?.name), natures = naturesFrom(m?.natures), night = whole(m?.night, 1, 1e6);
    return name && natures.length && night !== null ? [{ name, natures, night, beat: whole(m?.beat, 0, MOST_BEATS) ?? 0 }] : [];
  });
  return {
    coming: lordFrom(r.coming), marks: marks.slice(-MOST_MARKS),
    tally: Object.fromEntries(LEANS.flatMap((k) => (Number.isFinite(t[k]) && (t[k] as number) > 0 ? [[k, Math.min(1e6, t[k] as number)]] : []))),
  };
}
