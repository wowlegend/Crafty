// holdSync.ts: what a monster's body holds (powers/states.ts), the same on every friend's screen, so one of them soaks a crowd
// and another sends the lightning through it. Whoever changes it says so: as time left, since each browser's clock is its own.
// Hanging and flying are done by the browser that runs the monster; the others ask it to.
import type { Mob } from '../ecs/entity.ts';
import { mobsQuery } from '../ecs/world.ts';
import { GameMethods } from '../GameMethods.ts';
import { worldNow } from '../game/worldClock.ts';
import { isHostile } from '../combat/targeting.ts';
import { isInt, isNumber, type Heard, type Message, type Messages, type PlayerId } from './messages.ts';
import { players } from './players.ts';
import { net } from './role.ts';

const HELD = ['burnUntil', 'chargedUntil', 'wetUntil', 'frozenUntil', 'liftedUntil', 'lureUntil'] as const satisfies (keyof Mob)[];
const FROZEN = 3, LIFTED = 4, LURED = 5;
const LONGEST_MS = 30000;
/** A state that only lasts longer than was said is told again past this. */
const DRIFT_MS = 900;
/** What others say a body holds begins and ends no oftener than this: twenty monsters lit and put out, frozen and thawed as fast as a page can
 *  say it, are a light that flickers. The last word waits, and comes. */
const TURNS_MS = 500;

/** What a body holds: when each state ends on this browser's clock, their size, and how much of its health its ice is worth. */
export interface Held { until: number[]; size: number; ice: number }
const NOTHING: Held = { until: HELD.map(() => 0), size: 1, ice: 1 };
interface Deps {
  find: (id: unknown) => Mob | null;
  /** The record of a mob another browser runs. What it holds waits there while it is not drawn here. */
  record: (id: unknown) => { held?: Held | null } | undefined;
  /** Whether what this player says of that mob is taken. */
  heeds: (from: PlayerId, id: number) => boolean;
  /** Everyone to tell about a mob here, but `from`: for a friend's browser, the host. */
  hearers: (id: number, from: PlayerId | null) => PlayerId[];
  send: (to: PlayerId, msg: Message) => void;
}

const heldBy = (e: Mob): Held => ({ until: HELD.map((k) => e[k] ?? 0), size: e.stateSize ?? 1, ice: e.iceShare ?? 1 });
const within = (v: unknown, lo: number, hi: number) => (isNumber(v) ? Math.min(hi, Math.max(lo, v)) : 1);
/** The village's people, a crusted guardian and an animal minding its own hold nothing (powers/deeds.ts mayHold). */
const mayHold = (e: Mob) => isHostile(e) && !e.crusted && !e.isStatic;

export function createHoldSync({ find, record, heeds, hearers, send }: Deps) {
  const said = new WeakMap<Mob, Held>();
  /** When what each mob holds last began or ended at another's word, and what has been said since, too soon; `stood` is what it held when the first
   *  of that came. */
  const turns = new Map<number, { at: number; next: (() => void) | null; stood?: Held }>();
  const words = (id: number, { until, size, ice }: Held, now: number, f: Messages['holds']['f'] = null): Message => (
    { t: 'holds', id, h: until.map((t) => Math.max(0, Math.round(t - now))), z: size, i: ice, f });

  function tell(e: Mob, now: number, thrown: Messages['holds']['f'] = null) {
    const is = heldBy(e);
    said.set(e, is);
    for (const to of hearers(e.id, null)) send(to, words(e.id, is, now, thrown));
  }
  /** Put on `e` what another browser said it holds. */
  function wear(e: Mob, is: Held) {
    const now = worldNow(), burned = (e.burnUntil ?? 0) > now;
    HELD.forEach((k, i) => { e[k] = is.until[i]; });
    e.stateSize = is.size;
    // Whose fire it is burns it on their screen; here it only shows.
    if (is.until[0] > now && !burned) e.burnBy = 'friend';
    if (e.frozenUntil! > now) { e.staggerUntil = Math.max(e.staggerUntil ?? 0, e.frozenUntil!); e.windupUntil = 0; e.iceShare = is.ice; }
    said.set(e, is);
  }

  /** Whether `is` begins or ends anything in it, but for the hanging of one that is thrown. */
  const begins = (was: Held | null | undefined, is: Held, now: number, thrown: boolean) => HELD.some((_, i) => !(thrown && i === LIFTED) && ((was?.until[i] ?? 0) > now) !== (is.until[i] > now));
  type Way = [x: number, z: number, size: number];
  /** A word that waited, as it is now: it says how all of it was then, and what has changed here since stands. */
  const since = (word: Held, stood: Held, has: Held): Held => {
    const kept = HELD.map((_, i) => has.until[i] !== stood.until[i]);
    return { until: word.until.map((t, i) => (kept[i] ? has.until[i] : t)), size: has.size !== stood.size ? has.size : word.size, ice: kept[FROZEN] ? has.ice : word.ice };
  };
  /** `from` says that mob `id` holds `is`, and threw it that `way`. */
  function take(from: PlayerId, id: number, word: Held, way: Way | null, stood?: Held) {
    const now = worldNow(), e = find(id), r = record(id);
    if (e ? e.dyingUntil || !mayHold(e) : !r) return;
    const turn = turns.get(id), has = e ? heldBy(e) : r!.held ?? NOTHING, is = stood ? since(word, stood, has) : word;
    if (turn) turn.next = null;
    if (begins(has, is, now, !!way)) {
      if (turn && now - turn.at < TURNS_MS) { const then = turn.stood ??= has; turn.next = () => { take(from, id, word, way, then); }; return; }
      turns.set(id, { at: now, next: null });
    }
    if (e) {
      const hangs = is.until[LIFTED] - now, hung = (e.liftedUntil ?? 0) > now, lured = (e.lureUntil ?? 0) > now;
      wear(e, is);
      // Their shade stands where they stood when they rolled.
      if (is.until[LURED] > now && !lured) { const p = players().find((q) => q.id === from); e.lureAt = p && { x: p.x, y: p.y, z: p.z }; }
      if (!e.remote) {
        if (way) GameMethods.powers?.flung(e, { x: way[0], z: way[1] }, way[2]);
        else if (hangs > 0 && !hung) GameMethods.powers?.hung(e, hangs);
      }
    } else r!.held = is;
    // Whoever said it holds something else than this by now, if anything here had changed since.
    for (const to of hearers(id, String(is.until) === String(word.until) ? from : null)) send(to, words(id, is, now, way));
  }

  net.throws = (e, way, size) => { e.liftedUntil = 0; tell(e, worldNow(), [way.x, way.z, size]); };

  return {
    of: heldBy,
    wear,
    /** Each frame: what began, ended or grew here is told; `slow` a few times a second, for what only lasts longer. */
    step(slow: boolean) {
      const now = worldNow();
      for (const [id, turn] of turns) if (now - turn.at >= TURNS_MS) { if (turn.next) turn.next(); else turns.delete(id); }
      for (const e of mobsQuery.entities) {
        const was = said.get(e);
        if (!was && !HELD.some((k) => (e[k] ?? 0) > now)) continue;
        const turned = HELD.some((k, i) => ((e[k] ?? 0) > now) !== ((was?.until[i] ?? 0) > now));
        if (turned || (slow && ((e.stateSize ?? 1) !== (was?.size ?? 1) || HELD.some((k, i) => (e[k] ?? 0) > now && Math.abs(e[k]! - was!.until[i]) > DRIFT_MS)))) tell(e, now);
      }
    },
    /** `to` has just been shown this mob, and may have come after it took up what it holds. */
    greet(to: PlayerId, id: number) {
      const e = find(id), is = e ? heldBy(e) : record(id)?.held, now = worldNow();
      if (is?.until.some((t) => t > now)) send(to, words(id, is, now));
    },
    heard(from: PlayerId, { id, h, z, i, f }: Heard<'holds'>) {
      if (!isInt(id) || !heeds(from, id) || !Array.isArray(h) || h.length !== HELD.length || !h.every((ms) => isNumber(ms) && ms >= 0)) return;
      const now = worldNow(), way = Array.isArray(f) && f.length === 3 && f.every(isNumber) ? [f[0], f[1], within(f[2], 1, 3)] as Way : null;
      take(from, id, { until: h.map((ms) => (ms > 0 ? now + Math.min(ms, LONGEST_MS) : 0)), size: within(z, 1, 3), ice: within(i, 0, 1) }, way);
    },
    stop() { net.throws = null; turns.clear(); },
  };
}
