/**
 * The sound of a fight, as rules: which grains of recorded sound a swing, a contact, a guard or a fall is built of, how loud,
 * how high and when. Nothing here touches the browser; fightMixer.ts plays what these functions return.
 *
 * A blow is five things heard as one, and each is chosen on its own, so a sword on a husk is never the same file twice:
 *   the crack  what the weapon does: an edge, a point, a blunt head. The first few milliseconds; it is what cuts through music.
 *   the body   what was struck: hide, bone, stone. It says who you hit with your eyes shut.
 *   the knock  how hard, where a phone's speaker can play it: a struck skin at 150 to 500 Hz. This is most of the punch.
 *   the low    how hard, for headphones and rooms. At 5 it is felt more than heard.
 *   the after  what comes off it: straw, splinters, a ring. It starts as the hold ends, when the picture moves again.
 * Force sets all of it, damage none of it, as in the fight itself.
 */
import { HOLD_MS } from '../fight/holds.ts';
import type { Answer, BlowKind, Force, Material } from '../fight/types.ts';
import type manifest from './fightManifest.json';
import type later from './fightManifestLater.json';

export type Grain = keyof typeof manifest.voices | keyof typeof later.voices;
/** What strikes. A beast of the player's has no steel: its `claws`, or its `bulk`, horns and fists of stone. */
export type Weapon = 'sword' | 'knives' | 'spear' | 'axe' | 'great' | 'hammer' | 'fists' | 'claws' | 'bulk';
export type Weight = 'light' | 'heavy' | 'charged' | 'full';

/** One grain of a sound: `db` over the level it was baked at, `rate` its pitch, `at` milliseconds after the event. */
export interface Layer { grain: Grain; db: number; rate: number; at: number }
/** How far the music and the rest of the world drop for a moment, in dB, and how long they stay there before coming back. */
export interface Dip { music: number; world: number; ms: number }
export interface Sound {
  layers: Layer[];
  dip?: Dip;
  /** How much of it the place gives back, in dB: only what is heavy enough to fill one. */
  room?: number | null;
  /** It lands a second time after this many ms, out of a hole left just before: two hits, not one long one. */
  twice?: number;
  /** A swing that means it: how far everything else drops for the moment before its edge lands. */
  hold?: Dip;
}

const layer = (grain: Grain, db = 0, rate = 1, at = 0): Layer => ({ grain, db, rate, at });

// ---- swings ----------------------------------------------------------------------------------------------------------
interface Arm { air: [light: Grain, heavy: Grain]; rate: number; sing: Grain | null; singDb: number }
const ARMS: Readonly<Record<Weapon, Arm>> = {
  fists: { air: ['air:light', 'air:mid'], rate: 0.9, sing: null, singDb: 0 },
  knives: { air: ['air:light', 'air:mid'], rate: 1.15, sing: 'sing:thin', singDb: 0 },
  sword: { air: ['air:mid', 'air:heavy'], rate: 1.05, sing: 'sing:steel', singDb: 0 },
  spear: { air: ['air:light', 'air:mid'], rate: 0.85, sing: 'sing:thin', singDb: -7 },
  axe: { air: ['air:mid', 'air:heavy'], rate: 0.86, sing: 'sing:broad', singDb: -4 },
  great: { air: ['air:heavy', 'air:heavy'], rate: 0.92, sing: 'sing:broad', singDb: 0 },
  hammer: { air: ['air:heavy', 'air:gust'], rate: 0.8, sing: null, singDb: 0 },
  claws: { air: ['air:light', 'air:mid'], rate: 1.05, sing: null, singDb: 0 },
  bulk: { air: ['air:heavy', 'air:gust'], rate: 0.7, sing: null, singDb: 0 },
};

/** What a blade can be alight with, and what that adds to its air and, once it bites, to the hit. */
export type Lit = 'fire' | 'frost' | 'storm' | 'void';
const LIT: Readonly<Record<Lit, { air: Layer[]; bite: Layer[] }>> = {
  // A sheet of flame dragged through the air: low, and longer than the steel's own. It catches on what it meets.
  fire: { air: [layer('air:gust', 2, 0.62), layer('after:ember', -4, 1.2, 40)], bite: [layer('air:gust', 5, 0.8, 8), layer('after:ember', 6, 1, 50)] },
  frost: { air: [layer('after:ice', -3, 1.5, 10), layer('air:light', 3, 1.35, 20)], bite: [layer('body:ice', 4, 1.2, 4), layer('after:ice', 5, 1.15, 45)] },
  storm: { air: [layer('crack:point', -6, 1.6, 20), layer('after:metal', -2, 1.7, 30)], bite: [layer('crack:edge', 3, 0.75, 10), layer('after:metal', 2, 1.4, 40)] },
  void: { air: [layer('air:gust', 0, 1.6), layer('low', -9, 0.8, 20)], bite: [layer('wall', -2, 0.65, 14), layer('air:gust', 2, 1.7, 30)] },
};

/** A swing through the air. A miss is only this, so it has to be worth hearing and still leave room for the hit. */
export function swingSound(weapon: Weapon, weight: Weight = 'light', lit: Lit | null = null): Sound {
  const a = ARMS[weapon], held = weight === 'charged' || weight === 'full';
  const layers = [layer(a.air[weight === 'light' ? 0 : 1], weight === 'light' ? 0 : 2, held ? a.rate * (weight === 'full' ? 0.8 : 0.88) : a.rate)];
  if (a.sing) layers.push(layer(a.sing, a.singDb + (weight === 'light' ? 0 : 3), a.rate, 15));
  if (held) layers.push(layer('air:gust', 1, weight === 'full' ? 0.8 : 1, 0));
  if (weight === 'full') layers.push(layer('air:heavy', -1, 0.72, 70)); // what flies on ahead of the blade
  if (lit) for (const l of LIT[lit].air) layers.push({ ...l, db: l.db + (weight === 'light' ? 0 : 3), rate: l.rate * (held ? 0.88 : 1) });
  return { layers, hold: weight === 'light' ? undefined : weight === 'heavy' ? { music: -12, world: -14, ms: 90 } : { music: -24, world: -30, ms: 130 } };
}

/** A great blow being held for reaches a stage: the steel answers, higher each time, and when it is full something locks. No louder than a swing. */
export const gatherSound = (stage: 1 | 2 | 3, weapon: Weapon): Sound => ({
  layers: [layer(ARMS[weapon].sing ?? 'sing:broad', -7 + stage * 2, 0.95 + stage * 0.16), layer('air:gust', -12 + stage * 2, 0.5 + stage * 0.12), ...(stage === 3 ? [layer('glint', -2, 0.8, 10), layer('drum', -9, 0.7, 4), layer('low', -8, 0.8, 4)] : [])],
});

// ---- contact ---------------------------------------------------------------------------------------------------------
// Milliseconds both fighters hold still on contact, the fight's own table: the low end fills it, the after breaks it.
export { HOLD_MS };

/**
 * What a force sounds like. Every blow is as big as it can be made, so a heavy one
 * is told apart by what is round it: the quiet before, the music gone, the place answering, a second landing. `knock` is the
 * weight where a phone's speaker can play it, `low` the weight where it cannot.
 */
interface Weigh { crack: number; body: number; knock: [grain: Grain, db: number]; low: number; rate: number; room: number | null; dip: Dip }
const BY_FORCE: Readonly<Record<Force, Weigh>> = {
  1: { crack: 0, body: -4, knock: ['knock:light', 1], low: -8, rate: 1.06, room: null, dip: { music: -7, world: -6, ms: 60 } },
  2: { crack: 2, body: -2, knock: ['knock:heavy', 2], low: -4, rate: 0.98, room: null, dip: { music: -12, world: -10, ms: 90 } },
  3: { crack: 4, body: 2, knock: ['knock:heavy', 5], low: 1, rate: 0.88, room: -13, dip: { music: -20, world: -18, ms: 170 } },
  4: { crack: 6, body: 5, knock: ['knock:heavy', 9], low: 5, rate: 0.74, room: -7, dip: { music: -40, world: -40, ms: 330 } },
  5: { crack: 7, body: 7, knock: ['knock:heavy', 11], low: 8, rate: 0.64, room: -4, dip: { music: -50, world: -50, ms: 460 } },
};

const CRACK: Readonly<Record<BlowKind, Grain>> = {
  edge: 'crack:edge', point: 'crack:point', blunt: 'crack:blunt', claw: 'crack:claw', bite: 'crack:bite',
};
/** What a body is made of, to the ear: its own grain, what comes off it, and where it sits beside the weapon's crack. */
const BODY: Readonly<Record<Material, { body: Grain; rate: number; after: Grain | null; afterRate: number; crackDb: number }>> = {
  flesh: { body: 'body:flesh', rate: 1, after: null, afterRate: 1, crackDb: 0 },
  hide: { body: 'body:hide', rate: 1, after: 'after:hide', afterRate: 1, crackDb: 0 },
  bone: { body: 'body:bone', rate: 1, after: 'after:bone', afterRate: 1, crackDb: -5 },
  bark: { body: 'body:bark', rate: 1, after: 'after:bark', afterRate: 1, crackDb: -5 },
  chitin: { body: 'body:chitin', rate: 1, after: 'after:chitin', afterRate: 1, crackDb: -5 },
  stone: { body: 'body:stone', rate: 1, after: 'after:stone', afterRate: 1, crackDb: -9 },
  metal: { body: 'body:metal', rate: 1, after: 'after:metal', afterRate: 1, crackDb: -9 },
  ember: { body: 'body:hide', rate: 1.05, after: 'after:ember', afterRate: 1, crackDb: -2 },
  ice: { body: 'body:ice', rate: 1, after: 'after:ice', afterRate: 1, crackDb: -8 },
  spirit: { body: 'air:heavy', rate: 0.7, after: 'sing:steel', afterRate: 0.55, crackDb: -6 },
};
const down = (force: Force): Force => Math.max(1, force - 1) as Force;

/**
 * A blow that arrived. `immune` is one the body shrugs off: the blade rings and comes back, which tells the player to bring
 * something else. `size` is how big the struck body is against a man (a pup 0.5, a brute 1.8): a big one answers lower.
 */
export function contactSound(blow: { kind: BlowKind; force: Force }, material: Material, result: Answer, size = 1, lit: Lit | null = null): Sound {
  const f = BY_FORCE[blow.force];
  const low = (db = 0) => layer('low', f.low + db, f.rate, 3);
  switch (result) {
    case 'dodged': return { layers: [layer('dodge')], dip: { music: -9, world: -9, ms: 260 } };
    case 'parried':
      return { layers: [layer('parry', 2, 1.02), layer('crack:blunt', 0), layer('knock:heavy', 4, 1.05, 1), layer('low', 0, 1, 3)], room: -8, dip: { music: -34, world: -34, ms: 320 } };
    case 'guarded':
      return { layers: [layer(blow.force > 2 ? 'guard:heavy' : 'guard:steel', f.body + 1, f.rate), layer(f.knock[0], f.knock[1] - 3, f.rate, 1), low(-3)], dip: f.dip, room: f.room };
    case 'guardBroke':
      return { layers: [layer('break', 2), layer('guard:heavy', 3, 0.8), layer('knock:heavy', 8, 0.78, 1), layer('low', 5, 0.78, 3)], room: -7, dip: { music: -36, world: -36, ms: 340 } };
    default:
  }
  const m = BODY[material];
  const pitch = f.rate * size ** -0.35;
  if (result === 'immune') {
    return { layers: [layer(m.body, f.body - 2, pitch * 1.12), layer('guard:steel', f.body - 7, 1.12), layer('after:metal', -5, 1.15, 12), ...(blow.kind === 'edge' ? [layer('skid', -3, 1.05, 10)] : [])] };
  }
  const end = result !== 'hit';
  const layers = [
    layer(CRACK[blow.kind], f.crack + m.crackDb, f.rate),
    layer(m.body, f.body, pitch * m.rate, 2),
    low(end ? 2 : 0),
    layer(f.knock[0], f.knock[1], pitch, 1),
  ];
  // A great blow lands twice: once on contact, and once as the hold ends and the body is thrown.
  if (blow.force > 3) {
    const thrown = HOLD_MS[blow.force];
    layers.push(layer('drum', blow.force * 2 - 6, 0.8, 2), layer('knock:heavy', f.knock[1] - 3, pitch * 0.84, thrown), layer('low', f.low - 5, f.rate * 0.85, thrown), layer('crack:blunt', f.crack - 3, 0.8, thrown));
  }
  // The slap of a hit on something soft: what the ear takes for contact when the body itself is a thud.
  if ((material === 'flesh' || material === 'hide') && blow.force > 1) layers.push(layer('slap', f.crack - 4, f.rate));
  if (m.after) layers.push(layer(m.after, (blow.force - 4) * 2 + (end ? 4 : 0), m.afterRate, HOLD_MS[blow.force] * (blow.force > 3 ? 1 : 0.7)));
  if (lit) for (const l of LIT[lit].bite) layers.push({ ...l, db: l.db + (blow.force - 2) * 1.5, rate: l.rate * f.rate });
  const { dip, room } = result === 'killed' ? BY_FORCE[Math.max(3, blow.force) as Force] : f;
  return { layers, dip, room, twice: blow.force > 3 ? HOLD_MS[blow.force] : undefined };
}

// ---- the powers ------------------------------------------------------------------------------------------------------
export type Burst = 'fire' | 'frost' | 'storm' | 'void' | 'water' | 'steel';
/** What a burst is made of: the instant it goes, its body, and what comes down after it. `size` 1 to 3. */
const BURST: Readonly<Record<Burst, Layer[]>> = {
  storm: [layer('crack:edge', 3, 0.62), layer('crack:point', 1, 0.8, 26), layer('drum', 0, 1.15, 3), layer('guard:heavy', -6, 0.7, 6), layer('after:metal', -6, 0.8, 90)],
  frost: [layer('crack:blunt', 2, 0.9), layer('body:ice', 5, 0.8, 2), layer('break', -3, 0.95, 4), layer('after:ice', 5, 0.95, 60), layer('after:ice', 1, 0.7, 170)],
  fire: [layer('crack:blunt', 1, 0.7), layer('air:gust', 6, 0.55), layer('drum', 0, 0.85, 4), layer('after:ember', 5, 0.9, 80)],
  void: [layer('air:gust', 3, 1.5), layer('wall', 2, 0.6, 70), layer('drum', 1, 0.7, 74)],
  water: [layer('slap', 3, 0.7), layer('fall:heavy', -3, 1.2)],
  steel: [layer('crack:edge', 3, 0.85), layer('guard:heavy', 0, 0.8), layer('sing:broad', 0, 0.8, 30)],
};
/**
 * What a body held goes off in a burst. A small one is a hard blow; the biggest takes everything else down with it, and the ear is
 * given a blink of nothing before the next thing.
 */
export function burstSound(el: Burst, size: number): Sound {
  const big = Math.max(1, Math.min(3, size)), up = (big - 1) * 1.8;
  return {
    layers: [...BURST[el].map((l) => ({ ...l, db: l.db + up - 1, rate: l.rate * (1.1 - big * 0.06) })), layer('low', up, 1.05 - big * 0.1, 3), ...(big > 2 ? [layer('low', 2, 0.6, 60)] : [])],
    dip: { music: -5 - 3 * big, world: -4 - 2 * big, ms: 90 + 50 * big },
  };
}
/** A blade of light leaves the sword: the air a great sword makes, and the steel in it. */
export const slashSound = (size: number): Sound => ({ layers: [layer('air:gust', size * 2 - 1, 1.15 - size * 0.1), layer('air:heavy', 2, 0.8, 12), layer('sing:broad', 2, 1.1 - size * 0.12, 8)] });

/** The player is struck: close, dull and in the head, not out where the claws are. */
export function hurtSound(force: Force, guarded = false): Sound {
  if (guarded) return contactSound({ kind: 'blunt', force: down(force) }, 'metal', 'guarded');
  const heavy = force > 2;
  const f = BY_FORCE[force];
  return {
    layers: [layer(heavy ? 'hurt:heavy' : 'hurt:light', heavy ? f.body - 2 : f.body + 1, heavy ? f.rate + 0.05 : f.rate), layer('crack:claw', -7, f.rate), layer(f.knock[0], f.knock[1] - 1, f.rate, 1), ...(heavy ? [layer('low', f.low, f.rate, 3)] : [])],
    dip: heavy ? { music: -26, world: -30, ms: 380 } : f.dip,
  };
}

// ---- the ground, the walls, the last blow -------------------------------------------------------------------------------
/** One of the night's comes out of its dark fire: the air drawn in, and something low under it. */
export const darkSound = (): Sound => ({ layers: [layer('air:gust', -5, 0.55), layer('low', -9, 0.7, 40), layer('after:ember', -9, 0.6, 120)], room: -10 });
/** One that bursts along its cracks: a dull break, its pieces, and the light let go. */
export const breaksSound = (): Sound => ({ layers: [...BURST.frost.slice(0, 2).map((l) => ({ ...l, rate: l.rate * 0.72, db: l.db - 2 })), layer('low', 1, 0.9), layer('after:ember', -3, 1.1, 30)], room: -9 });
/** A body that lies there takes light and goes up. */
export const ashSound = (): Sound => ({ layers: [layer('after:ember', -3, 0.8), layer('air:gust', -12, 0.7, 30)], room: -14 });
export function fallSound(force: Force, size = 1, ground: 'grass' | 'stone' | 'wood' = 'grass'): Sound {
  const heavy = force > 3 || size > 1.4;
  const rate = size ** -0.35;
  return heavy
    ? { layers: [layer('fall:heavy', 3, rate), layer('knock:heavy', force, rate * 0.75, 2), layer('low', force - 1, rate * 0.85, 6), layer('after:stone', -5, 1, 60)], room: -10, dip: size > 2 ? { music: -24, world: -22, ms: 300 } : { music: -8, world: -7, ms: 120 } }
    : { layers: [layer(ground === 'grass' ? 'fall:light' : `fall:${ground}`, force - 2, rate), ...(ground === 'grass' ? [layer('after:hide', 0, 1, 50)] : [])] };
}
export function wallSound(force: Force, size = 1): Sound {
  const f = BY_FORCE[force];
  return { layers: [layer('wall', f.body + 1, size ** -0.35), layer('knock:heavy', f.knock[1] - 1, f.rate, 1), layer('low', f.low, f.rate, 3), layer('after:stone', force - 3, 1, 70)], dip: f.dip, room: f.room };
}
/** Poise gone: something in the guard or the stance gives way. High and brittle, so it reads over any blow. */
export const staggerSound = (): Sound => ({ layers: [layer('break', 0, 1.18), layer('knock:heavy', 0, 1, 1), layer('low', -1, 1, 3)], dip: { music: -16, world: -14, ms: 220 } });
/** The finisher: `drive` as the blade goes home, `pull` as it comes free. */
export function finishSound(part: 'drive' | 'pull', material: Material): Sound {
  if (part === 'pull') return { layers: [layer('sing:steel', 6, 0.95), layer('air:mid', -2, 0.9, 40)] };
  const s = contactSound({ kind: 'point', force: 4 }, material, 'killed');
  return { ...s, layers: [...s.layers, layer('drum', 5, 0.8, 2)], room: -3, dip: { music: -60, world: -60, ms: 620 } };
}
/** A foe winding up. A quick one glints; a heavy one is felt; one no guard stops has a sound of its own. */
export function tellSound(kind: 'quick' | 'heavy' | 'unguardable'): Sound {
  if (kind === 'quick') return { layers: [layer('glint')] };
  if (kind === 'heavy') return { layers: [layer('air:gust', -5, 0.7)] };
  return { layers: [layer('warn')], dip: { music: -5, world: -4, ms: 200 } };
}
/** A dodge: coat and boots. The perfect one is `contactSound`'s 'dodged'. */
export const dodgeSound = (): Sound => ({ layers: [layer('roll')] });

// ---- voices ----------------------------------------------------------------------------------------------------------
/** Two people, so that a hero sounds like the body the player chose. */
export type Voice = 'high' | 'low';
/** The hero's breath: now and then on a light swing, behind a great blow, and when hurt. No words. */
export const effortSound = (kind: 'light' | 'great' | 'hurt', voice: Voice): Sound => ({ layers: [layer(`effort:${voice}:${kind}`)] });
/** A husk: the hoarse breath before it swings, the grunt when struck, the long sigh going down. */
export const huskSound = (kind: 'windup' | 'struck' | 'falls', size = 1): Sound => ({ layers: [layer(`husk:${kind}`, 0, size ** -0.35)] });
