/**
 * The fight's sounds for the rest of the game, reached through fightLine.ts so that boot carries none of this: call each where
 * the thing happens. What they are made of is fightSound.ts, how they are played is fightMixer.ts, and the recordings are
 * fight.bin beside this, and fightLater.bin with what a first fight can do without (scripts/audio/bake-fight.py, banks.py).
 */
import bankUrl from './fight.bin?url'; // named by its content: the offline worker answers a plain name with the last build's file
import laterUrl from './fightLater.bin?url';
import manifest from './fightManifest.json';
import later from './fightManifestLater.json';
import { materialOf, sizeOf } from './bodies.ts';
import { EVENTS, on } from '../game/eventBus.ts';
import { firstBlow } from '../store/firstBlow.ts';
import { askAgain } from '../utils/askAgain.ts';
import { fightLine } from './fightLine.ts';
import { trimLead } from './recordedVoices.js';
import { packedTakes } from './takes.ts';
import { createFightMixer, type Desk, type FightMixer, type Grains, type Playing } from './fightMixer.ts';
import {
  ashSound, breaksSound, burstSound, darkSound, contactSound, dodgeSound, effortSound, fallSound, finishSound, gatherSound, huskSound, hurtSound, slashSound, staggerSound, swingSound, tellSound, wallSound,
  type Burst, type Grain, type Lit, type Voice, type Weapon, type Weight,
} from './fightSound.ts';
import type { Answer, BlowKind, Force, Material } from '../fight/types.ts';
import type { Triple } from '../types/place.ts';

const KIND: Readonly<Record<Weapon, BlowKind>> = { sword: 'edge', knives: 'edge', great: 'edge', axe: 'edge', spear: 'point', hammer: 'blunt', fists: 'blunt', claws: 'claw', bulk: 'blunt' };
const FORCE: Readonly<Record<Weapon, Force>> = { fists: 1, knives: 1, sword: 2, spear: 2, axe: 3, great: 4, hammer: 5, claws: 2, bulk: 4 };
const forceOf = (weapon: Weapon, weight: Weight) => Math.min(5, FORCE[weapon] + (weight === 'light' ? 0 : weight === 'heavy' ? 1 : 2)) as Force;

/** How hard a blow lands on the player, by the share of their full health it asks for (the tiers of game/hurtFeel.ts). */
const hurtForce = (share: number): Force => (share >= 0.25 ? 4 : share >= 0.12 ? 3 : share >= 0.05 ? 2 : 1);

type At = Triple | null;

export function createHearFight(mixer: FightMixer, clock: { readonly currentTime: number }) {
  // The swing in the player's own hand: what the next blow is struck with, and the air that stops on whom it meets.
  let own: { weapon: Weapon; weight: Weight; air: Playing } | null = null;
  const contact = (blow: { kind: BlowKind; force: Force }, material: Material, result: Answer, at: At, size = 1, lit: Lit | null = null) => {
    // A swing and a blow that began together have had no air yet: it goes on, well under the hit.
    own?.air.hush(12, clock.currentTime - own.air.since > 0.06 ? 0 : 0.3);
    mixer.play(contactSound(blow, material, result, size, lit), at, { blow: true });
  };
  return {
    /**
     * A swing: somebody else's takes a place, the player's own is `at` null. Start it about 70 ms before the edge can hurt,
     * when its air is loudest, and say in `landsIn` how many ms that is: the air drops out for the breath before the hit,
     * which is what a hit is heard against. `lit`: what the blade is alight with.
     */
    swing(weapon: Weapon, weight: Weight, at: At = null, landsIn: number | null = null, lit: Lit | null = null) {
      const air = mixer.play(swingSound(weapon, weight, lit), at, { gapAt: landsIn });
      if (!at) own = { weapon, weight, air };
    },
    /** A blow that met a body, a guard or a parry. */
    contact,
    /** The swing in the player's hand landing on a mob of this kind. */
    strikes(type: string, at: Triple, killed = false) {
      const blow = own ? { kind: KIND[own.weapon], force: forceOf(own.weapon, own.weight) } : { kind: 'blunt' as const, force: 2 as const };
      contact(blow, materialOf(type), killed ? 'killed' : 'hit', at, sizeOf(type));
    },
    /** What a body held bursts out of it (powers/). */
    burst: (el: Burst, size: number, at: At) => { mixer.play(burstSound(el, size), at, { blow: true }); },
    /** A blade of light leaves the sword. */
    slash: (size: number, at: At = null) => { mixer.play(slashSound(size), at); },
    /** A power meets a mob of this kind, as hard as `force`. */
    bites: (type: string, kind: BlowKind, force: Force, at: At, killed = false) => { mixer.play(contactSound({ kind, force }, materialOf(type), killed ? 'killed' : 'hit', sizeOf(type)), at, { blow: true }); },
    hurt: (force: Force, guarded = false) => { mixer.play(hurtSound(force, guarded)); },
    stagger: (at: At) => { mixer.play(staggerSound(), at); },
    finish: (part: 'drive' | 'pull', material: Material, at: At = null) => { mixer.play(finishSound(part, material), at); },
    fall: (force: Force, at: At, size = 1, ground: 'grass' | 'stone' | 'wood' = 'grass') => { mixer.play(fallSound(force, size, ground), at); },
    breaks: (at: At) => { mixer.play(breaksSound(), at, { blow: true }); },
    dark: (at: At) => { mixer.play(darkSound(), at); },
    ash: (at: At) => { mixer.play(ashSound(), at); },
    wall: (force: Force, at: At, size = 1) => { mixer.play(wallSound(force, size), at); },
    tell: (kind: 'quick' | 'heavy' | 'unguardable', at: At) => { mixer.play(tellSound(kind), at); },
    /** A great blow that is held for has reached a stage. */
    gathers: (stage: 1 | 2 | 3, weapon: Weapon, at: At = null) => { mixer.play(gatherSound(stage, weapon), at); },
    dodge: (at: At = null) => { mixer.play(dodgeSound(), at); },
    /** A voice: the hero's effort, or a husk's. */
    effort: (kind: 'light' | 'great' | 'hurt', voice: Voice = 'high', at: At = null) => { mixer.play(effortSound(kind, voice), at); },
    husk: (kind: 'windup' | 'struck' | 'falls', at: At, size = 1) => { mixer.play(huskSound(kind, size), at); },
  };
}
export type HearFight = ReturnType<typeof createHearFight>;

/** Fetches one half of the bank, and unpacks the first take of each grain. A take that does not decode is left out, and a grain with none is silent in its blow. */
export async function loadGrains(ctx: Pick<BaseAudioContext, 'decodeAudioData' | 'createBuffer'>, get: typeof fetch = fetch, rest = false): Promise<Grains | null> {
  const [url, { bytes: whole, voices }] = rest ? [laterUrl, later] : [bankUrl, manifest], res = await get(url);
  const bytes = res.ok ? await res.arrayBuffer() : null;
  if (bytes?.byteLength !== whole) return null; // a host's fallback page, or another build's bank
  const grains: Grains = {};
  await Promise.all((Object.entries(voices) as [Grain, [number, number][]][]).map(async ([name, takes]) => {
    const made = await packedTakes(takes.length, (i) => ctx.decodeAudioData(bytes.slice(takes[i]![0], takes[i]![0] + takes[i]![1])).then((b) => trimLead(ctx, b), () => null), true);
    if (made) grains[name] = made;
  }));
  return Object.keys(grains).length ? grains : null;
}

/** SoundManager calls this once a context, with its gains, and again when it throws: the bank did not come. `health` is the player's full health, to know a scratch from a blow. */
export async function openFightAudio(desk: Omit<Desk, 'grains'>, { ear, health }: { ear: () => Triple | null; health: () => number }) {
  const grains = await loadGrains(desk.ctx);
  if (!grains) throw new Error('fight.bin did not come');
  // What a first fight can do without, each a layer of a blow, joins the same grains.
  void firstBlow().then(() => askAgain(async () => { const more = await loadGrains(desk.ctx, fetch, true); if (!more) throw new Error('fightLater.bin did not come'); Object.assign(grains, more); })).catch((e) => console.warn(e));
  const hear = createHearFight(createFightMixer({ ...desk, grains }, { ear }), desk.ctx);
  if (!fightLine.hear) on(EVENTS.playerHurt, (_from, amount) => fightLine.hear?.hurt(hurtForce(amount / (health() || 100))));
  fightLine.hear = hear;
}
