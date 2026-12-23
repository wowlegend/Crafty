/**
 * The sound of a fight, as rules: which grains of recorded sound a swing, a contact, a guard or a fall is built of, how loud,
 * how high and when. Nothing here touches the browser; fightMixer.ts plays what these functions return.
 *
 * A blow is five things heard as one, and each is chosen on its own, so a sword on a husk is never the same file twice:
 *   the crack  what the weapon does: an edge, a point, a blunt head. The first few milliseconds; it is what cuts through music.
 *   the body   what was struck: hide, bone, stone. It says who you hit with your eyes shut.
 *   the knock  how hard, where a phone's speaker can play it: a struck skin at 150 to 500 Hz. This is most of the punch.
 *   the low    how hard, for headphones and rooms. Under force 2 there is none; at 5 it is felt more than heard.
 *   the after  what comes off it: straw, splinters, a ring. It starts as the hold ends, when the picture moves again.
 * Force sets all of it, damage none of it, as in the fight itself.
 */
import type manifest from './fightManifest.json';

export type Grain = keyof typeof manifest.voices;
export type Force = 1 | 2 | 3 | 4 | 5;
export type Weapon = 'sword' | 'knives' | 'spear' | 'axe' | 'great' | 'hammer' | 'fists';
export type Weight = 'light' | 'heavy' | 'charged';
export type BlowKind = 'edge' | 'point' | 'blunt' | 'claw' | 'bite' | 'wave';
export type Material = 'flesh' | 'hide' | 'bone' | 'bark' | 'chitin' | 'stone' | 'metal' | 'ember' | 'ice' | 'spirit';
export type Result = 'hit' | 'broke' | 'killed' | 'guarded' | 'guardBroke' | 'parried' | 'dodged' | 'immune' | 'missed';

/** One grain of a sound: `db` over the level it was baked at, `rate` its pitch, `at` milliseconds after the event. */
export interface Layer { grain: Grain; db: number; rate: number; at: number }
/** How far the music and the rest of the world drop for a moment, in dB, and how long they stay there before coming back. */
export interface Dip { music: number; world: number; ms: number }
export interface Sound { layers: Layer[]; dip?: Dip }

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
};

/** A swing through the air. A miss is only this, so it has to be worth hearing and still leave room for the hit. */
export function swingSound(weapon: Weapon, weight: Weight = 'light'): Sound {
  const a = ARMS[weapon];
  const layers = [layer(a.air[weight === 'light' ? 0 : 1], weight === 'light' ? 0 : 2, weight === 'charged' ? a.rate * 0.88 : a.rate)];
  if (a.sing) layers.push(layer(a.sing, a.singDb + (weight === 'light' ? 0 : 3), a.rate, 15));
  if (weight === 'charged') layers.push(layer('air:gust', 1, 1, 0));
  return { layers };
}

// ---- contact ---------------------------------------------------------------------------------------------------------
/** Milliseconds both fighters hold still on contact (the fight's own table): the low end fills it, the after breaks it. */
export const HOLD_MS: Readonly<Record<Force, number>> = { 1: 45, 2: 70, 3: 105, 4: 140, 5: 170 };

/**
 * What a force sounds like. The steps are wide on purpose: a light blow is a crack and a knock and is over in a tenth of a
 * second, so that a heavy one has somewhere to go. `knock` is the weight where a phone's speaker can play it, `low` the weight
 * where it cannot.
 */
interface Weigh { crack: number; body: number; knock: [grain: Grain, db: number]; low: number | null; rate: number; dip: Dip | null }
const BY_FORCE: Readonly<Record<Force, Weigh>> = {
  1: { crack: -4, body: -8, knock: ['knock:light', -7], low: null, rate: 1.2, dip: null },
  2: { crack: 0, body: -4, knock: ['knock:light', 1], low: -9, rate: 1.06, dip: { music: -4, world: -4, ms: 60 } },
  3: { crack: 1, body: -1, knock: ['knock:heavy', 1], low: -3, rate: 0.98, dip: { music: -8, world: -7, ms: 110 } },
  4: { crack: 4, body: 2, knock: ['knock:heavy', 6], low: 0, rate: 0.88, dip: { music: -14, world: -12, ms: 170 } },
  5: { crack: 4, body: 4, knock: ['knock:heavy', 8], low: 3, rate: 0.76, dip: { music: -18, world: -16, ms: 230 } },
};

const CRACK: Readonly<Record<BlowKind, Grain>> = {
  edge: 'crack:edge', point: 'crack:point', blunt: 'crack:blunt', claw: 'crack:claw', bite: 'crack:bite', wave: 'air:gust',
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
export function contactSound(blow: { kind: BlowKind; force: Force }, material: Material, result: Result, size = 1): Sound {
  const f = BY_FORCE[blow.force];
  const low = (db = 0): Layer[] => (f.low === null ? [] : [layer('low', f.low + db, f.rate, 3)]);
  switch (result) {
    case 'missed': return { layers: [] };
    case 'dodged': return { layers: [layer('dodge')], dip: { music: -9, world: -9, ms: 260 } };
    case 'parried':
      return { layers: [layer('parry', 0, 1.02), layer('crack:blunt', -4), layer('knock:heavy', -1, 1.15, 1), layer('low', -4, 1.1, 3)], dip: { music: -16, world: -14, ms: 240 } };
    case 'guarded':
      return { layers: [layer(blow.force > 2 ? 'guard:heavy' : 'guard:steel', f.body + 1, f.rate), layer(f.knock[0], f.knock[1] - 3, f.rate, 1), ...low(-3)], dip: f.dip ?? undefined };
    case 'guardBroke':
      return { layers: [layer('break'), layer('guard:heavy', 0, 0.85), layer('knock:heavy', 3, 0.85, 1), layer('low', 2, 0.85, 3)], dip: { music: -16, world: -14, ms: 260 } };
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
    ...(f.low === null && end ? [layer('low', -8, 1.05, 3)] : low(end ? 2 : 0)),
  ];
  layers.push(layer(f.knock[0], f.knock[1], pitch, 1));
  // A great blow lands twice: once on contact, and once as the hold ends and the body is thrown.
  if (blow.force > 3) layers.push(layer('knock:heavy', f.knock[1] - 7, pitch * 0.7, HOLD_MS[blow.force]), layer('air:mid', 1, 0.7, HOLD_MS[blow.force] - 30));
  // The slap of a hit on something soft: what the ear takes for contact when the body itself is a thud.
  if ((material === 'flesh' || material === 'hide') && blow.force > 1) layers.push(layer('slap', f.crack - 4, f.rate));
  if (m.after) layers.push(layer(m.after, (blow.force - 4) * 2 + (end ? 4 : 0), m.afterRate, HOLD_MS[blow.force] * 0.7));
  const dip = result === 'killed' ? BY_FORCE[Math.max(3, blow.force) as Force].dip : f.dip;
  return { layers, dip: dip ?? undefined };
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
    layers: [layer(heavy ? 'hurt:heavy' : 'hurt:light', heavy ? f.body - 2 : f.body + 1, heavy ? f.rate + 0.05 : f.rate), layer('crack:claw', -7, f.rate), layer(f.knock[0], f.knock[1] - 1, f.rate, 1), ...(heavy ? [layer('low', f.low ?? 0, f.rate, 3)] : [])],
    dip: heavy ? { music: -12, world: -14, ms: 280 } : { music: -4, world: -5, ms: 90 },
  };
}

// ---- the ground, the walls, the last blow -------------------------------------------------------------------------------
export function fallSound(force: Force, size = 1, ground: 'grass' | 'stone' | 'wood' = 'grass'): Sound {
  const heavy = force > 3 || size > 1.4;
  const rate = size ** -0.35;
  return heavy
    ? { layers: [layer('fall:heavy', 0, rate), layer('low', force - 5, rate * 0.9, 6), layer('after:stone', -5, 1, 60)], dip: size > 2 ? { music: -7, world: -6, ms: 180 } : undefined }
    : { layers: [layer(ground === 'grass' ? 'fall:light' : `fall:${ground}`, force - 2, rate), ...(ground === 'grass' ? [layer('after:hide', 0, 1, 50)] : [])] };
}
export function wallSound(force: Force, size = 1): Sound {
  const f = BY_FORCE[force];
  return { layers: [layer('wall', f.body + 1, size ** -0.35), layer('knock:heavy', f.knock[1] - 1, f.rate, 1), layer('low', f.low ?? -8, f.rate, 3), layer('after:stone', force - 3, 1, 70)], dip: f.dip ?? undefined };
}
/** Poise gone: something in the guard or the stance gives way. High and brittle, so it reads over any blow. */
export const staggerSound = (): Sound => ({ layers: [layer('break', -3, 1.18), layer('low', -4, 1.1, 3)], dip: { music: -6, world: -5, ms: 180 } });
/** The finisher: `drive` as the blade goes home, `pull` as it comes free. */
export function finishSound(part: 'drive' | 'pull', material: Material): Sound {
  if (part === 'pull') return { layers: [layer('sing:steel', 6, 0.95), layer('air:mid', -2, 0.9, 40)] };
  const s = contactSound({ kind: 'point', force: 4 }, material, 'killed');
  return { layers: [...s.layers, layer('drum', 0, 1, 2)], dip: { music: -14, world: -14, ms: 420 } };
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
