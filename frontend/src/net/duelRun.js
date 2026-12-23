// duelRun.js — the friendly battle, run (net/duel.js holds its rules). On the leader it moves the record; on every browser
// it lands this player's blows on the others, keeps this player from real harm while they fight, and lets them feel a hit.
import { useGameStore } from '../store/useGameStore';
import { isPointInCone } from '../combat/cone.js';
import { deeds } from '../game/playerDeeds.js';
import { act, leadsWorld, net, onAct } from './role.js';
import { me, players } from './players.js';
import { ASK_M, ASK_MS, COUNT_MS, OVER_MS, ROUND_MS, answer, ask, begin, fight, leave, outside, strike, timeUp } from './duel.js';

const TICK_MS = 200;
const PUSH = { light: 7, finisher: 16, heavy: 24, spell: 9 };

/** Whether a battle may start now: not in the middle of a night's siege, or beside the dragon. */
export const mayDuel = (s) => !s.duel && !(s.siege && !s.siege.broken) && !s.bossActive;
/** The friends near enough to be asked. */
export const nearby = (by, all) => all.filter((p) => p.id !== by.id && p.alive && !p.away && Math.hypot(p.x - by.x, p.z - by.z) <= ASK_M);

export function createDuelRun() {
  const store = useGameStore;
  const duel = () => store.getState().duel;
  let since = 0; // when the record's phase or round began here
  let stage = '';
  let tickedAt = performance.now();
  const last = new Map(); // `from to` -> when that one's last blow on that other counted: a wide swing may meet two
  let feltHit = null;

  const all = () => players().map((p) => (p.self ? { ...p, dodging: !!deeds.dodging } : p));
  const write = (next) => { if (next !== duel()) store.setState({ duel: next }); };

  const offs = [
    onAct('duel.ask', (_, by) => {
      const from = by && all().find((p) => p.id === by.id);
      if (from?.alive && mayDuel(store.getState())) write(ask(from, nearby(from, all())));
    }),
    onAct('duel.answer', (yes, by) => { if (by) write(answer(duel(), by.id, yes === true, all())); }),
    onAct('duel.quit', (_, by) => { if (by) write(leave(duel(), by.id)); }),
    onAct('duel.hit', (a, by) => {
      const now = performance.now();
      const from = all().find((p) => p.id === by?.id), to = all().find((p) => p.id === a?.to);
      const next = strike(duel(), from, to, a?.k, now - (last.get(`${by?.id} ${a?.to}`) ?? -Infinity));
      if (next === duel()) return;
      last.set(`${by.id} ${a.to}`, now);
      write(next);
    }),
    store.subscribe((s, was) => { if (s.duel !== was.duel) heard(s.duel); }),
  ];

  /** The record changed: the clock of its phase starts here, and a blow on this player is felt. */
  function heard(d) {
    const now = d ? `${d.phase}${d.n ?? 0}` : '';
    if (now !== stage) { stage = now; since = performance.now(); }
    const id = me().id;
    const s = store.getState();
    const fighting = !!d && (d.phase === 'count' || d.phase === 'fight') && d.in.includes(id);
    if (!!s.sparring !== fighting) store.setState({ sparring: fighting });
    const h = d?.hit;
    if (!h || h === feltHit || (feltHit && h.n === feltHit.n && h.by === feltHit.by)) { if (!h) feltHit = null; return; }
    feltHit = h;
    const to = players().find((p) => p.id === h.to), by = players().find((p) => p.id === h.by);
    if (!to || !by) return;
    s.playSpatialSound?.('hit', [to.x, to.y - 0.5, to.z], h.k === 'heavy' ? 0.8 : 1, 30);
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
  const chest = (p) => ({ x: p.x, y: p.y - 0.6, z: p.z });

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
      if (d.phase !== 'over' && (s.bossActive || (s.siege && !s.siege.broken))) { write(null); return; }
      let next = d;
      for (const id of d.in) if (!here.find((p) => p.id === id)?.alive) next = leave(next, id);
      const age = now - since;
      if (next !== d) write(next);
      else if (d.phase === 'ask' && age > ASK_MS) write(begin({ ...d, asked: [] }, here));
      else if (d.phase === 'count' && age > COUNT_MS) write(fight(d));
      else if (d.phase === 'fight') write(age > ROUND_MS ? timeUp(d) : outside(d, here, Math.min(dt, 1)));
      else if (d.phase === 'over' && age > OVER_MS) write(null);
    },
    stop() {
      for (const off of offs) off();
      Object.assign(net, { swing: null, boltHits: null });
      store.setState({ duel: null, sparring: false });
    },
  };
}
