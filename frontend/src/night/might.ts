// might.ts: how strong the people in the world are, so a night can meet them.
//
// A level is quick to come by day (four before the first dusk), and a night that asked only what its number says was cut down
// before it did anything. So a siege reads its players: their light blow, and the damage they stand up to.
import type { GameState } from '../store/gameState.ts';
import type { Player } from '../net/players.ts';
import type { Flat } from '../types/place.ts';
import { deriveMaxStats, levelAttributes } from '../game/progression.ts';
import { EQUIPMENT_STATS, getWeaponBaseDamage } from '../game/equipment.ts';
import { computeEffective } from '../game/progression.ts';
import { STARTING_BLADE } from '../game/startingBag.ts';
import { playerBlow } from '../combat/damage.js';
import { eased } from '../game/greatOnes.ts';
import { shareOf } from '../game/vigil.ts';

/** Times what a player has at level 1 with the sword they wake with: the blow they give, and the damage they stand up to. */
export interface Might { hit: number; hold: number }
export const NOVICE: Might = Object.freeze({ hit: 1, hold: 1 });

const FIRST = computeEffective(levelAttributes(1), { weapon: STARTING_BLADE }, EQUIPMENT_STATS);
const FIRST_BLOW = getWeaponBaseDamage(STARTING_BLADE) + FIRST.strength * 1.5;
const FIRST_HEALTH = deriveMaxStats(1, FIRST).maxHealth;

/** The light blow of whoever is here, their mean, times a beginner's. */
export const blowsOf = (s: GameState, here: readonly Partial<Pick<Player, 'self' | 'level' | 'weapon'>>[]) =>
  here.reduce((n, p) => n + (p.self !== false ? playerBlow(s) : getWeaponBaseDamage(p.weapon) + levelAttributes(p.level ?? 1).strength * 1.5), 0) / Math.max(1, here.length) / FIRST_BLOW;

/** The highest level a person comes to, for one that nobody can check; and this near the Hearth somebody has to do with its night, metres. */
const HIGHEST = 30;
export const NEAR_M = 60;
/** The light blow of somebody whose page only says what they are. */
export const toldBlow = (p: Partial<Pick<Player, 'level' | 'weapon'>>) => getWeaponBaseDamage(p.weapon) + levelAttributes(Math.min(HIGHEST, p.level ?? 1)).strength * 1.5;
/** Strangers, met as one: the blow is the middle one of theirs who stand by the Hearth (`from` it), so that no one of them, who may say anything of themselves,
 *  makes the night what it is for the others. */
export function strangersMight(here: readonly Pick<Player, 'level' | 'weapon' | 'x' | 'z'>[], from: Flat): Might {
  const near = here.filter((p) => Math.hypot(p.x - from.x, p.z - from.z) < NEAR_M), all = near.length ? near : here;
  if (!all.length) return NOVICE;
  const blows = all.map(toldBlow).sort((a, b) => a - b), level = Math.min(HIGHEST, ...all.map((p) => p.level ?? 1));
  return { hit: Math.max(1, blows[(blows.length - 1) >> 1] / FIRST_BLOW), hold: Math.max(1, deriveMaxStats(level, levelAttributes(level)).maxHealth / FIRST_HEALTH) };
}

/** What a night asks: as hard as which, the share of its monsters that comes, and how fast the fire goes, times what it does at home. */
export interface Asks { night: number; share: number; drains: number }
/** The night that strangers by the Hearth can hold when it is their `night`th, and the `share` of its monsters that come: nobody chose this night, so one who
 *  stands there alone on their first level has a first night, with about half of it, and a fire that `drains` slower. A second one there brings the next night of theirs, and so on. */
export function strangersNight(here: readonly Pick<Player, 'level' | 'x' | 'z'>[], from: Flat, night: number): Asks {
  const near = here.filter((p) => Math.hypot(p.x - from.x, p.z - from.z) < NEAR_M), n = Math.max(1, near.length), all = near.length ? near : here;
  const level = all.map((p) => p.level ?? 1).sort((a, b) => a - b)[all.length >> 1] ?? 1;
  return { night: level < GROWN ? Math.min(night, level + n - 1) : night, ...(level < GROWN ? { share: Math.min(1, 0.25 * (1 + n)), drains: Math.min(1, 0.25 * n - 0.1) } : { share: 1, drains: 1 }) };
}
/** The people among them, who the night is for, or all when none is one: a program that stands by the fire and waits is nobody to send more monsters for. */
export function folk(all: readonly Player[]): readonly Player[] { const people = all.filter((p) => !p.agent); return people.length ? people : all; }
/** From this level on they are asked what anybody is. */
const GROWN = 8;

/** What a night at home asks of those whose fire went out in the last `lost` nights running: fewer monsters, and a fire that goes slower. Each night asks
 *  more than the one before, so without this whoever lost one met a harder one next. It is what a great one does for whom it has beaten (game/greatOnes.ts). */
export const homeNight = (night: number, lost: number | undefined): Asks => ({ night, share: eased(lost), drains: eased(lost) });
/** What a night asks where friends hold it round one fire (game/vigil.ts): sized by how many they are. */
export const vigilNight = (night: number, lost: number | undefined, people: number): Asks => ({ night, share: shareOf(people) * eased(lost), drains: eased(lost) });
/** What those nights are counted under, among the player's other falls (store fellTo). */
export const FIRE_LOST = 'fire';

/** Whoever is here, met as one: the blow is their mean, and what they stand up to is the frailest one's, so a friend on their
 *  first day is not killed by what suits their host. A friend's armour is not known here. */
export function mightOf(s: GameState, here: readonly Partial<Pick<Player, 'self' | 'level' | 'weapon'>>[]): Might {
  let blows = 0, hold = Infinity;
  for (const p of here) {
    const own = p.self !== false;
    const stats = own ? s.getEffectiveAttributes() : levelAttributes(p.level ?? 1);
    blows += own ? playerBlow(s) : getWeaponBaseDamage(p.weapon) + stats.strength * 1.5;
    hold = Math.min(hold, (own ? s.maxHealth : deriveMaxStats(p.level ?? 1, stats).maxHealth) * (1 + (stats.armor || 0) / 100));
  }
  return here.length ? { hit: Math.max(1, blows / here.length / FIRST_BLOW), hold: Math.max(1, hold / FIRST_HEALTH) } : NOVICE;
}

/** What of a store tells how strong its player is, and how often a great one has beaten them. */
export type Reads = Partial<Pick<GameState, 'level' | 'equipment' | 'weaponTemper' | 'getEffectiveAttributes' | 'maxHealth' | 'fellTo'>>;
/** How far a great one follows the people who wake it: a better sword still cuts it down sooner, and more health still stands longer. */
const FOLLOWS = Object.freeze({ hit: 0.88, hold: 0.88, eachMore: 0.6 });
/**
 * A great one for whoever is here, met as it wakes: `blows` light blows of theirs long, and `share` of the health of the frailest is what
 * its plainest blow costs them. `key` is what their falls to it are counted under: it is a little gentler to one it has beaten more than once.
 */
export function madeFor(s: Reads, here: readonly Player[], { blows, share }: { blows: number; share: number }, key: string) {
  const { hit, hold } = s.getEffectiveAttributes && s.maxHealth ? mightOf(s as GameState, here.length ? here : [{ self: true }]) : NOVICE;
  const more = 1 + FOLLOWS.eachMore * Math.max(0, here.length - 1), by = eased(s.fellTo?.[key]);
  return { health: Math.round(blows * FIRST_BLOW * hit ** FOLLOWS.hit * more * by), damage: Math.max(1, Math.round(share * FIRST_HEALTH * hold ** FOLLOWS.hold * by)) };
}

/** What a common monster's health and damage are multiplied by for whoever is here: less than they have grown, so that growing is felt. */
export function metBy(s: Reads, here: readonly Player[]) {
  const { hit, hold } = s.getEffectiveAttributes && s.maxHealth ? mightOf(s as GameState, here.length ? here : [{ self: true }]) : NOVICE;
  return { tough: hit ** 0.75, fierce: hold ** 0.65 };
}
