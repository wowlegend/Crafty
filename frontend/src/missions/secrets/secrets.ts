// secrets.ts: what the statues between the missions hold, in the running game: a file for each kind (owl.ts, king.ts, sleeper.ts, knight.ts, lions.ts, spirit.ts, skull.ts, loft.ts, whale.ts, hotspring.ts). No
// needle on the compass points at one: a player finds it by looking. How far each has been found is the world's, in the
// missions' records' `secrets` by the statue's place; what it gives is each player's own.
import { goalOf } from '../../game/road.ts';
import { GameMethods } from '../../GameMethods.ts';
import { act, leadsWorld, onAct } from '../../net/role.ts';
import { me, players } from '../../net/players.ts';
import { isDuskApproaching } from '../../game/dayPhase.ts';
import { owe } from '../../powers/book.ts';
import { reshaped } from '../../powers/form.ts';
import { dismount, riding } from '../../pets/ride.ts';
import { leaveTravel } from '../../travel/travel.ts';
import type { Cast } from '../../powers/elements.ts';
import type { Mob } from '../../ecs/entity.ts';
import type { GameState } from '../../store/gameState.ts';
import type { Flat, Point } from '../../types/place.ts';
import type { MissionDeps } from '../types.ts';
import type { Line } from '../../i18n/i18n.ts';
import type { LandmarkKind } from '../../world/landmarkDesigns.ts';
import { foundOf, OPEN, type Kind, type Shared } from './kind.ts';
import { blows, makeHotspring, steams } from './hotspring.ts';
import { makeKing } from './king.ts';
import { makeKnight } from './knight.ts';
import { makeLoft } from './loft.ts';
import { carries, softAt } from './loftAir.ts';
import { makeOwl } from './owl.ts';
import { makeLions } from './lions.ts';
import { makeSkull } from './skull.ts';
import { airAt, makeSleeper } from './sleeper.ts';
import { makeSpirit } from './spirit.ts';
import { makeWhale } from './whale.ts';
import { makeStands } from './stands.ts';
import { statueAt, statuesNear, type Statue } from './statues.ts';
import { makeBow } from './bow.ts';
import { makeCarp } from './carp.ts';
import { makeDeeps } from './deeps.ts';
import { makeGrotto } from './grotto.ts';
import { makeListener } from './listener.ts';
import { makeRumours } from './rumours.ts';
import { makeIcebound } from './icebound.ts';
import { makeIsle } from './isle.ts';
import { makeGyre } from './gyre.ts';
import { makeStars } from './stars.ts';
import { makeTales } from './tales.ts';

/** How far off one is drawn; how near a player must be for the leader to watch it; and to be told of it and paid. */
const SEEN_M = 240, WATCH_M = 60, HERE_M = 70;
/** How near a player is to see one give up its secret, and how far under it they may be: nobody is filmed the king's crown in the halls below him. */
const SEES_M = 26, UNDER_M = 12;
/** How far a player goes before the statues about them are looked for again. */
const AGAIN_M = 24;
const COINS = 60, XP = 80;
/** How long after its prize a statue's other find is seen: the prize first, and what it said. */
const TALE_AFTER_MS = 9500;

export type Secrets = ReturnType<typeof makeSecrets>;
export function makeSecrets({ getState, setState, now, mobs, remove }: Pick<MissionDeps<GameState>, 'getState' | 'setState' | 'now' | 'mobs' | 'remove'>) {
  const once = new Set<string>();
  let from: Flat | null = null, near: readonly Statue[] = [];
  let told: Record<string, number> = {}; // what this browser has shown of each
  let moved: Record<string, number> = {}; // when it saw each last move, on the world's clock
  let due: { at: number; then: () => void }[] = [];

  const record = () => (getState().missions?.secrets ?? {}) as Readonly<Record<string, unknown>>;
  const shared: Shared = {
    found: (key) => foundOf(record()[key]),
    since: (key) => now() - (moved[key] ?? -1e9),
    move: (key, n) => setState({ missions: { ...getState().missions, secrets: { ...record(), [key]: n } } }),
    ask: (s, step) => act('missions.secrets', { key: s.key, step }),
    last: (kind) => (Object.keys(record()).some((key) => record()[key] === OPEN && statueAt(key)?.kind === kind) ? OPEN + 1 : OPEN),
    away: (p, q) => Math.hypot(p.x - q.x, p.z - q.z),
    sees: (s, within = SEES_M) => { const p = me(); return away(p, s) < within && p.y > s.y - UNDER_M; },
    say: (key, vars) => getState().addNotification?.(key, 'quest', vars && { vars }),
    sound: (name, p, rate = 1, reach = 40) => getState().playSpatialSound?.(name, [p.x, p.y, p.z], rate, reach),
    once: (what) => !once.has(what) && !!once.add(what),
    later: (ms, then) => { due.push({ at: now() + ms, then }); },
    night: () => { const s = getState(); return s.isDay === false || isDuskApproaching(s.gameTime, true); },
    mobs, remove,
    spawn: (x, z, type, tag) => { getState().spawnMob?.(x, z, type, null, { source: 'mission', group: 'secrets', tag }); },
    look: () => { const e = getState().gameCamera?.matrixWorld.elements, x = -(e?.[8] ?? 0), z = -(e?.[10] ?? 1), l = Math.hypot(x, z) || 1; return { x: x / l, z: z / l }; },
    boards: () => {
      const s = getState();
      if (s.beastFormActive || s.beastCharging || reshaped() || riding() === 'mother' || GameMethods.ship?.steering()) return false;
      dismount();
      leaveTravel();
      return true;
    },
    push: (by) => { getState().playerRigidBodyRef?.current?.applyImpulse?.(by, true); },
  };
  const { found, away, say } = shared;
  const owl = makeOwl(shared), king = makeKing(shared), head = makeSleeper(shared), knight = makeKnight(shared), lions = makeLions(shared), spirit = makeSpirit(shared), skull = makeSkull(shared), loft = makeLoft(shared), whale = makeWhale(shared), bow = makeBow(shared), gyre = makeGyre(shared), carp = makeCarp(shared), deeps = makeDeeps(shared), grotto = makeGrotto(shared), icebound = makeIcebound(shared), listener = makeListener(shared), rumours = makeRumours(shared, now), tales = makeTales({ getState, setState, now }, shared), stands = makeStands({ getState, setState, now }, shared), stars = makeStars({ getState, setState, now }, shared);
  const kinds: Partial<Record<LandmarkKind, Kind>> = { owl, king, head, guardian: knight, gate: lions, spirit, skull, loft, whale, hotspring: makeHotspring(shared) };
  // What is each player's own asks nothing of the world's leader, so it is there in the worlds open to strangers too (missions.ts).
  const own = { use: () => isle.use() || deeps.use() || grotto.use() || listener.use(), offer: (): Line | null => isle.offer() ?? deeps.offer() ?? grotto.offer() ?? listener.offer() };
  const names = Object.keys(kinds) as LandmarkKind[], isle = makeIsle(shared, names), of = (s: Statue) => kinds[s.kind]!;

  onAct('missions.secrets', (args, by) => {
    const s = typeof args?.key === 'string' ? statueAt(args.key) : null;
    if (!s || !kinds[s.kind]) return;
    const n = of(s).asked(s, found(s.key), by, typeof args?.step === 'string' ? args.step : undefined);
    if (n !== null) shared.move(s.key, n);
  });

  /** The prize itself is given at once: the record says it was, and a page that goes away in the seconds before the words come
   *  would take it along. */
  const pay = ({ prize: { rune, coins }, prizeIn }: Kind, n: number) => {
    const s = getState();
    if (n === OPEN) setState({ runeBook: owe(s.runeBook, s.level) }); else s.addCoins(COINS);
    s.grantXP(XP, 'Quest');
    const tell = () => { if (n === OPEN) { say(rune); say('notice.rune', { key: 'K' }); } else say(coins, { coins: COINS }); };
    if (prizeIn) shared.later(prizeIn, tell); else tell();
  };

  return {
    owl, king, head, knight, lions, spirit, skull, whale, bow, gyre, carp, deeps, grotto, listener, icebound, isle, tales, rumours, stands, stars, found, since: shared.since, night: shared.night,
    /** The statues with a secret in sight: a new list when one comes or goes. */
    near: () => near,
    use: () => near.some((s) => of(s).use?.(s)) || stands.use() || own.use(),
    offer: (): Line | null => { for (const s of near) { const line = of(s).offer?.(s); if (line) return line; } return stands.offer() ?? own.offer(); },
    own,
    /** The player cast a spell. */
    cast(el: Cast, at: Point, dir: Point) { icebound.cast(el, at, dir); for (const s of near) of(s).cast?.(s, el, at, dir); },
    /** This player swung: a great blow at the knight breaks his guard, and any at all is hardly sitting still. */
    swing(from: Point, dir: Point, heavy: boolean) { spirit.stir(); knight.swing(from, dir, heavy); },
    clang: knight.clang,
    killed(e: Mob) { if (e.missionSworn) knight.killed(e, statueAt(e.missionSworn)); },
    /** How fast the air rises at `p` over a sleeping head, m/s. */
    air(p: Point) { let best = 0; for (const s of near) if (s.kind === 'head') best = Math.max(best, airAt(s, p, now())); return best; },
    /** How fast a hill that hangs in the air carries a body at `p` up its well, or a warm spring's vent throws it, m/s: 0 outside both. */
    lift(p: Readonly<Point>) { for (const s of near) { const up = s.kind === 'loft' ? carries(s, p) : s.kind === 'hotspring' ? blows(s, p) : 0; if (up) return up; } return 0; },
    /** The fastest anything falls at `p`, m/s. */
    soft(p: Readonly<Point>) { let least = Math.min(whale.soft(), bow.soft(), gyre.soft(), carp.soft(), deeps.soft(), isle.soft()); for (const s of near) least = Math.min(least, s.kind === 'loft' ? softAt(s, p) : s.kind === 'hotspring' ? steams(s, p) : Infinity); return least; },
    /** How something that swims in the air carries this player, m/s, or null; and they let go of it. */
    carry: (p: Readonly<Point>) => whale.carry(p) ?? bow.carry(p) ?? gyre.carry(p) ?? carp.carry(p) ?? deeps.carry(p), leave() { whale.leave(); bow.leave(); gyre.leave(); carp.leave(); deeps.leave(); },
    /** Four times a second. */
    tick() {
      const p = me();
      if (!from || away(p, from) > AGAIN_M) {
        from = { x: p.x, z: p.z };
        const next = statuesNear(p, SEEN_M, names);
        if (next.length !== near.length || next.some((s, i) => s.key !== near[i].key)) near = next;
      }
      if (due.length) {
        const ready = due.filter((d) => d.at <= now());
        due = due.filter((d) => d.at > now());
        for (const d of ready) d.then();
      }
      for (const s of near) of(s).tick(s, away(p, s));
      tales.tick();
      stands.tick();
      stars.tick();
      bow.tick();
      gyre.tick();
      carp.tick();
      deeps.tick();
      grotto.tick();
      listener.tick();
      icebound.tick();
      rumours.tick(goalOf(getState()) === 'free' && !tales.leads() && !tales.untold());
      isle.tick();
      if (!leadsWorld()) return;
      const led = new Set<string>();
      for (const who of players()) {
        for (const s of who.id === p.id ? near : statuesNear(who, WATCH_M, names)) {
          if (led.has(s.key) || away(who, s) > WATCH_M) continue;
          led.add(s.key);
          of(s).lead?.(s);
        }
      }
    },
    /** The record moved, here or on the leader. */
    changed(before?: GameState['missions']) {
      for (const key of Object.keys(record())) {
        const n = found(key), was = told[key] ?? 0, s = n === was ? null : statueAt(key);
        if (!s || !kinds[s.kind]) continue;
        told[key] = n;
        moved[key] = now();
        const here = away(me(), s) < HERE_M, kind = of(s);
        kind.changed(s, n, here);
        if (n < OPEN || was >= OPEN) continue;
        tales.opened(key, here, (kind.prizeIn ?? 0) + TALE_AFTER_MS);
        if (here || leadsWorld()) pay(kind, n);
      }
      tales.changed();
      stands.changed(before);
      stars.changed(before);
    },
    /** Another world was loaded: what it has already given is not given again. */
    reset() {
      once.clear(); from = null; near = []; due = [];
      told = Object.fromEntries(Object.keys(record()).map((k) => [k, found(k)]));
      moved = {};
      tales.reset(); knight.reset(); whale.reset(); stands.reset(); stars.reset(); bow.reset(); gyre.reset(); carp.reset(); deeps.reset(); grotto.reset(); listener.reset(); icebound.reset(); rumours.reset(); isle.reset();
    },
  };
}
