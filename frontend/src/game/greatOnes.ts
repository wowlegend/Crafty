// greatOnes.ts: what is the same of everyone who has a name and a bar: a cave's giant, a mission's keeper, the last one at a
// shrine, the Shadow Dragon. Pure.
//
// Its hide is in ten plates, and its bar shows them. One moment of blows, a heavy and all that goes off with it, breaks one
// plate at most: what would have gone further rings on the next and goes into its balance instead. Its balance is the line
// under the bar: blows fill it, a blow into a raised arm more, a parry most of all, and full, it is down on one knee and open.
// Nothing else holds it still, so no string of spells ends a fight that never began. What is said to come off always does.
import type { Mob } from '../ecs/entity.ts';

export const PLATES = 10;
/** The moment one plate stands for: a plate's worth of room comes back over so long. */
export const MOMENT_MS = 2000;
/** And for a lord of the dark, which has its natures and no balance: while it is whole, and while an answer to one of them has it open. One in the hands of a hero who had grown for two
 *  evenings was dead in nine seconds, its natures never met. */
export const LORD_MOMENT_MS = Object.freeze({ whole: 3000, open: 1700 });
/** What is past a plate still scratches the next: this share of it, and no deeper in one moment than that much of a plate. */
const SCRATCH = 0.08, DEEPEST = 0.3;

/** What of the moment is on the record of a great one: how much has come off in it, as a share of its whole health, and when that was reckoned. */
export interface Plated { took?: number; tookAt?: number }

/** What of `share`, of its whole health, gets through at `now`, and what rang on the plate behind; `cracked` when this blow is what
 *  broke the plate. The last plate has nothing behind it. */
export function throughPlate(e: Plated, share: number, left: number, now: number, moment = MOMENT_MS): { through: number; rang: number; cracked: boolean } {
  const plate = 1 / PLATES;
  const took = Math.max(0, (e.took ?? 0) - plate * Math.max(0, now - (e.tookAt ?? -Infinity)) / moment);
  e.tookAt = now;
  if (left <= plate * 0.5) { e.took = took; return { through: share, rang: 0, cracked: false }; }
  const room = Math.max(0, plate - took);
  if (share <= room) { e.took = took + share; return { through: share, rang: 0, cracked: false }; }
  const rang = share - room, scratch = Math.min(rang * SCRATCH, Math.max(0, plate * (1 + DEEPEST) - took - room));
  e.took = took + room + scratch;
  return { through: room + scratch, rang, cracked: room > plate * 0.15 };
}

/** Its balance, in light blows of whoever strikes: what fills it, how fast it steadies, how long it is down and how long it then stands firm. */
export const BALANCE = Object.freeze({
  /** No one blow fills more of it than this: it is three or four good answers at the least. */
  most: 0.26, counter: 1.6, parry: 0.34, dodge: 0.13,
  steadyAfterMs: 4500, steadyPerS: 0.05, downMs: 3200, firmMs: 9000,
  /** What a parry or a perfect dodge wins by itself: time for one answer. */
  opensMs: 750,
});
type Balanced = Pick<Mob, 'great' | 'balance' | 'balanceAt' | 'downUntil' | 'firmUntil' | 'windupUntil' | 'staggerUntil'>;
/** Its balance as it stands at `now`, 0 to 1. */
export const balanceNow = (e: Pick<Mob, 'balance' | 'balanceAt'>, now: number) =>
  Math.max(0, (e.balance ?? 0) - Math.max(0, now - (e.balanceAt ?? 0) - BALANCE.steadyAfterMs) / 1000 * BALANCE.steadyPerS);
export const isDown = (e: Pick<Mob, 'downUntil'>, now: number) => (e.downUntil ?? 0) > now;

/** It is held, and by what may hold it: its own waking, the trick that opens it, its balance. */
export function holdGreat(e: Balanced, until: number) {
  e.downUntil = Math.max(e.downUntil ?? 0, until);
  e.staggerUntil = Math.max(e.staggerUntil ?? 0, until);
  e.windupUntil = 0;
}

/** `amount` of its balance goes, at `now`: whether that was the last of it. */
export function tips(e: Balanced, amount: number, now: number): boolean {
  if (isDown(e, now) || (e.firmUntil ?? 0) > now) return false;
  e.balance = balanceNow(e, now) + Math.min(BALANCE.most, amount);
  e.balanceAt = now;
  if (e.balance < 1) return false;
  e.balance = 0;
  e.firmUntil = now + BALANCE.downMs + BALANCE.firmMs;
  holdGreat(e, now + BALANCE.downMs);
  return true;
}
/** Turned away, or slipped: it stumbles, and its balance goes with it. True when that brought it down. */
export function answered(e: Balanced, how: 'parry' | 'dodge', now: number): boolean {
  const fell = tips(e, BALANCE[how], now);
  if (!fell && !isDown(e, now)) holdGreat(e, now + BALANCE.opensMs);
  return fell;
}

/** How much gentler one is that has beaten the same player `fell` times: told by nobody, and gone once it is beaten. */
export const eased = (fell: number | undefined) => Math.max(0.55, 1 - 0.13 * Math.max(0, fell ?? 0));
