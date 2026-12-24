// chaseWays.ts: the map of the ways to each player (game/chaseField.ts), kept fresh. Friends share the world, and a monster
// goes for one of them, so there is a field for each. Whoever steps the monsters calls update() once a tick and asks step().
//
// A flood asks for the floor of two thousand columns, 7 ms on a fast machine and 26 over land nobody has walked, so it is made a slice a frame beside the
// field that stands, and takes its place when it is whole. One is made at a time, for the player who has waited longest, and no player gets two within
// REFRESH_MS. A field whose player and ground have not changed stands, and costs one look at the ground.
import { BODY_OVER_FEET_M, EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import type { Player } from '../net/players.ts';
import { makeChaseField } from './chaseField.ts';
import type { ChaseField, ChaseStep } from './chaseField.ts';
import type { FloorAt } from './mobFloor.ts';

/** The least time between two floods for one player: four or five a second. */
export const REFRESH_MS = 220;

/** A player as net/players.ts has them: `y` is their eye. */
export type Chased = Pick<Player, 'id' | 'x' | 'y' | 'z'>;

export interface ChaseWays {
  /**
   * Bring the fields up to date for `players`, and drop those of whoever is no longer among them. `now` is the caller's clock,
   * ms; `floorAt` and `rev` the store's getMobFloor and getGroundRev(), null or undefined before there is ground.
   */
  update(players: readonly Chased[], now: number, floorAt: FloorAt | null | undefined, rev: number | null | undefined): void;
  /** A slice more of the field being made, if one is: for every frame between two updates. */
  work(): void;
  /**
   * Where a monster at (x, z), its feet at `feet`, walks next to come to player `playerId`. Null where its field does not
   * reach, or has not been made yet. Read it before the next call for the same player, which writes over it.
   */
  step(playerId: number, x: number, z: number, feet: number): ChaseStep | null;
}

interface Way {
  id: number;
  field: ChaseField;
  /** The one being made, and whether it is. */
  spare: ChaseField | null;
  busy: boolean;
  madeAt: number;
  /** This call's record of the player. */
  who: Chased | null;
}

/** `size` is the side of each field's window in columns, 48 unless told (game/chaseField.ts); `slice`, how many places a call walks, all unless told. */
export function makeChaseWays({ slice = Infinity, ...options }: { size?: number; slice?: number } = {}): ChaseWays {
  /** The one that has waited longest first. */
  const ways: Way[] = [];
  const wayTo = (id: number) => {
    for (const w of ways) if (w.id === id) return w;
    return null;
  };

  /** A slice more of the one being made. */
  const go = (w: Way) => {
    if (!w.spare?.work(slice)) return;
    [w.field, w.spare, w.busy] = [w.spare, w.field, false];
  };

  return {
    update(players, now, floorAt, rev) {
      for (const w of ways) w.who = null;
      for (const p of players) {
        const w = wayTo(p.id);
        if (w) w.who = p;
        else ways.unshift({ id: p.id, field: makeChaseField(options), spare: null, busy: false, madeAt: -Infinity, who: p });
      }
      let kept = 0;
      for (const w of ways) if (w.who) ways[kept++] = w;
      ways.length = kept;
      if (!floorAt) return;
      const on = ways.find((w) => w.busy);
      if (on) { go(on); if (on.busy) return; }
      for (let i = 0; i < ways.length; i++) {
        const w = ways[i], waited = now - w.madeAt;
        if (!w.who || (waited >= 0 && waited < REFRESH_MS)) continue; // a clock set back makes every turn come
        const { x, y, z } = w.who, feet = y - EYE_HEIGHT_M - BODY_OVER_FEET_M;
        if (w.field.stands(x, feet, z, floorAt, rev ?? NaN)) continue;
        w.madeAt = now;
        ways.splice(i, 1);
        ways.push(w);
        w.busy = true;
        (w.spare ??= makeChaseField(options)).begin(x, feet, z, floorAt, rev ?? NaN);
        go(w);
        return;
      }
    },
    work() { const on = ways.find((w) => w.busy); if (on) go(on); },
    step: (playerId, x, z, feet) => wayTo(playerId)?.field.step(x, z, feet) ?? null,
  };
}
