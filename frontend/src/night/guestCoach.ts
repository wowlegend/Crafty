// guestCoach.ts: a player whose first game is a friend's world. Their own first fight (night/firstFight.ts) waits for them at home, since
// only the leader's world has one; here each thing it would teach is one line, up while a monster is near and until they have done it.
import type { GameState } from '../store/gameState.ts';
import type { Line } from '../i18n/i18n.ts';
import { ROAR_COST } from '../game/ember.js';

const NEAR_M = 22;
/** A line that has stood this long without being followed is not said again. */
const SAID_MS = 20_000;
/** Between one thing learned and the next. */
const REST_MS = 2500;

export interface GuestCoachDeps {
  getState: () => Pick<GameState, 'beastFormActive' | 'ember' | 'isAlive'>;
  playing: () => boolean;
  /** The world clock, ms. */
  now: () => number;
  /** How many blows and spells this player has let go (game/playerDeeds.ts). */
  deeds: { readonly swings: number; readonly casts: number };
  /** Whether a monster that would strike them stands within `m` metres. */
  foeWithin: (m: number) => boolean;
  /** The line under the compass (ui/hud/Way.tsx), or none. */
  coach: (line: Line | null) => void;
}

/** Stepped four times a second; `done` once there is nothing left to teach. */
export function makeGuestCoach({ getState, playing, now, deeds, foeWithin, coach }: GuestCoachDeps) {
  const { swings, casts } = deeds;
  const left: { line: Line; did: () => boolean; can: () => boolean; saidMs: number }[] = [
    { line: 'coach.strike', did: () => deeds.swings > swings, can: () => true, saidMs: 0 },
    { line: 'coach.cast', did: () => deeds.casts > casts, can: () => true, saidMs: 0 },
    { line: 'coach.roar', did: () => getState().beastFormActive, can: () => getState().ember >= ROAR_COST, saidMs: 0 },
  ];
  let at = now(), restUntil = 0, up: Line | null = null;
  const say = (line: Line | null) => { if (line !== up) coach(up = line); };
  return {
    done: () => !left.length,
    tick() {
      const t = now(), dt = Math.min(1000, t - at);
      at = t;
      for (let i = left.length - 1; i >= 0; i--) if (left[i].did() || left[i].saidMs > SAID_MS) { left.splice(i, 1); restUntil = t + REST_MS; }
      const next = left.find((l) => l.can());
      const shows = !!next && t >= restUntil && playing() && getState().isAlive && foeWithin(NEAR_M);
      if (shows) next.saidMs += dt;
      say(shows ? next.line : null);
    },
    stop: () => say(null),
  };
}
