// runDiary.ts: a short record of how well each visit ran on this device, kept on it and sent nowhere. A phone or a laptop
// that stutters does so away from anyone who could measure it; Settings > How it ran (ui/menu/HowItRan.tsx) reads this back.
// render/DiaryKeeper.tsx tells it of every frame drawn in play. A frame costs a few additions: the times go into a fixed
// histogram, never a list, and storage is written between frames, at most every KEEP_MS and when the page goes away.
import type { Tier } from './tierGovernor.ts';

export const DIARY_KEY = 'crafty_run_diary';
export const KEEP_MS = 5000; // what a page that is ended without a word can be behind by
/** Visits kept. */
export const KEPT = 8;
/** Away this long and the next frame opens a new record: a phone keeps a page for days. */
const BREAK_MS = 30 * 60_000;
/** Below this and with nothing gone wrong, a visit says nothing. */
const WORTH_MS = 3000;
/** A longer gap is a machine that slept, not a frame. */
const ASLEEP_MS = 20_000;
/** Written this recently, a visit with no goodbye is another window still open. */
const FRESH_MS = 3 * KEEP_MS;
const LONG_MS = 50;
const MINUTE = 60_000;
const MOVES = 12;
const SAID = 3;

/** What the device and the picture were, read when the record is written. */
export interface Facts {
  /** The best tier the card was measured to hold, and its measured speed (deviceTier.ts), where there is one. */
  ceiling: Tier; speed: number | null;
  renderer: string; canvas: [w: number, h: number]; dpr: number; screen: [w: number, h: number, ratio: number]; touch: boolean;
  /** Frames a second, 0 = no limit. */
  cap: number;
}
/** One visit. Times are ms, but `at`: seconds of play. */
export interface Run {
  start: number; played: number; frames: number; avg: number; p99: number; worst: number; worstAt: number; long: number;
  /** A frame in the second and third minutes, and in the last two or three. Null until there are enough to compare. */
  early: number | null; late: number | null;
  tier: Tier; moves: [tier: Tier, at: number][];
  losses: number; errors: number; said: [what: string, at: number][];
  /** False once the page is gone without having said so: a phone that ran out of memory says nothing. */
  closed: boolean;
  /** Since when the page is out of sight, null once it is seen again or has said that it goes: a phone ends a page behind another app with no word to it. */
  hidden?: number | null;
  /** When this was last written: an open page writes every KEEP_MS. */
  wrote: number;
  /** What was going on when this was last written, in English: for whoever looks for the cause. */
  doing: string;
  device: Facts;
}

// Half a millisecond a bin to 100 ms, 10 ms a bin to 1.1 s, and one for all that is longer.
const FINE = 200;
const BINS = FINE + 100 + 1;
const binOf = (ms: number) => (ms < 100 ? Math.floor(ms * 2) : Math.min(BINS - 1, FINE + Math.floor((ms - 100) / 10)));
const binEnd = (i: number) => (i < FINE ? (i + 1) / 2 : i < BINS - 1 ? 100 + (i - FINE + 1) * 10 : Infinity);

function newTally(start: number, losses: number) {
  return {
    start, ms: 0, frames: 0, worst: 0, worstAt: 0, long: 0, bins: new Uint32Array(BINS),
    earlyMs: 0, earlyN: 0, minute: 0, lateMs: new Float64Array(3), lateN: new Uint32Array(3),
    tier: 'low' as Tier, now: 'low' as Tier, moves: [] as Run['moves'],
    lossesBefore: losses, losses: 0, errors: 0, said: [] as Run['said'], closed: false, hidden: null as number | null, dirty: false,
  };
}
export type Tally = ReturnType<typeof newTally>;

/** One frame of play that took `ms`. Runs every frame: allocates nothing. */
function count(t: Tally, ms: number) {
  if (ms > t.worst) { t.worst = ms; t.worstAt = t.ms; }
  const minute = Math.floor(t.ms / MINUTE);
  if (minute !== t.minute) { t.minute = minute; t.lateMs[minute % 3] = 0; t.lateN[minute % 3] = 0; }
  t.lateMs[minute % 3] += ms; t.lateN[minute % 3] += 1;
  if (minute === 1 || minute === 2) { t.earlyMs += ms; t.earlyN += 1; } // the first minute is still loading the land
  if (ms > LONG_MS) t.long += 1;
  t.bins[binOf(ms)] += 1;
  t.ms += ms; t.frames += 1;
}

/** The time 99 frames in 100 stay under. */
function slowest1(t: Tally) {
  let left = Math.max(1, Math.floor(t.frames / 100));
  for (let i = BINS - 1; i >= 0; i--) { left -= t.bins[i]; if (left <= 0) return Math.min(binEnd(i), t.worst); }
  return 0;
}

const round = (n: number, places = 1) => Math.round(n * 10 ** places) / 10 ** places;

function runOf(t: Tally, device: Facts, doing: string, wrote: number): Run {
  const compare = t.minute >= 5 && t.earlyN > 0;
  return {
    start: t.start, played: Math.round(t.ms), frames: t.frames, avg: t.frames ? round(t.ms / t.frames, 2) : 0, p99: round(slowest1(t)),
    worst: round(t.worst), worstAt: Math.round(t.worstAt / 1000), long: t.long,
    early: compare ? round(t.earlyMs / t.earlyN, 2) : null,
    late: compare ? round((t.lateMs[0] + t.lateMs[1] + t.lateMs[2]) / (t.lateN[0] + t.lateN[1] + t.lateN[2]), 2) : null,
    tier: t.tier, moves: t.moves, losses: t.losses, errors: t.errors, said: t.said, closed: t.closed, hidden: t.hidden, wrote, doing, device,
  };
}

/** An error's words, short, with no address's query in them: an invite is one. */
export const trimmed = (what: string) => what.replace(/^Uncaught /, '').replace(/([a-z]+:\/\/[^\s?#"')]*)[?#][^\s"')]*/gi, '$1').replace(/\s+/g, ' ').trim().slice(0, 140);

const NUMBERS = ['start', 'played', 'frames', 'avg', 'p99', 'worst', 'worstAt', 'long', 'losses', 'errors'] as const;
/** Anything may be in storage, and a page must be able to read out what this lets through. */
function isRun(v: Run | null): v is Run {
  const d = v?.device;
  return !!v && NUMBERS.every((k) => Number.isFinite(v[k])) && Array.isArray(v.moves) && Array.isArray(v.said) && !!d && Array.isArray(d.canvas) && Array.isArray(d.screen) && (v.hidden == null || Number.isFinite(v.hidden));
}

/** The newest KEPT. A visit of under a minute gives way first, or a few reloads would push out the evening they came after. */
function bounded(runs: Run[]) {
  while (runs.length > KEPT) {
    const brief = runs.findIndex((r, i) => i < runs.length - 1 && r.played < MINUTE);
    runs.splice(Math.max(0, brief), 1);
  }
  return runs;
}

/** The visits `storage` holds, oldest first. */
export function keptRuns(storage: () => Storage | null | undefined): Run[] {
  try {
    const v = JSON.parse(storage()?.getItem(DIARY_KEY) ?? '[]');
    return Array.isArray(v) ? v.filter(isRun) : [];
  } catch { return []; }
}
const stillOpen = (r: Run, now: number) => !r.closed && now - r.wrote < FRESH_MS;
/** The visits that ended without a goodbye, before the player's eyes or out of sight, newest first, in a line each: the speed test's result carries them. */
export const suddenEnds = (runs: readonly Run[], now = Date.now()) => runs.filter((r) => (r.hidden ? true : !r.closed && !stillOpen(r, now))).reverse()
  .map((r) => `${r.hidden ? `last seen as it went out of sight at ${new Date(r.hidden).toISOString().slice(11, 19)}Z` : 'ended without a goodbye'}: ${new Date(r.start).toISOString().slice(0, 16)}Z after ${Math.round(r.played / 1000)} s, picture ${r.moves.at(-1)?.[0] ?? r.tier}, graphics lost ${r.losses}, errors ${r.errors}${r.doing ? `, ${r.doing}` : ''}`);

interface World { storage: () => Storage | undefined; facts: () => Facts; losses: () => number; doing?: () => string; wall?: () => number }

/** The diary of one page. `storage` is asked for at each use: a browser that blocks it throws at the asking. */
export function createDiary({ storage, facts, losses, doing = () => '', wall = Date.now }: World) {
  let tally = newTally(wall(), losses());
  let last = NaN; // the play clock at the last frame; NaN = the next gap is no frame
  let restedAt = tally.start;

  const kept = () => keptRuns(storage);
  const worth = () => tally.ms >= WORTH_MS || tally.errors > 0 || tally.losses > 0;
  const seeLosses = () => { const n = losses() - tally.lossesBefore; if (n !== tally.losses) { tally.losses = n; tally.dirty = true; } };
  // Read again at each write: another tab keeps its visits in the same place.
  const withThis = () => [...kept().filter((r) => r.start !== tally.start), ...(worth() ? [runOf(tally, facts(), doing(), wall())] : [])];

  /** Write it down, and that this page is still here. `closed`: it is going away, or out of sight (`hidden`) where it may be ended, and says so. */
  function keep(closed: boolean, hidden = false) {
    seeLosses();
    if (!worth() || (closed && tally.closed && !tally.dirty && hidden === (tally.hidden !== null))) return;
    tally.dirty = false; tally.closed = closed; tally.hidden = hidden ? tally.hidden ?? wall() : null;
    try { storage()?.setItem(DIARY_KEY, JSON.stringify(bounded(withThis()))); } catch { /* full or blocked: this page still knows its own */ }
  }

  return {
    keep,
    /** A frame of play was drawn at `now` on the play clock (game/worldClock.ts playNow), which a pause holds. */
    drawn(now: number, tier: Tier) {
      const ms = now - last;
      if (Number.isNaN(ms)) {
        const at = wall();
        if (at - restedAt > BREAK_MS) { keep(true); tally = newTally(at, losses()); }
        if (tally.frames === 0 && !worth()) tally.start = at; // it opened at the title, which is not play
      }
      last = now;
      if (tier !== tally.now) {
        if (tally.frames === 0) tally.tier = tier;
        else { tally.moves.push([tier, Math.round(tally.ms / 1000)]); if (tally.moves.length > MOVES) tally.moves.shift(); }
        tally.now = tier;
      }
      if (!(ms > 0 && ms < ASLEEP_MS)) return;
      count(tally, ms);
      tally.dirty = true;
    },
    /** The gap before the next frame is no frame: a panel, the title or another tab was up. */
    rest() {
      if (!Number.isNaN(last)) restedAt = wall();
      last = NaN;
    },
    trouble(what: string) {
      const said = trimmed(what);
      if (said.startsWith('ResizeObserver loop')) return; // the browser's own notice that it put a resize off to the next frame
      tally.errors += 1; tally.dirty = true;
      if (tally.said.at(-1)?.[0] === said) return;
      tally.said.push([said, Math.round(tally.ms / 1000)]);
      if (tally.said.length > SAID) tally.said.shift();
    },
    /** The visits kept and this one as it stands, newest first. */
    runs(): Run[] {
      seeLosses();
      return bounded(withThis()).map((r) => (r.start === tally.start || stillOpen(r, wall()) ? { ...r, closed: true } : r)).reverse();
    },
  };
}
