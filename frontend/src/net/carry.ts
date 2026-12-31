// carry.ts: a friend on another's shoulders. Whoever stands beside a friend takes them up with the talk verb (input/talk.ts), walks with them, sets them down or
// throws them; who is up there gets off by themselves whenever they like. The leader says who has whom, in the store's `carries`; each browser moves its own
// player (player/borne.ts), and is shown its friends where their bearer has them. Among invited friends alone: a stranger is nobody's to pick up.
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Point } from '../types/place.ts';
import type { PlayerId } from './messages.ts';
import { me, mates, players, type Mate, type Player } from './players.ts';
import { isNumber, leadsWorld, onAct, worldHears } from './role.ts';

/** Who carries, and whom. */
export type Carries = Readonly<Record<PlayerId, PlayerId>>;
/** How near a friend stands to be taken up, how much farther off the leader still believes it, and how far apart the two may come before the hold is lost, metres. */
const REACH_M = 2.1, LATE_M = 2.2, APART_M = 14;
/** How high over the bearer's eyes the other's are: they sit on the shoulders. */
export const UP_M = 1.12;
/** Who got off is left alone for so long, ms. */
const FREE_MS = 3000;
/** The hardest anybody is thrown, m/s. */
const HARDEST = 30;

export const bearerOf = (id: PlayerId, c: Carries | null = useGameStore.getState().carries): PlayerId | null => { if (c) for (const k in c) if (c[k] === id) return Number(k); return null; };
export const borneBy = (id: PlayerId, c: Carries | null = useGameStore.getState().carries): PlayerId | null => c?.[id] ?? null;
const free = (id: PlayerId, c: Carries | null) => bearerOf(id, c) === null && borneBy(id, c) === null;

/** Whom this player would take up: the friend beside them whom they look at, `way` the way they look. */
export function mateInReach(way: { x: number; z: number }): Mate | null {
  const s = useGameStore.getState();
  if (!worldHears('coop.carry') || s.duel) return null;
  const p = me(), flat = Math.hypot(way.x, way.z) || 1;
  if (!p.alive || !free(p.id, s.carries)) return null;
  let best: Mate | null = null, far = REACH_M;
  for (const f of mates()) {
    const dx = f.x - p.x, dz = f.z - p.z, d = Math.hypot(dx, dz);
    if (!f.alive || f.away || d > far || Math.abs(f.y - p.y) > 1.6 || !free(f.id, s.carries) || (d > 0.4 && (dx * way.x + dz * way.z) / (d * flat) < 0.5)) continue;
    best = f; far = d;
  }
  return best;
}

/** A visit's part of it: the leader's rules, and the hold that ends by itself. */
export function createCarry() {
  const store = useGameStore, now = () => performance.now(), freed = new Map<PlayerId, number>();
  const who = (id: PlayerId): Player | undefined => players().find((p) => p.id === id);
  const lets = (bearer: PlayerId) => {
    const { [bearer]: borne, ...rest } = store.getState().carries ?? {};
    if (borne === undefined) return null;
    freed.set(borne, now());
    store.setState({ carries: Object.keys(rest).length ? rest : null });
    return borne;
  };
  const offs = [
    onAct('coop.carry', (a, by) => {
      const id = a?.id, { carries, duel } = store.getState(), other = isNumber(id) ? who(id) : undefined, up = who(by.id);
      if (!isNumber(id) || duel || !other || id === by.id || !other.alive || other.away || !up?.alive || !free(id, carries) || !free(by.id, carries)) return;
      if (now() - (freed.get(id) ?? -Infinity) < FREE_MS || Math.hypot(other.x - by.x, other.y - by.y, other.z - by.z) > REACH_M + LATE_M) return;
      store.setState({ carries: { ...carries, [by.id]: id } });
    }),
    /** Either of the two ends it. */
    onAct('coop.letGo', (_a, by) => { const up = bearerOf(by.id); lets(up ?? by.id); }),
    onAct('coop.hurl', (a, by) => {
      const { x, y, z } = a ?? {};
      if (!isNumber(x) || !isNumber(y) || !isNumber(z)) return;
      // In whole centimetres a second: a moment crosses in whole numbers (net/worldSync.ts).
      const k = 100 * Math.min(1, HARDEST / (Math.hypot(x, y, z) || 1)), borne = lets(by.id);
      if (borne !== null) emit(EVENTS.hurled, borne, [Math.round(x * k), Math.round(y * k), Math.round(z * k)], by.id);
    }),
  ];
  return {
    /** Once a frame, after the friends were moved: whoever is borne is where their bearer is, and not where they said they were a moment ago. */
    tick() {
      const { carries } = store.getState();
      if (!carries) return;
      for (const k in carries) {
        const bearer = who(Number(k)), borne = who(carries[k]);
        if (leadsWorld() && (!bearer || !borne || !bearer.alive || !borne.alive || borne.away || bearer.away || (bearer.seen !== false && Math.hypot(bearer.x - borne.x, bearer.z - borne.z) > APART_M))) { lets(Number(k)); continue; }
        if (bearer && borne && !borne.self) Object.assign(borne, seat(bearer));
      }
    },
    stop() { for (const off of offs) off(); store.setState({ carries: null }); },
  };
}

const _seat = { x: 0, y: 0, z: 0 };
/** Where the eyes of who sits on `bearer`'s shoulders are. This browser's own bearer is where their body goes next, and not where it was. */
export function seat(bearer: Player): Point {
  const t = bearer.self ? useGameStore.getState().playerRigidBodyRef?.current?.nextTranslation?.() : null;
  _seat.x = t?.x ?? bearer.x; _seat.y = (t ? t.y + EYE_HEIGHT_M : bearer.y) + UP_M; _seat.z = t?.z ?? bearer.z;
  return _seat;
}
