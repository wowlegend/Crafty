// mobSync.js — one crowd of mobs on every friend's screen.
//
// Each mob is run by one browser: the host's while the host is near it, else the nearest friend's. A browser holds the
// ground only round its own player, so nobody else could walk that mob, and a friend off on their own fights with no
// delay at all. The others draw it where its browser says it is (`remote: true`), and send it the blows they land.
//
// Friends' browsers talk only to the host's, which keeps a record of every mob it does not run (`known`) and passes each
// friend the ones near them. A record becomes a drawn mob when it is near this browser's player.
import * as THREE from 'three';
import { ecs, mobsQuery } from '../ecs/world';
import { MOB_TYPES, mobEntity } from '../game/mobTypes.js';
import { ELITE_RANKS } from '../game/eliteRank.js';
import { GameMethods } from '../GameMethods';
import { useGameStore } from '../store/useGameStore';
import { worldNow } from '../game/worldClock.js';
import { damageArgsForAttack } from '../game/mobDamage.js';
import { retireMob } from '../game/retireMob.js';
import { EVENTS, emit } from '../game/eventBus.js';
import { me } from './players.js';
import { net } from './role.js';
import { M } from './codec.js';
import { spawnHazard } from '../game/mobHazards.js';

/** A mob is shown to a player within this, metres, and dropped past the second number: apart, so none flickers. */
export const SHOW_M = 96;
export const HIDE_M = 112;
/** The host runs a mob within this of them; one they already run stays theirs to the second number. */
export const LEAD_M = 56;
export const KEEP_M = 66;
/** Past the host's reach the nearest friend takes a mob within this of them. */
export const TAKE_M = 72;
/** A kill pays everyone fighting within this of it. */
export const SHARE_M = 40;
/** What a friend's browser may do to one mob in one blow, and how many blows a second: far past any build, short of a flood. */
const MAX_BLOW = 5000;
const MAX_BLOWS_PER_S = 80;
const REACH_M = 90;
const MAX_MOBS = 400;

/** A friend keeps a mob another friend is nearer to until they are this much nearer, so two side by side trade none. */
const HOLD_M = 12;

// A mob's record: what another browser needs to draw it, or to run it. A name not here never leaves this browser and is
// never taken from another, since what a mob may carry decides what it drops and pays. A mission marks its mobs with
// fields named quest... or mission....
const isText = (v) => typeof v === 'string' && v.length <= 64;
const isPlace = (v) => typeof v === 'number' && Math.abs(v) < 1e6;
const isFlag = (v) => typeof v === 'boolean';
const isTime = (v) => typeof v === 'number' && v >= 0 && v < 1e12;
const between = (lo, hi) => (v) => typeof v === 'number' && v >= lo && v <= hi;
const FACTS = {
  passive: isFlag, natural: isFlag, calmed: isFlag, routed: isFlag, elite: (v) => Object.hasOwn(ELITE_RANKS, v), legMode: isText, baseType: isText,
  siegeRole: isText, holdKey: isText, siegeWave: between(0, 100), marchX: isPlace, marchZ: isPlace,
  maxHealth: between(1, 60000), speed: between(0, 20), damage: between(0, 500),
  warden: isFlag, crusted: isFlag, warnAt: isTime, waveAt: isTime, waveX: isPlace, waveZ: isPlace,
};
/** The leader's directors write these on whichever copy they hold, so the leader's word on them goes to the mob's runner. */
const LED = ['siegeRole', 'siegeWave', 'holdKey', 'marchX', 'marchZ', 'routed', 'natural', 'crusted', 'warnAt', 'waveAt', 'waveX', 'waveZ'];
/** Moments on the world's clock. Each browser's clock is its own, so these travel as the leader's. */
const TIMES = ['warnAt', 'waveAt'];
const MARK = /^(quest|mission)[A-Za-z0-9]{0,24}$/;
const fact = (k, v) => (Object.hasOwn(FACTS, k) ? FACTS[k](v) : MARK.test(k) && (isText(v) || isFlag(v) || isPlace(v)));

/** How far the leader's world clock stands ahead of this browser's, ms; 0 on the leader's own. */
let ahead = 0;
const shift = (f, by) => { if (by) for (const k of TIMES) if (f[k] > 0) f[k] += by; return f; };

/** A mob's standing facts as plain JSON: what another browser needs to draw it, or to run it. */
export function packMob(e) {
  const f = {};
  for (const k in e) if (fact(k, e[k])) f[k] = e[k];
  shift(f, ahead);
  return { id: e.id, y: e.type, f };
}

const inRange = (v, lo, hi, d) => (typeof v === 'number' && v >= lo && v <= hi ? v : d);

/** The entity a packed mob describes, or null for one no build here knows. */
export function unpackMob(m, x, y, z) {
  if (!m || !Number.isInteger(m.id) || m.id <= 0 || !Object.hasOwn(MOB_TYPES, m.y)) return null;
  const e = mobEntity(m.y, m.id, new THREE.Vector3(x, y, z));
  applyFacts(e, m.f);
  e.health = e.maxHealth;
  return e;
}

/** Put the facts `f` on `e`, and take off those of `was`, its record before, that are no longer true. */
function applyFacts(e, f, was = null, but = null) {
  const now = shift(f && typeof f === 'object' ? { ...f } : {}, -ahead);
  for (const k in was ?? {}) if (fact(k, was[k]) && !Object.hasOwn(now, k) && !but?.includes(k)) delete e[k];
  for (const k of Object.keys(now).slice(0, 60)) if (fact(k, now[k]) && !but?.includes(k)) e[k] = now[k];
}

/**
 * Whose browser should run a mob at (x, z): `players` are { id, x, z, alive, away }, 0 the host. `owner` is who runs it
 * now. Pure.
 */
export function ownerFor(x, z, owner, players) {
  let best = null, bestD = Infinity;
  for (const p of players) {
    if (p.away) continue;
    const d = Math.hypot(p.x - x, p.z - z) - (p.id === owner && p.id !== 0 ? HOLD_M : 0);
    if (p.id === 0 && d <= (owner === 0 ? KEEP_M : LEAD_M)) return 0;
    if (d < bestD) { bestD = d; best = p.id; }
  }
  return best !== null && best !== 0 && bestD <= TAKE_M ? best : owner;
}

/**
 * @param {object} deps
 * @param {boolean} deps.host
 * @param {() => number} deps.self this browser's player id
 * @param {(to: number, msg: object) => void} deps.send to one player (a friend's browser hands the host whatever is not for it)
 * @param {() => object[]} deps.friends the friends' records (net/players.js)
 * @param {() => object[]} deps.everyone every player's record, this browser's first
 */
export function createMobSync({ host, self, send, friends, everyone }) {
  /** Mobs other browsers run: id -> { id, owner, m, text, x, y, z, rotation, health, flags, windup, stagger, struck, at, entity } */
  const known = new Map();
  /** What each peer has been shown: player id -> Map(mob id -> the facts' text sent). */
  const shown = new Map();
  const texts = new Map(); // id -> { m, text } of the mobs run here, repacked with each roll
  const budgets = new Map();
  let blows = [];

  const isMine = (e) => e && !e.remote && !e.isStatic;
  const mine = () => mobsQuery.entities.filter((e) => isMine(e) && e.health > 0);
  const find = (id) => mobsQuery.entities.find((e) => e.id === id) ?? null;
  const peers = () => (host ? friends() : [{ id: 0, x: 0, z: 0, all: true }]);
  const dropEntity = (e) => { if (e && !e.dyingUntil) ecs.remove(e); };
  const shownTo = (id) => { let seen = shown.get(id); if (!seen) shown.set(id, (seen = new Map())); return seen; };
  /** A record's mob as it stands in this world, null once it is gone from it (swept, or never drawn). */
  const drawn = (r) => (r.entity && ecs.has(r.entity) ? r.entity : (r.entity = null));

  /* ---------- what this browser tells the others ---------- */

  /** Four times a second: introduce the mobs that came near each peer, tell what changed about them, take leave of the rest. */
  function roll() {
    const list = mine();
    texts.clear();
    for (const e of list) {
      const m = packMob(e);
      texts.set(e.id, { m, text: JSON.stringify(m.f), x: e.position.x, y: e.position.y, z: e.position.z });
    }
    for (const p of peers()) {
      const seen = shownTo(p.id);
      const still = new Set();
      const offer = (id, rec, owner) => {
        const d = p.all ? 0 : Math.hypot(rec.x - p.x, rec.z - p.z);
        const had = seen.get(id);
        if (d > (had === undefined ? SHOW_M : HIDE_M)) return;
        still.add(id);
        if (had === rec.text) return;
        seen.set(id, rec.text);
        send(p.id, { t: 'mob', o: owner, m: rec.m, p: [rec.x, rec.y, rec.z] });
      };
      for (const [id, rec] of texts) offer(id, rec, self());
      if (host) for (const [id, rec] of known) if (rec.owner !== p.id) offer(id, rec, rec.owner);
      for (const id of seen.keys()) {
        if (still.has(id)) continue;
        seen.delete(id);
        // One that is now that peer's own to run has not gone anywhere.
        if (known.get(id)?.owner !== p.id) send(p.id, { t: 'gone', id });
      }
    }
  }

  /** The mobs for one peer's state packet, as net/codec.js takes them, nearest first when there are more than `room`. */
  function snapshot(peer, room) {
    const seen = shown.get(peer.id);
    if (!seen || seen.size === 0) return [];
    const now = worldNow();
    const out = [];
    for (const e of mobsQuery.entities) {
      if (!isMine(e) || !(e.health > 0) || !seen.has(e.id)) continue;
      out.push({
        id: e.id, x: e.position.x, y: e.position.y, z: e.position.z, rotation: e.rotation, health: e.health,
        flags: (e.isAggro ? M.aggro : 0) | (e.isMoving ? M.moving : 0) | (e.isCoverSeeking ? M.cover : 0),
        windup: Math.max(0, (e.windupUntil || 0) - now), stagger: Math.max(0, (e.staggerUntil || 0) - now),
        struck: e.lastAttackTime ? now - e.lastAttackTime : 1020,
      });
    }
    if (host) for (const r of known.values()) if (r.owner !== peer.id && seen.has(r.id) && r.at) out.push(r);
    if (out.length > room) {
      const far = (m) => (peer.all ? 0 : (m.x - peer.x) ** 2 + (m.z - peer.z) ** 2);
      out.sort((a, b) => far(a) - far(b));
      out.length = room;
    }
    return out;
  }

  /** Once a second, and at once when this browser is about to stop: hand each mob to the browser that should run it. */
  function settle() {
    const all = everyone();
    for (const e of mine()) {
      const to = ownerFor(e.position.x, e.position.z, self(), all);
      if (to !== self()) give(e, to);
    }
    if (!host) return;
    for (const r of [...known.values()]) {
      lead(r);
      const owner = all.find((p) => p.id === r.owner);
      if (owner && !owner.away && r.owner !== self()) continue;
      rehome(r, all, !owner);
    }
  }

  /** The directors' word on a mob a friend runs: what they wrote on the copy here goes to its runner. */
  function lead(r) {
    const e = drawn(r);
    if (!e || r.owner === self()) return;
    const f = {};
    for (const k of LED) if (fact(k, e[k])) f[k] = e[k];
    const text = JSON.stringify(f);
    if (text === r.led) return;
    r.led = text;
    send(r.owner, { t: 'lead', id: r.id, f });
  }

  /** A mob whose runner left or looked away: to the host, to another friend near it, or, with nobody left who ran it, gone. */
  function rehome(r, all, gone) {
    const to = ownerFor(r.x, r.z, -1, all);
    if (to === 0) { adopt(r); return; }
    if (to > 0 && to !== r.owner) {
      r.owner = to;
      r.led = null;
      send(to, { t: 'give', to, m: r.m, p: [r.x, r.y, r.z], r: r.rotation, h: r.health, a: !!(r.flags & M.aggro), w: 0 });
    } else if (gone) forget(r.id);
  }

  function give(e, to) {
    const now = worldNow();
    const m = packMob(e);
    const pos = [e.position.x, e.position.y, e.position.z];
    send(to, { t: 'give', to, m, p: pos, r: e.rotation, h: e.health, a: !!e.isAggro, w: Math.max(0, (e.windupUntil || 0) - now) });
    e.remote = true;
    const rec = record(e.id, to, m, pos);
    rec.entity = e;
    Object.assign(rec, { rotation: e.rotation, health: e.health, led: null });
    shownTo(to).delete(e.id);
  }

  function adopt(r) {
    const e = drawn(r) ?? unpackMob(r.m, r.x, r.y, r.z);
    r.owner = self();
    if (!e) return null; // of a kind whose chunk is still on its way: show() takes it when it is known
    const had = r.entity === e;
    known.delete(r.id);
    delete e.remote;
    e.moveTimer = 0;
    e.isAggro = !!(r.flags & M.aggro);
    if (r.health > 0) e.health = Math.min(r.health, e.maxHealth);
    if (!had) ecs.add(e);
    return e;
  }

  function record(id, owner, m, [x, y, z]) {
    let r = known.get(id);
    if (!r) {
      if (known.size >= MAX_MOBS) forget(known.keys().next().value);
      known.set(id, (r = { id, rotation: 0, health: 0, flags: 0, windup: 0, stagger: 0, struck: 1020, at: 0, entity: null, blowAt: 0, led: null }));
    }
    Object.assign(r, { owner, m, text: JSON.stringify(m.f), x, y, z });
    return r;
  }

  function forget(id) {
    const r = known.get(id);
    if (!r) return;
    known.delete(id);
    dropEntity(drawn(r));
  }

  /** Near records are drawn, far ones are only kept. One the leader's directors are moving stays, for them to move. */
  function show() {
    const p = me();
    for (const r of known.values()) {
      if (r.owner === self()) { adopt(r); continue; }
      const d = Math.hypot(r.x - p.x, r.z - p.z);
      const e = drawn(r);
      if (!e && d <= SHOW_M) {
        const n = unpackMob(r.m, r.x, r.y, r.z);
        if (!n) continue;
        n.remote = true;
        if (r.health > 0) n.health = r.health;
        r.entity = n;
        ecs.add(n);
      } else if (e && d > HIDE_M && !(host && (e.siegeRole != null || e.holdKey != null))) {
        dropEntity(e);
        r.entity = null;
      }
    }
  }

  /* ---------- what the others tell this browser ---------- */

  const near = (p) => { const m = me(); return Math.hypot(m.x - p[0], m.z - p[2]) < SHOW_M; };
  const place = (p) => Array.isArray(p) && p.length === 3 && p.every((v) => Number.isFinite(v) && Math.abs(v) < 1e6);
  // Its type need not be known yet: the creatures' own chunk may still be on its way here, and show() draws it after.
  const packed = (m) => m && typeof m === 'object' && Number.isInteger(m.id) && m.id > 0 && typeof m.y === 'string' && m.y.length < 40;

  /** One peer's mobs from its state packet. `from` may only move the mobs it runs; the host speaks for everyone's. */
  function onState(from, mobs) {
    const now = worldNow();
    const wall = performance.now();
    for (const m of mobs) {
      const r = known.get(m.id);
      if (!r || (host && r.owner !== from)) continue;
      const hurt = r.at && m.health < r.health;
      const wound = r.windup > 0;
      Object.assign(r, m, { at: wall });
      const e = drawn(r);
      if (!e || e.dyingUntil) continue;
      e.position.set(m.x, m.y, m.z);
      e.rotation = m.rotation;
      e.isAggro = !!(m.flags & M.aggro);
      e.isMoving = !!(m.flags & M.moving);
      e.isCoverSeeking = !!(m.flags & M.cover);
      // A blow struck here shows at once; its browser's count catches up a moment later, so it is not raised meanwhile.
      if (m.health < e.health || wall - r.blowAt > 500) e.health = Math.max(1, m.health);
      if (hurt && wall - r.blowAt > 500) e.lastHit = wall;
      const until = m.windup > 0 ? now + m.windup : 0;
      if (!(e.staggerUntil > now) && Math.abs((e.windupUntil || 0) - until) > 60) e.windupUntil = until;
      if (m.windup > 0 && !wound) emit(EVENTS.windupStart, e.type, [m.x, m.y, m.z], e);
      if (m.stagger > 0 && now + m.stagger > (e.staggerUntil || 0) + 60) {
        e.staggerUntil = now + m.stagger;
        e.windupUntil = 0;
        r.seenStagger = e.staggerUntil;
      }
      if (m.struck < 1000) e.lastAttackTime = now - m.struck;
    }
  }

  const may = (from) => {
    const t = performance.now();
    let b = budgets.get(from);
    if (!b || t - b.at > 1000) budgets.set(from, (b = { at: t, n: 0 }));
    return ++b.n <= MAX_BLOWS_PER_S;
  };

  ahead = 0;
  const handlers = {
    mob(from, { o, m, p }) {
      if (!packed(m) || !place(p)) return;
      const owner = host ? from : o;
      if (!Number.isInteger(owner) || owner === self() || isMine(find(m.id))) return; // already run here
      const had = known.get(m.id);
      if (host && had && had.owner !== from) return;
      const was = had?.m.f;
      const r = record(m.id, owner, m, had ? [had.x, had.y, had.z] : p);
      if (drawn(r)) applyFacts(r.entity, m.f, was, host ? LED : null);
    },
    gone(from, { id }) {
      const r = known.get(id);
      if (r && (!host || r.owner === from)) forget(id);
    },
    give(from, msg) {
      const { m, p, r: rotation, h, a, w } = msg;
      if (!packed(m) || !place(p)) return;
      const had = known.get(m.id);
      if (host && had && had.owner !== from) return;
      if (isMine(find(m.id))) return;
      const was = had?.m.f;
      const to = host ? msg.to : self();
      const r = record(m.id, to, m, p);
      Object.assign(r, { health: inRange(h, 0, 60000, 0), rotation: Number.isFinite(rotation) ? rotation : 0, flags: a ? M.aggro : 0, led: null });
      const e = drawn(r);
      if (e) { applyFacts(e, m.f, was); e.position.set(p[0], p[1], p[2]); }
      // The giver draws it still, and must hear of it from here on.
      if (host) shownTo(from).set(m.id, r.text);
      if (to === self()) {
        const took = adopt(r);
        if (took) took.windupUntil = w > 0 && w < 1000 ? worldNow() + w : 0;
      } else if (friends().some((f) => f.id === to && !f.away)) send(to, msg);
      else rehome(r, everyone().filter((q) => q.id !== to), true);
    },
    lead(from, { id, f }) {
      const e = find(id);
      if (host || !isMine(e) || !f || typeof f !== 'object') return;
      const led = shift({ ...f }, -ahead);
      for (const k of LED) if (fact(k, led[k])) e[k] = led[k]; else delete e[k];
    },
    retire(from, { id }) {
      const e = find(id);
      if (isMine(e)) retireMob(e);
    },
    hit(from, msg) {
      const { id, d, y, k, s, w, l } = msg;
      if (!Number.isInteger(id) || !may(from)) return;
      const r = host ? known.get(id) : null;
      if (r) { if (r.owner !== from) send(r.owner, { ...msg, b: from }); return; }
      const e = find(id);
      if (!isMine(e) || !(e.health > 0)) return;
      const by = host ? from : msg.b ?? 0;
      const f = everyone().find((q) => q.id === by);
      if (!f || Math.hypot(f.x - e.position.x, f.z - e.position.z) > REACH_M) return;
      const now = worldNow();
      if (s > 0 && s < 10000) e.staggerUntil = Math.max(e.staggerUntil || 0, now + s);
      if (w) e.windupUntil = 0;
      if (Array.isArray(l) && l[0] >= 0 && l[0] <= 1 && l[1] > 0 && l[1] < 20000) {
        e.spellSlowMult = l[0];
        e.spellSlowUntil = performance.now() + l[1];
      }
      if (d > 0) {
        e.hitBy = by;
        // A friend's squad or a trap of theirs strikes for nobody's reward, as here.
        GameMethods.damageMob?.(id, Math.min(d, MAX_BLOW), typeof y === 'string' ? y.slice(0, 20) : 'physical', msg.o === true ? 'friend' : 'ally', false);
      }
      const shove = Array.isArray(k) && k.length === 2 && k.every(Number.isFinite) ? k : null;
      if (shove) {
        const len = Math.hypot(shove[0], shove[1]);
        const c = len > 60 ? 60 / len : 1;
        e.knockback = [shove[0] * c, 0, shove[1] * c];
        if (len > 0) e.hitDirection = new THREE.Vector3(shove[0] / len, 0, shove[1] / len);
      } else if (d > 0) e.knockback = null;
    },
    kill(from, { id, b, p }) {
      const r = known.get(id);
      if (!r || (host && r.owner !== from)) return;
      if (host) pass(from, id, { t: 'kill', id, b, p });
      const e = drawn(r);
      known.delete(id);
      if (!e || e.dyingUntil) return;
      if (place(p)) e.position.set(p[0], p[1], p[2]);
      e.health = 0;
      GameMethods.killMob?.(e, whose(e, Number.isInteger(b) ? b : -1));
    },
    strike(from, { id, to, y, d, p }) {
      if (host && to !== 0) { if (friends().some((f) => f.id === to) && known.get(id)?.owner === from) send(to, { t: 'strike', id, to, y, d, p }); return; }
      if (!(d > 0) || !place(p) || !may(from)) return;
      const e = known.get(id)?.entity;
      if (e && e.staggerUntil > worldNow()) return; // the dodge that staggered it here was in time
      // The blow was thrown at where this player stood a moment ago: a step out of its reach since is a miss.
      const q = me();
      if (y !== 'leap' && Math.hypot(q.x - p[0], q.z - p[2]) > 6) return;
      const st = useGameStore.getState();
      st.damagePlayer?.(...damageArgsForAttack({ id, type: typeof y === 'string' ? y.slice(0, 20) : 'melee', damage: Math.min(d, 500), position: p }));
      st.playSpatialSound?.('attack', p, 1.1, 15);
    },
    arrow(from, { p, q, d, o, v }) {
      if (!place(p) || !place(q) || !may(from)) return;
      if (host) for (const f of friends()) if (f.id !== from) send(f.id, { t: 'arrow', p, q, d, o, v });
      if (near(p)) useGameStore.getState().spawnEnemyProjectile?.(p, q, { damage: inRange(d, 0, 500, undefined), owner: Number.isInteger(o) ? o : undefined, speed: inRange(v, 4, 60, undefined) });
    },
    // A ring, a thrown fire or a lane a monster run elsewhere put on the ground: this browser judges it against its own player.
    hazard(from, { k, p, r, w, d, o, f, l, i, h, b }) {
      if (typeof k !== 'string' || !place(p) || !(f == null || place(f)) || !may(from)) return;
      if (host) for (const q of friends()) if (q.id !== from) send(q.id, { t: 'hazard', k, p, r, w, d, o, f, l, i, h, b });
      if (near(p) || (f && near(f))) spawnHazard({ kind: /** @type {any} */ (k), x: p[0], y: p[1], z: p[2], r, warnMs: w, damage: d, owner: Number.isInteger(o) ? o : null, from: f ?? null, ttlMs: l, tickMs: i, height: h, burn: b });
    },
    // A friend bound this mob into their squad: it is theirs now, and no longer in the crowd.
    bound(from, { id }) {
      const r = known.get(id);
      if (r) {
        if (host && r.owner !== from) send(r.owner, { t: 'bound', id });
        forget(id);
        return;
      }
      const e = find(id);
      if (isMine(e)) retireMob(e);
    },
  };

  /** Tell every peer who was shown mob `id`, but `from`, and count it as gone from their screens. */
  function pass(from, id, msg) {
    for (const [pid, seen] of shown) {
      if (!seen.delete(id) || pid === from) continue;
      send(pid, msg);
    }
  }

  /** Whose kill it is for the player at this browser: their own, or a friend's nearby that they fought beside. */
  function whose(e, by) {
    if (by === self()) return 'player';
    if (by < 0) return 'hazard';
    const p = me();
    return p.alive && Math.hypot(p.x - e.position.x, p.z - e.position.z) <= SHARE_M ? 'player' : 'friend';
  }

  net.hit = (e, damage, type, source) => {
    const r = known.get(e.id);
    if (!r) return;
    r.blowAt = performance.now();
    blows.push({ e, d: Math.round(damage), y: type, own: source === 'player' || source === 'player-dot' });
  };
  net.strike = (prey, a) => send(prey, { t: 'strike', id: a.id, to: prey, y: a.type, d: a.damage, p: a.position });
  const toAll = (msg) => { if (host) for (const f of friends()) send(f.id, msg); else send(0, msg); };
  net.arrow = (p, q, shot = {}) => toAll({ t: 'arrow', p, q, d: shot.damage, o: shot.owner, v: shot.speed });
  net.hazard = (h) => toAll({
    t: 'hazard', k: h.kind, p: [h.x, h.y, h.z], r: h.r, w: Math.max(1, h.warnMs - h.age), d: h.damage, o: h.owner,
    f: h.kind === 'lob' || h.kind === 'line' ? [h.fx, h.fy, h.fz] : null, l: h.ttlMs, i: h.tickMs, h: h.height, b: h.burn,
  });
  net.killed = (e, source) => {
    const by = source === 'player' || source === 'player-dot' ? self() : source === 'friend' ? e.hitBy ?? -1 : -1;
    const msg = { t: 'kill', id: e.id, b: by, p: [e.position.x, e.position.y, e.position.z] };
    pass(-1, e.id, msg);
    return source === 'friend' ? whose(e, by) : source;
  };
  net.retire = (e) => { const r = known.get(e.id); if (r) send(r.owner, { t: 'retire', id: e.id }); };
  net.taken = (e) => {
    if (e.remote) {
      send(known.get(e.id)?.owner ?? 0, { t: 'bound', id: e.id });
      known.delete(e.id);
      delete e.remote;
    }
  };
  net.groundFor = (x, z) => friends().some((f) => !f.away && f.alive && Math.hypot(f.x - x, f.z - z) <= TAKE_M);
  net.spawnsHere = () => {
    if (host) return true;
    const p = me();
    // The host's own ring, and a friend's with a lower number, already fill the land round this player.
    return friends().every((f) => f.away || f.id > self() || Math.hypot(f.x - p.x, f.z - p.z) > TAKE_M);
  };

  return {
    roll,
    settle,
    snapshot,
    onState,
    /** The leader's world clock as its last packet had it. Followed in steps, so what was told of a moment stays told. */
    leaderClock(t) { const d = Math.round(t - worldNow()); if (Math.abs(d - ahead) > 60) ahead = d; },
    /** Every frame, before the mobs' own systems: send the blows landed since, with what the verb that struck them left on the mob. */
    flush() {
      if (blows.length) {
        const now = worldNow();
        const wall = performance.now();
        for (const { e, d, y, own } of blows) {
          const r = known.get(e.id);
          if (!r) continue;
          const k = e.knockback;
          const slow = e.spellSlowUntil > wall && e.spellSlowUntil !== r.seenSlow ? [e.spellSlowMult, e.spellSlowUntil - wall] : null;
          if (slow) r.seenSlow = e.spellSlowUntil;
          const stagger = e.staggerUntil > now && e.staggerUntil !== r.seenStagger ? e.staggerUntil - now : 0;
          if (stagger) r.seenStagger = e.staggerUntil;
          send(r.owner, { t: 'hit', id: e.id, d, y, o: own, k: k ? [k[0], k[2]] : null, s: stagger, w: stagger > 0, l: slow });
          e.knockback = null;
        }
        blows = [];
      }
      // A perfect dodge staggers a mob with no blow: that is told too.
      const now = worldNow();
      for (const r of known.values()) {
        const e = drawn(r);
        if (!e || !(e.staggerUntil > now) || e.staggerUntil === r.seenStagger) continue;
        r.seenStagger = e.staggerUntil;
        send(r.owner, { t: 'hit', id: e.id, d: 0, y: '', k: null, s: e.staggerUntil - now, w: true, l: null });
      }
      show();
    },
    /** A message from player `from`; whether it was one of this file's. */
    on(from, msg) {
      if (!Object.hasOwn(handlers, msg.t)) return false;
      handlers[msg.t](from, msg);
      return true;
    },
    left(id) { shown.delete(id); budgets.delete(id); },
    /** The world is one player's again: the host keeps the mobs near them, and the rest go. */
    stop() {
      for (const r of [...known.values()]) { if (host && drawn(r)) adopt(r); else forget(r.id); }
      Object.assign(net, { hit: null, strike: null, arrow: null, hazard: null, killed: null, taken: null, retire: null, groundFor: null, spawnsHere: null });
    },
    /** @internal tests and the dev readout */
    known,
  };
}
