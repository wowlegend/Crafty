import { BLOCK_ID, BLOCK_NAME } from '../world/blockIds.js';
import { materialOf } from './bodies.ts';
import { nextTake, type Takes } from './takes.ts';
import type { VoiceName } from './voiceNames.ts';

// voicePick.ts: which take of a sound plays. The game asks for a voice by name, with what it is made of after a colon
// ('hit:bone', 'footstep:snow'). The bank starts as the synth voices (audio/synthVoices.js) and gains the recorded ones once
// they have loaded (audio/recordedVoices.js), so a name with a material falls back to the synth voice before the colon.

/** The synth footstep has one timbre, so its material was a playback rate. A landing is a lower, firmer step. */
const SYNTH_RATE: Readonly<Record<string, number>> = {
  'footstep:stone': 0.8, 'footstep:snow': 1.25, 'footstep:sand': 0.95, 'footstep:grass': 1.05, 'footstep:dirt': 1.05, 'footstep:wood': 1.05,
  'land:stone': 0.7,
  'blockBreak:stone': 0.6, 'blockBreak:wood': 1.3, 'blockPlace:stone': 0.7, 'blockPlace:wood': 1.2,
};
const SYNTH_BASE: Readonly<Record<string, string>> = { land: 'footstep' };

/** A synth voice is its buffer; a recorded one its takes, and which of them played last. */
export type Bank = Record<string, AudioBuffer | Takes | undefined>;
const isTakes = (v: AudioBuffer | Takes | undefined): v is Takes => !!(v as Takes | undefined)?.takes;

/** What to play now, or the wait for a long one that nobody has heard for a while (takes.ts): ask again when it is over. */
export type Picked = { buffer: AudioBuffer; rate: number; soon?: undefined } | { soon: Promise<unknown>; rate?: number };

/**
 * The buffer to play for `name` and the rate its own voice asks for, or null when the bank has neither it nor its base.
 */
export function pickVoice(bank: Bank | null | undefined, name: string, random = Math.random): Picked | null {
  const own = bank?.[name];
  if (isTakes(own)) {
    const soon = own.heard?.(), buffer = nextTake(own, random);
    if (buffer) return { buffer, rate: 1 };
    if (soon) return { soon };
  } else if (own) return { buffer: own, rate: 1 };
  const base = name.split(':')[0];
  if (base === name) return null;
  const cry = base === 'death' && pickVoice({ hurt: bank?.[`hurt:${name.slice(6)}`] }, 'hurt', random); // no last breath of its own: its cry, lower
  if (cry) return { ...cry, rate: 0.8 };
  const synth = SYNTH_BASE[base] ?? base;
  const fallback = pickVoice(bank, synth, random);
  return fallback && { ...fallback, rate: SYNTH_RATE[name] ?? (base === 'land' ? 0.85 : 1) };
}

/** One blow through a pack starts the same sound at every body at once, and a pile of motes chimes as one. Past three
 *  copies nothing is louder to the ear; only the limiter bites, and takes every other sound down with it. */
const AT_ONCE = 3, ONCE_MS = 60;
const bursts = new WeakMap<object, Map<string, { at: number; n: number }>>();
/** Whether `name` may start in `mix`, its audio context, at `now` (ms), counting it when it may. */
export function roomFor(mix: object, name: string, now = performance.now()) {
  let started = bursts.get(mix);
  if (!started) bursts.set(mix, (started = new Map()));
  const b = started.get(name);
  if (!b || now - b.at >= ONCE_MS) { started.set(name, { at: now, n: 1 }); return true; }
  return b.n < AT_ONCE && !!++b.n;
}

const STRUCK: Readonly<Record<string, 'bone' | 'stone' | undefined>> = { bone: 'bone', chitin: 'bone', stone: 'stone' };
/** A blow on a mob until the fight's own sounds are in, and one of a power's: bone and shell crack, rock knocks, the rest is flesh. */
export const hitVoice = (mobType: string): VoiceName => `hit:${STRUCK[materialOf(mobType)] ?? 'flesh'}`;

const HURT_GAP_MS = 550;
const SNARL_GAP_MS = 2500;
/** What a mob says when it is struck: its last breath, or a cry, at most one each HURT_GAP_MS so a flurry is not a chorus.
 *  Null while it holds its breath. A creature with no voice of its own is silent, and the blow still lands loud: its cry is
 *  the one name the bank may not have. */
export function painVoice(mob: { type: string; health: number; criedAt?: number }, now: number): VoiceName | null {
  if (mob.health <= 0) return `death:${mob.type}` as VoiceName;
  if (now - (mob.criedAt ?? -Infinity) < HURT_GAP_MS) return null;
  mob.criedAt = now;
  return `hurt:${mob.type}` as VoiceName;
}
export const noticeVoice = (mobType: string): VoiceName => `aggroGrowl:${mobType}`;
/** The snarl of a mob that has just noticed someone, or null when another has only now snarled: a pack turning is not a wall
 *  of growls, whoever's browser runs each of them. */
let snarledAt = -Infinity;
export function noticeCry(mobType: string, now: number): VoiceName | null {
  if (now - snarledAt <= SNARL_GAP_MS) return null;
  snarledAt = now;
  return noticeVoice(mobType);
}

const MATERIAL: Readonly<Record<string, string>> = Object.freeze({
  grass: 'dirt', dirt: 'dirt', sand: 'sand', snow: 'snow', wood: 'wood', leaves: 'leaves', cactus: 'leaves', glass: 'glass', lantern: 'glass',
});
/** The material of a block, by its name or its engine id: anything unlisted is stone, as ores and cobble are. */
export function blockMaterial(block: string | number) {
  return MATERIAL[typeof block === 'number' ? BLOCK_NAME[block] : block] ?? 'stone';
}
const PLACE: Readonly<Record<string, string>> = Object.freeze({ sand: 'dirt', snow: 'dirt', leaves: 'dirt' });
export const breakVoice = (block: string | number): VoiceName => `blockBreak:${blockMaterial(block)}`;
export const placeVoice = (block: string | number): VoiceName => { const m = blockMaterial(block); return `blockPlace:${PLACE[m] ?? m}`; };

/** Every block by name, for the test that no block is left without a voice. */
export const VOICED_BLOCKS = Object.freeze(Object.keys(BLOCK_ID).filter((n) => n !== 'air' && n !== 'water'));
