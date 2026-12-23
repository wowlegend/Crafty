import { BLOCK_ID, BLOCK_NAME } from '../world/blockIds.js';

// voicePick.js: which take of a sound plays. The game asks for a voice by name, with what it is made of after a colon
// ('hit:bone', 'footstep:snow'). The bank starts as the synth voices (audio/synthVoices.js) and gains the recorded ones once
// they have loaded (audio/recordedVoices.js), so a name with a material falls back to the synth voice before the colon.

/** The synth footstep has one timbre, so its material was a playback rate. A landing is a lower, firmer step. */
const SYNTH_RATE = {
  'footstep:stone': 0.8, 'footstep:snow': 1.25, 'footstep:sand': 0.95, 'footstep:grass': 1.05, 'footstep:dirt': 1.05, 'footstep:wood': 1.05,
  'land:stone': 0.7,
  'blockBreak:stone': 0.6, 'blockBreak:wood': 1.3, 'blockPlace:stone': 0.7, 'blockPlace:wood': 1.2,
};
const SYNTH_BASE = { land: 'footstep' };

/**
 * The buffer to play for `name` and the rate its own voice asks for, or null when the bank has neither it nor its base.
 * A recorded voice is `{ takes }`: a take is never played twice running, because the ear catches a repeat before anything else.
 */
export function pickVoice(bank, name, random = Math.random) {
  const own = bank?.[name];
  if (own?.takes) {
    const n = own.takes.length;
    const i = n < 2 || own.last === undefined ? Math.floor(random() * n) : (own.last + 1 + Math.floor(random() * (n - 1))) % n;
    own.last = i;
    return { buffer: own.takes[i], rate: 1 };
  }
  if (own) return { buffer: own, rate: 1 };
  const base = name.split(':')[0];
  if (base === name) return null;
  const cry = base === 'death' && pickVoice({ hurt: bank?.[`hurt:${name.slice(6)}`] }, 'hurt', random); // no last breath of its own: its cry, lower
  if (cry) return { ...cry, rate: 0.8 };
  const synth = SYNTH_BASE[base] ?? base;
  const fallback = pickVoice(bank, synth, random);
  return fallback && { buffer: fallback.buffer, rate: SYNTH_RATE[name] ?? (base === 'land' ? 0.85 : 1) };
}

/** One blow through a pack starts the same sound at every body at once, and a pile of motes chimes as one. Past three
 *  copies nothing is louder to the ear; only the limiter bites, and takes every other sound down with it. */
const AT_ONCE = 3, ONCE_MS = 60;
const bursts = new Map();
/** Whether `name` may start at `now` (ms), counting it when it may. */
export function roomFor(name, now = performance.now()) {
  const b = bursts.get(name);
  if (!b || now - b.at >= ONCE_MS) { bursts.set(name, { at: now, n: 1 }); return true; }
  return b.n < AT_ONCE && !!++b.n;
}

const BONE = new Set(['skeleton', 'spider', 'skitterling']);
/** What a mob is made of, to the ear: bone and shell crack, the brute's hide is rock, the rest is flesh. */
export const hitVoice = (mobType) => `hit:${BONE.has(mobType) ? 'bone' : mobType === 'moss_brute' ? 'stone' : 'flesh'}`;

/** What a mob says when it is struck: its last breath, or a cry, at most one each HURT_GAP_MS so a flurry is not a chorus.
 *  Null while it holds its breath. A creature with no voice of its own (hit, not hurt) is silent: the blow still lands loud. */
const HURT_GAP_MS = 550;
export function painVoice(mob, now) {
  if (mob.health <= 0) return `death:${mob.type}`;
  if (now - (mob.criedAt ?? -Infinity) < HURT_GAP_MS) return null;
  mob.criedAt = now;
  return `hurt:${mob.type}`;
}
export const noticeVoice = (mobType) => `aggroGrowl:${mobType}`;

const MATERIAL = Object.freeze({
  grass: 'dirt', dirt: 'dirt', sand: 'sand', snow: 'snow', wood: 'wood', leaves: 'leaves', cactus: 'leaves', glass: 'glass', lantern: 'glass',
});
/** The material of a block, by its name or its engine id: anything unlisted is stone, as ores and cobble are. */
export function blockMaterial(block) {
  return MATERIAL[typeof block === 'number' ? BLOCK_NAME[block] : block] ?? 'stone';
}
const PLACE = Object.freeze({ sand: 'dirt', snow: 'dirt', leaves: 'dirt' });
export const breakVoice = (block) => `blockBreak:${blockMaterial(block)}`;
export const placeVoice = (block) => { const m = blockMaterial(block); return `blockPlace:${PLACE[m] ?? m}`; };

/** Every block by name, for the test that no block is left without a voice. */
export const VOICED_BLOCKS = Object.freeze(Object.keys(BLOCK_ID).filter((n) => n !== 'air' && n !== 'water'));
