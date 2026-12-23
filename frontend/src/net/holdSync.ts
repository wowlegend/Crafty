// holdSync.ts: what a monster's body holds (powers/states.ts), the same on every friend's screen, so one of them soaks a crowd
// and another sends the lightning through it. Whoever changes it says so: as time left, since each browser's clock is its own.
// Hanging and flying are done by the browser that runs the monster; the others ask it to.
import type { Mob } from '../ecs/entity.ts';
import { mobsQuery } from '../ecs/world.ts';
import { GameMethods } from '../GameMethods.ts';
import { worldNow } from '../game/worldClock.ts';
import { isNumber, type Heard, type Message, type PlayerId } from './messages.ts';
import { players } from './players.ts';
import { net } from './role.ts';

const HELD = ['burnUntil', 'chargedUntil', 'wetUntil', 'frozenUntil', 'liftedUntil', 'lureUntil'] as const satisfies (keyof Mob)[];
const FROZEN = 3, LIFTED = 4, LURED = 5;
const LONGEST_MS = 30000;
/** A state that only lasts longer than was said is told again past this. */
const DRIFT_MS = 900;

interface Said { until: number[]; size: number }
interface Deps {
  find: (id: unknown) => Mob | null;
  /** Everyone to tell about a mob here, but `from`: for a friend's browser, the host. */
  hearers: (e: Mob, from: PlayerId | null) => PlayerId[];
  send: (to: PlayerId, msg: Message) => void;
}

export function createHoldSync({ find, hearers, send }: Deps) {
  const said = new WeakMap<Mob, Said>();
  const left = (e: Mob, now: number) => HELD.map((k) => Math.max(0, Math.round((e[k] ?? 0) - now)));

  function tell(e: Mob, from: PlayerId | null, now: number, thrown: [x: number, z: number, size: number] | null = null) {
    const h = left(e, now);
    said.set(e, { until: h.map((ms) => ms && now + ms), size: e.stateSize ?? 1 });
    for (const to of hearers(e, from)) send(to, { t: 'holds', id: e.id, h, z: e.stateSize ?? 1, f: thrown });
  }

  net.throws = (e, way, size) => { e.liftedUntil = 0; tell(e, null, worldNow(), [way.x, way.z, size]); };

  return {
    /** Each frame: what began, ended or grew here is told; `slow` a few times a second, for what only lasts longer. */
    step(slow: boolean) {
      const now = worldNow();
      for (const e of mobsQuery.entities) {
        const was = said.get(e);
        if (!was && !HELD.some((k) => (e[k] ?? 0) > now)) continue;
        const turned = HELD.some((k, i) => ((e[k] ?? 0) > now) !== ((was?.until[i] ?? 0) > now));
        if (turned || (slow && ((e.stateSize ?? 1) !== (was?.size ?? 1) || HELD.some((k, i) => (e[k] ?? 0) > now && Math.abs(e[k]! - was!.until[i]) > DRIFT_MS)))) tell(e, null, now);
      }
    },
    heard(from: PlayerId, { id, h, z, f }: Heard<'holds'>) {
      const e = find(id);
      if (!e || e.dyingUntil || !Array.isArray(h) || h.length !== HELD.length || !h.every((ms) => isNumber(ms) && ms >= 0)) return;
      const now = worldNow(), had = left(e, now);
      HELD.forEach((k, i) => { e[k] = h[i] > 0 ? now + Math.min(h[i], LONGEST_MS) : 0; });
      e.stateSize = isNumber(z) ? Math.min(3, Math.max(1, z)) : 1;
      // Whose fire it is burns it on their screen; here it only shows.
      if (h[0] > 0 && !had[0]) e.burnBy = 'friend';
      if (h[FROZEN] > 0) { e.staggerUntil = Math.max(e.staggerUntil ?? 0, e.frozenUntil!); e.windupUntil = 0; }
      // Their shade stands where they stood when they rolled.
      if (h[LURED] > 0 && !had[LURED]) { const p = players().find((q) => q.id === from); e.lureAt = p && { x: p.x, y: p.y, z: p.z }; }
      if (!e.remote) {
        const way = Array.isArray(f) && f.length === 3 && f.every(isNumber) ? f : null;
        if (way) GameMethods.powers?.flung(e, { x: way[0], z: way[1] }, Math.min(3, Math.max(1, way[2])));
        else if (h[LIFTED] > 0 && !had[LIFTED]) GameMethods.powers?.hung(e, h[LIFTED]);
      }
      tell(e, from, now);
    },
    stop() { net.throws = null; },
  };
}
