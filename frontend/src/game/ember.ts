/**
 * ember.ts — the one Aspect meter (DECISIONS 2026-10-28 W1-H item 5). Pure: no store, no React.
 *
 * Day kills by the player's own hand and building by day fill it; the four Aspect verbs spend it at the prices below;
 * dawn empties it (the store's setGameTime). Building is capped per day because, with placement
 * costed, a place-and-break loop costs nothing but clicks. Kills are not capped: each one is a fight with a live mob.
 */
import { bankForKill } from './mobBank.ts';
import { isPlainObject } from './saveSchema.ts';
import { KEY_MAP, type AspectVerb } from './keyMap.ts';
import type { Line } from '../i18n/i18n.ts';
import type { NoticeVars } from '../store/gameState.ts';

export const EMBER_MAX = 100;

export const ROAR_COST = 100; // the roar takes a full bar
export const GRAB_COST = 25;
export const SNARE_COST = 35;
export const FUSE_COST = 50;
export const IMBUE_COST = 30;

export const PLACE_GAIN = 2; // per placement action, not per cell: a footprint is one action

// At least the dearest of the cheap verbs, so a day of building alone pays for any one grab, bind or imbue; below the
// fuse and the roar, so the free loop can never pay for those.
export const DAILY_BUILD_CAP = 40;

/** Rounded and clamped to [0, EMBER_MAX]; anything that is not a finite number reads 0. */
export function clampEmber(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(EMBER_MAX, Math.round(v)));
}

export function canAfford(ember: number, cost: number) {
  return clampEmber(ember) >= cost;
}

/** What a player kill of `mobType` pays: its bank by day, half of it at night, so a long night's fighting brings its powers back. */
export function emberForKill(mobType: string, isDay: boolean) {
  return isDay ? bankForKill(mobType) : Math.ceil(bankForKill(mobType) / 2);
}

export function emberForPlace(isDay: boolean) {
  return isDay ? PLACE_GAIN : 0;
}

export interface BuildDay { night: number; built: number }

/**
 * A saved build-day record, sanitized. `night` is the night count of the day it belongs to (during day k the store's
 * nightCount reads k, so it names the day); `built` is the ember building has put in the bar that day.
 */
export function readBuildDay(raw: unknown): BuildDay {
  if (!isPlainObject(raw)) return { night: 0, built: 0 };
  const night = typeof raw.night === 'number' && Number.isFinite(raw.night) ? Math.max(0, Math.floor(raw.night)) : 0;
  const built = typeof raw.built === 'number' && Number.isFinite(raw.built)
    ? Math.max(0, Math.min(DAILY_BUILD_CAP, Math.round(raw.built)))
    : 0;
  return { night, built };
}

/** How much building may still add on the day named by `night`. A record from another day counts as empty. */
export function dailyCap(record: BuildDay | null | undefined, night: number) {
  const r = readBuildDay(record);
  return r.night === night ? DAILY_BUILD_CAP - r.built : DAILY_BUILD_CAP;
}

/**
 * One placement action's accrual: `{ ember, record }` after it. The allowance is charged with what ENTERED the bar, so a
 * placement at a full bar spends none of it. When nothing enters (night, the day's allowance spent, a full bar) the
 * record given comes back as the same object: the store keeps it, and App's autosave trigger compares it by identity.
 */
export function accrueBuild(ember: number, record: BuildDay, night: number, isDay: boolean): { ember: number; record: BuildDay } {
  const before = clampEmber(ember);
  const gain = Math.min(emberForPlace(isDay), dailyCap(record, night));
  const after = gain > 0 ? clampEmber(before + gain) : before;
  if (after === before) return { ember: before, record };
  const r = readBuildDay(record);
  const built = (r.night === night ? r.built : 0) + (after - before);
  return { ember: after, record: { night, built } };
}

const RETIRED_BANKS = ['ferocityBanked', 'kineticBanked', 'soulBanked', 'resonanceBanked'];

/** The four retired Aspect banks added into one bar: each clamped as its own load clamped it, then the sum. */
export function migrateBanks(progression: unknown) {
  if (!isPlainObject(progression)) return 0;
  return clampEmber(RETIRED_BANKS.reduce<number>((sum, key) => sum + clampEmber(progression[key]), 0));
}

/**
 * A save's ember. A save that has the key is read as is; one that predates the bar gets its four banks summed. The
 * tombstone writes the retired banks back on every save, so reading them again would refill an emptied bar. A save with
 * no progression slice predates the banks too and has no ember of its own: it reads 0, never the session's, which
 * belongs to whichever world was played before it.
 */
export function emberFromSave(progression: unknown) {
  if (!isPlainObject(progression)) return 0;
  if (Object.prototype.hasOwnProperty.call(progression, 'ember')) return clampEmber(progression.ember);
  return migrateBanks(progression);
}

/** The ranks taken, by talent (store unlockedTalents). */
type Ranks = Readonly<Record<string, number>> | null | undefined;
const PRICE: Record<AspectVerb, number> = { grab: GRAB_COST, imbue: IMBUE_COST, snare: SNARE_COST, roar: ROAR_COST };

/**
 * What the fire can pay for (ui/hud/Vitals.jsx): one per Aspect verb unlocked, in ascending price. Which talent
 * unlocks a verb is KEY_MAP's (its verb rows); the fuse rides the snare's key and talent.
 */
export function emberMarks(unlockedTalents: Ranks) {
  const out: { verb: AspectVerb | 'fuse'; cost: number }[] = [];
  for (const r of KEY_MAP) {
    const { verb } = r;
    if (!verb || !r.talent || !((unlockedTalents?.[r.talent] ?? 0) > 0)) continue;
    out.push({ verb, cost: PRICE[verb] });
    if (r.verb === 'snare') out.push({ verb: 'fuse', cost: FUSE_COST });
  }
  return out.sort((a, b) => a.cost - b.cost);
}

/**
 * The dusk warning (ui/DuskWarning.jsx): once the roar is unlocked it adds that a full bar wakes the beast, on its key
 * where there is a keyboard. On touch the roar is a sector of the Aspect ring, so the line names no key there.
 */
export function duskNotice(unlockedTalents: Ranks, touch = false): { key: Line; vars?: NoticeVars } {
  const roar = KEY_MAP.find((r) => r.verb === 'roar');
  if (!roar?.talent || !((unlockedTalents?.[roar.talent] ?? 0) > 0)) return { key: 'notice.dusk' };
  return { key: 'notice.dusk.roar', vars: { how: touch ? '' : { key: 'notice.keyHint', vars: { key: roar.key } } } };
}
