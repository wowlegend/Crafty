// duelRun.js — the friendly battle, run (net/duel.js holds its rules). On the leader it moves the record; on every browser
// it lands this player's blows on the others, breaks the battle off when something real hurts this player, and lets them feel a hit.
import { useGameStore } from '../store/useGameStore.jsx';
import { isPointInCone } from '../combat/cone.js';
import { inDragonFight } from '../game/bossCombat.ts';
import { deeds } from '../game/playerDeeds.js';
import { EVENTS, on } from '../game/eventBus.ts';
import { GameMethods } from '../GameMethods.ts';
import type { GameState } from '../store/gameState.ts';
import type { Flat, Point } from '../types/place.ts';
import { eyeOf } from '../render/playerEye.ts';
import { playerFight } from '../fight/playerFight.ts';
import { BLOWS, HEARTS, OPEN_MS, ASK_M, ASK_MS, COUNT_MS, OVER_MS, ROUND_MS, answer, ask, begin, breakOff, fight, leave, outside, strike, timeUp } from './duel.ts';
import type { Battle, Blow, Duel } from './duel.ts';
import { me, players } from './players.ts';
import type { Player } from './players.ts';
import { act, leadsWorld, net, onAct } from './role.ts';

const TICK_MS = 200;
const PUSH: Record<Blow, number> = { light: 7, finisher: 16, heavy: 24, spell: 9 };

/** Whether something is up at `at` that a friendly battle, in which nobody is hurt, would be a shield from: a night's siege, the dragon, the giant. */
const atWar = (s: Pick<GameState, 'siege' | 'bossActive' | 'giantFight'>, at: Flat) => !!(s.siege && !s.siege.broken) || s.bossActive && inDragonFight(at.x, at.z) || !!s.giantFight;
/** Whether a battle may start now, asked for from `at`. */
export const mayDuel = (s: Pick<GameState, 'duel' | 'siege' | 'bossActive' | 'giantFight'>, at: Flat) => !s.duel && !atWar(s, at);
/** The friends near enough to be asked. */
export const nearby = (by: Point & { id: number }, all: readonly Player[]) => all.filter((p) => p.id !== by.id && p.alive && !p.away && Math.hypot(p.x - by.x, p.z - by.z) <= ASK_M);

/** Whether the player at eye height `p` stands on the ship. */
const aboard = (p: Point) => !!GameMethods.ship?.bears(p);

export function createDuelRun() {
  const store = useGameStore;
  const duel = () => store.getState().duel;
  let since = 0; // when the record's phase or round began here
  let stage = '';
  let tickedAt = performance.now();
  const last = new Map<string, number>(); // `from to` -> when that one's last blow on that other counted: a wide swing may meet two
  const openTill = new Map<number, number>(); // whose blow was turned away, and until when they land none
  let feltHit: Battle['hit'] = null;

  const all = () => players().map((p): Player & { aboard: boolean } => (p.self ? { ...p, aboard: aboard(p), dodging: !!deeds.dodging, guard: playerFight.guarding, yaw: playerFight.facing(store.getState().gameCamera ? eyeOf(store.getState().gameCamera!).rotation.y : 0) } : { ...p, aboard: aboard(p) }));
  const write = (next: Duel | null) => { if (next !== duel()) store.setState({ duel: next }); };

  const offs = [
    onAct('duel.ask', (_, by) => {
      const from = by && all().find((p) => p.id === by.id);
      if (from?.alive && mayDuel(store.getState(), from)) write(ask(from, nearby(from, all())));
    }),
    onAct('duel.answer', (yes: unknown, by) => { if (by) write(answer(duel(), by.id, yes === true, all())); }),
    onAct('duel.quit', (_, by) => { if (by) write(leave(duel(), by.id)); }),
    onAct('duel.break', (_, by) => { const d = duel(); if (d && d.phase !== 'ask' && d.in.includes(by?.id)) write(breakOff(d)); }),
    on(EVENTS.playerHurt, () => { if (store.getState().sparring) act('duel.break', null, me()); }),
    onAct('duel.hit', (a, by) => {
      const now = performance.now();
      const from = all().find((p) => p.id === by?.id), to = all().find((p) => p.id === a?.to);
      if (now < (openTill.get(by.id) ?? 0)) return;
      const next = strike(duel(), from, to, a?.k, now - (last.get(`${by.id} ${a?.to}`) ?? -Infinity));
      if (next === duel()) return;
      last.set(`${by.id} ${a?.to}`, now);
      if (next && next.phase !== 'ask' && next.hit?.a === 'parry') openTill.set(by.id, now + OPEN_MS);
      write(next);
    }),
    store.subscribe((s, was) => { if (s.duel !== was.duel) heard(s.duel); }),
  ];

  /** The record changed: the clock of its phase starts here, and a blow on this player is felt. */
  function heard(d: Duel | null) {
    const now = d ? `${d.phase}${d.phase === 'ask' ? 0 : d.n}` : '';
    if (now !== stage) { stage = now; since = performance.now(); }
    const id = me().id;
    const s = store.getState();
    const fighting = !!d && (d.phase === 'count' || d.phase === 'fight') && d.in.includes(id);
    if (!!s.sparring !== fighting) store.setState({ sparring: fighting });
    const h = d && d.phase !== 'ask' ? d.hit : null;
    if (!h || h === feltHit || (feltHit && h.n === feltHit.n && h.by === feltHit.by)) { if (!h) feltHit = null; return; }
    feltHit = h;
    const to = players().find((p) => p.id === h.to), by = players().find((p) => p.id === h.by);
    if (!to || !by) return;
    if (h.by === id && h.a === 'parry') playerFight.theirs.turnedAway(OPEN_MS);
    if (h.to === id && playerFight.theirs.sparred({ x: by.x, y: by.y, z: by.z }, BLOWS[h.k] / HEARTS, h.k === 'heavy' || h.k === 'spell', h.a ?? null)) {
      if (h.a) return; // held or turned: they stand where they stood
    } else s.playSpatialSound?.(h.a ? 'parry' : 'hit', [to.x, to.y - 0.5, to.z], h.a === 'guard' ? 0.75 : h.k === 'heavy' ? 0.8 : 1, 30);
    if (h.to !== id) return;
    const dx = to.x - by.x, dz = to.z - by.z, far = Math.hypot(dx, dz) || 1, push = PUSH[h.k] ?? 7;
    s.triggerCameraShake?.(h.k === 'heavy' ? 1.6 : 0.8);
    s.playerRigidBodyRef?.current?.applyImpulse?.({ x: (dx / far) * push, y: h.k === 'heavy' ? 7 : 2, z: (dz / far) * push }, true);
  }

  const rivals = () => {
    const d = duel(), id = me().id;
    if (d?.phase !== 'fight' || !d.in.includes(id) || !(d.hearts[id] > 0)) return [];
    return players().filter((p) => p.id !== id && d.in.includes(p.id) && d.hearts[p.id] > 0);
  };
  const chest = (p: Point) => ({ x: p.x, y: p.y - 0.6, z: p.z });

  net.swing = (at, dir, range, angle, k) => {
    let landed = false;
    for (const p of rivals()) if (isPointInCone(at, dir, chest(p), range, angle)) { act('duel.hit', { to: p.id, k }, me()); landed = true; }
    return landed;
  };
  net.boltHits = (at, r) => {
    for (const p of rivals()) {
      const c = chest(p);
      if (Math.hypot(c.x - at.x, c.y - at.y, c.z - at.z) > r) continue;
      act('duel.hit', { to: p.id, k: 'spell' }, me());
      return true;
    }
    return false;
  };

  net.rivals = () => rivals().map(chest);

  return {
    /** Ms since the phase it is in began, on this browser's clock. */
    age: () => performance.now() - since,
    /** Once a frame; the leader's clock moves the battle on. */
    tick(now = performance.now()) {
      const dt = (now - tickedAt) / 1000;
      const d = duel();
      if (dt * 1000 < TICK_MS) return;
      tickedAt = now;
      if (!d || !leadsWorld()) return;
      const s = store.getState();
      const here = all();
      if (d.phase !== 'over' && here.some((p) => d.in.includes(p.id) && atWar(s, p))) { write(breakOff(d)); return; }
      let next: Duel | null = d;
      for (const id of d.in) if (!here.find((p) => p.id === id)?.alive) next = leave(next, id);
      const age = now - since;
      if (next !== d) write(next);
      else if (d.phase === 'ask' && age > ASK_MS) write(begin(d, here));
      else if (d.phase === 'count' && age > COUNT_MS) write(fight(d));
      else if (d.phase === 'fight') write(age > ROUND_MS ? timeUp(d) : outside(d, here, Math.min(dt, 1)));
      else if (d.phase === 'over' && age > OVER_MS) write(null);
    },
    stop() {
      for (const off of offs) off();
      Object.assign(net, { swing: null, boltHits: null, rivals: null });
      store.setState({ duel: null, sparring: false });
    },
  };
}
