// rules.ts — the giant's story as a record, pure, as missions/bell/rules.js is: every event may come at any time, and sets
// what it proves. The fight itself is no part of it (moves.ts Fight): a player who leaves half way finds the crystals they
// broke still broken, and the giant asleep.
//
// The record: { heard, seen, woke, broken, open, beaten, done, owed, lastNight }. `broken` counts the crystals gone, 0 to 4 with the
// great one; `open` while its shell stands open over the treasure; `beaten` counts the giants laid to rest, so it is the tier
// of the next (tiers.ts); `done` once the treasure was taken, and through every rematch; `owed` from then until the world's own
// player has answered the ending, so that a page lost in front of it shows it again; `lastNight` the night it last lay down.

export interface GiantStory {
  readonly heard: boolean; readonly seen: boolean; readonly woke: boolean;
  readonly broken: number; readonly open: boolean; readonly beaten: number; readonly done: boolean; readonly owed: boolean; readonly lastNight: number | null;
}
export const ALL_CRYSTALS = 4;
export const FRESH: GiantStory = Object.freeze({ heard: false, seen: false, woke: false, broken: 0, open: false, beaten: 0, done: false, owed: false, lastNight: null });

const count = (v: unknown, most: number): number => (Number.isInteger(v) && (v as number) > 0 ? Math.min(most, v as number) : 0);

/** A story from a save or a friend: anything may stand in it. */
export function sanitize(raw: { readonly [K in keyof GiantStory]?: unknown } | null | undefined): GiantStory {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...FRESH };
  const open = raw.open === true, beaten = Math.max(count(raw.beaten, 9999), open || raw.done === true ? 1 : 0);
  const woke = raw.woke === true || beaten > 0;
  return {
    heard: raw.heard === true || woke, seen: raw.seen === true || woke, woke,
    broken: open ? ALL_CRYSTALS : count(raw.broken, ALL_CRYSTALS - 1), open, beaten,
    done: raw.done === true || beaten > 1, // the second is only fought once the first one's treasure was taken
    owed: raw.owed === true && raw.done === true,
    lastNight: Number.isFinite(raw.lastNight) ? raw.lastNight as number : null,
  };
}

/** `broke` carries the crystal's place in the row; `treasure` the night it is taken. */
export function step(s: GiantStory, event: string, arg?: unknown): GiantStory {
  switch (event) {
    case 'heard': return s.heard ? s : { ...s, heard: true };
    case 'seen': return s.seen ? s : { ...s, heard: true, seen: true };
    case 'woke': return s.woke ? s : { ...s, heard: true, seen: true, woke: true };
    case 'broke': {
      if (s.open || arg !== s.broken) return s;
      const broken = s.broken + 1;
      return broken < ALL_CRYSTALS ? { ...s, broken } : { ...s, broken, open: true, beaten: s.beaten + 1 };
    }
    case 'treasure': return s.open ? { ...s, open: false, broken: 0, done: true, owed: s.owed || !s.done, lastNight: Number.isFinite(arg) ? arg as number : null } : s;
    case 'ended': return s.owed ? { ...s, owed: false } : s;
    default: return s;
  }
}
