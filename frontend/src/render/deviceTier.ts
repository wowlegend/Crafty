// deviceTier.ts — which quality tier this device opens on. The first visit starts on a guess and measures the card behind
// the title (deviceTest.ts); the speed is kept, so every later visit opens on the right tier at once. The tier is the best
// whose frame would keep the card busy for only a part of a 60th of a second, at this screen's own pixels: a card run flat
// out holds 60 for a minute, then a phone gets hot and dims, and a laptop's fans start. What play finds counts for more
// than the test: a tier the governor had to leave is not tried again for a few days.
import { selectTier, readDeviceSignals, graphicsLostAt } from './quality.ts';
import { pixelBudgetDpr, shadedShare } from './pixelBudget.ts';
import type { Tier } from './tierGovernor.ts';
import type { gpuSpeed } from './deviceTest.ts';

export interface Screen { cssWidth: number; cssHeight: number; devicePixelRatio: number; touch: boolean }
/** `sure`: from a test that a busy page cannot fool. One without it may be far too low: it opens this visit and is asked again. */
interface Kept { speed: number; at: number; sure?: boolean; left?: Tier; until?: number }

export const DEVICE_KEY = 'crafty_device', EASED_KEY = 'crafty_eased';
/** Measured again after this long: a browser or a system update can change what a card does. */
const SPEED_DAYS = 30;
const LEFT_DAYS = 3;
const DAY = 86400000;

/** What a frame asks of the card, in deviceTest.ts's units (millions of pixel rounds): whatever its size, and for each
 *  million pixels shaded. Estimates, until scripts/perf/card.mjs has timed the card alone on an M1. */
const ASKS: Record<'med' | 'high', readonly [fixed: number, perMpx: number]> = { med: [12, 9], high: [35, 30] };
/** Of a card this slow, in the test's units, even the lowest tier asks more than two frames' time on a small laptop's screen: scripts/perf/card.mjs has it at some 110 over the
 *  speed. Its first visit does not come down to thin grass and fewer points one slow second after another: it opens there. */
const SLOW = 3;
/** The part of a 60 Hz frame the card may be busy: less on battery and with no fan. */
const SHARE = { touch: 0.4, desk: 0.6 };
const FRAME_MS = 1000 / 60;

const below = { high: 'med', med: 'low', low: 'low' } as const;
const rank = { low: 0, med: 1, high: 2 };
const lower = (a: Tier, b: Tier): Tier => (rank[a] <= rank[b] ? a : b), higher = (a: Tier, b: Tier): Tier => (rank[a] > rank[b] ? a : b);

/** PURE. How long a frame of `tier` keeps a card of this speed busy, ms. */
export function cardMs(tier: 'med' | 'high', speed: number, screen: Screen): number {
  const px = screen.cssWidth * screen.cssHeight * pixelBudgetDpr({ tier, ...screen }) ** 2;
  return (ASKS[tier][0] + ASKS[tier][1] * (px * shadedShare(px) / 1e6)) / speed;
}

/** PURE. The best tier a card of this speed holds on this screen with room to spare. */
export function tierFor(speed: number, screen: Screen): Tier {
  const most = FRAME_MS * (screen.touch ? SHARE.touch : SHARE.desk);
  for (const tier of ['high', 'med'] as const) if (cardMs(tier, speed, screen) <= most) return tier;
  return 'low';
}

const readScreen = (): Screen => ({
  cssWidth: globalThis.innerWidth ?? 1280, cssHeight: globalThis.innerHeight ?? 800, devicePixelRatio: globalThis.devicePixelRatio ?? 1,
  touch: globalThis.matchMedia?.('(pointer: coarse)')?.matches ?? false,
});

function kept(storage: Storage | undefined): Kept | null {
  try {
    const v = JSON.parse(storage?.getItem(DEVICE_KEY) ?? 'null');
    return v && Number.isFinite(v.speed) && v.speed > 0 && Number.isFinite(v.at) ? v : null;
  } catch { return null; }
}
function keep(storage: Storage | undefined, v: Kept) {
  try { storage?.setItem(DEVICE_KEY, JSON.stringify(v)); } catch { /* a full or private store: measured again next time */ }
}
/** This origin's storage, or undefined where the browser blocks it. */
export const own = (): Storage | undefined => { try { return window.localStorage; } catch { return undefined; } };

/** The card's measured speed, or null where none is kept. */
export const cardSpeed = (storage = own()): number | null => kept(storage)?.speed ?? null;

/** The tier to open on, and whether it was measured rather than guessed. */
export function openingTier(storage = own(), now = Date.now(), screen = readScreen()): { tier: Tier; measured: boolean } {
  return tierOf(kept(storage), now, screen);
}
function tierOf(k: Kept | null, now: number, screen = readScreen()): { tier: Tier; measured: boolean } {
  const guess = selectTier(readDeviceSignals());
  if (!k) return { tier: guess, measured: false };
  let tier = higher(tierFor(k.speed, screen), guess); // the guess has been played on, the estimate has not
  if (k.left && now < (k.until ?? 0)) tier = lower(tier, below[k.left]);
  const lost = graphicsLostAt();
  return { tier: lost ? lower(tier, below[lost]) : tier, measured: true };
}

let strain: boolean | null = null;
/** Whether play here had to leave the middle tier or was too slow at the lowest, or the card is known to be: then the lowest is the cheapest there is, thin grass and all (sward/crowns.ts thickOn). */
export function strained(storage = own(), now = Date.now()): boolean {
  if (strain === null) { const k = kept(storage); strain = (!!k?.sure && k.speed < SLOW) || (!!k?.left && k.left !== 'high' && now < (k.until ?? 0)) || (graphicsLostAt() ?? 'high') !== 'high'; }
  return strain;
}

/** The governor stepped down from `tier` in play, or would have where it is the lowest: that is for the next visit. */
export function leftTier(tier: Tier, storage = own(), now = Date.now()) {
  if (tier === 'med') strain = true;
  const k = kept(storage);
  if (!k) return; // a guess, and the governor's own memory of the session is enough
  const still = k.left && now < (k.until ?? 0) ? lower(k.left, tier) : tier;
  keep(storage, { ...k, left: still, until: now + LEFT_DAYS * DAY });
}

/** The share of its points the world was shaded at here, at the lowest tier: the next visit begins there and does not have to come down to it again.
 *  By itself, since a browser whose card cannot be asked has no speed to keep it beside. */
export function easedTo(share: number, storage = own(), now = Date.now()) {
  try { storage?.setItem(EASED_KEY, JSON.stringify({ share, until: now + LEFT_DAYS * DAY })); } catch { /* as in keep */ }
}
/** The share a visit that opens on `tier` begins at. */
export function openingShare(tier: Tier, storage = own(), now = Date.now()): number {
  if (tier !== 'low') return 1;
  try {
    const v = JSON.parse(storage?.getItem(EASED_KEY) ?? 'null');
    if (v?.share > 0 && now < v.until) return Math.min(1, v.share);
  } catch { /* as if none were kept */ }
  const k = kept(storage);
  return k?.sure && k.speed < SLOW ? 0.5 : 1;
}

/** Whether the kept speed may stand: nobody has to ask the card. */
export function cardKnown(storage = own(), now = Date.now()): boolean {
  const k = kept(storage);
  return !!k?.sure && now - k.at < SPEED_DAYS * DAY;
}

/** Asks the card where no answer is kept, or an old one. The tier it can hold, or null with nothing new to say. */
export async function measureDevice(measure: typeof gpuSpeed, gpu: GPU | undefined, storage = own(), now = Date.now()): Promise<Tier | null> {
  if (cardKnown(storage, now)) return null;
  const speed = await measure(gpu);
  if (speed === null) return null;
  const k = { ...kept(storage), speed, at: now, sure: true };
  keep(storage, k);
  strain = null;
  return tierOf(k, now).tier; // not read back: a store that is full kept nothing
}
