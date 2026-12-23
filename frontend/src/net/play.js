// play.js — friends in one world, once their browsers are linked: who is here, where they are, and every message's way.
//
// The host's browser holds a link to each friend and passes on what one friend's says about the others; a friend's holds
// one, to the host (docs/superpowers/decisions.d/2026-12-23-coop-shape.md). Twenty times a second each side sends a state
// packet (net/codec.js) that may be lost; everything that must arrive goes over the other channel as JSON, routed by its
// `t` to the world (net/worldSync.js), the mobs (net/mobSync.js) or here.
import { travelPose } from '../travel/travel.js';
import { useGameStore } from '../store/useGameStore';
import { deeds } from '../game/playerDeeds.js';
import { BEAST_FORMS } from '../game/beasts.js';
import { getItemSlot } from '../game/equipment.js';
import { encodeState, decodeState, mobRoom, newer, P } from './codec.js';
import { cleanName, COLOURS } from './names.js';
import { me, setFriends } from './players.js';
import { net, setNetRole } from './role.js';
import { dragonFeed } from './dragonFeed.js';
import { bossCombat } from '../game/bossCombat.js';
import { worldNow } from '../game/worldClock.js';
import { createMobSync } from './mobSync.js';
import { createPartySync } from './partySync.js';
import { createDuelRun } from './duelRun.js';
import { createWorldSync } from './worldSync.js';

export const MAX_PLAYERS = 4;
const SEND_MS = 50;
const SLOWEST_MS = 400;
const ROLL_MS = 250;
const SETTLE_MS = 1000;
/** How far behind a friend is drawn: two packets and a little, so one lost packet leaves no gap. */
const BEHIND_MS = 110;
/** Past the newest packet a friend runs on this long the way they were going, then stops. */
const AHEAD_MS = 150;
/** Messages a second one friend's browser may send: a busy fight is under a hundred, a broken page has no end. */
const MAX_MESSAGES_PER_S = 600;
const JUMP_M = 12; // further than anyone moves between two packets: they were put there
const SPELLS = ['fireball', 'iceball', 'lightning', 'arcane'];
export const EMOTE_GAP_MS = 700;

const isColour = (c) => Number.isInteger(c) && c >= 0 && c < COLOURS.length;
const isWord = (v) => typeof v === 'string' && /^[a-z][a-z0-9_]{0,40}$/i.test(v);
const wrap = (a) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));

/** A friend as net/ui/Friends.jsx draws them and net/players.js counts them. */
function newFriend({ id, name, colour }) {
  return {
    id, self: false, name: cleanName(name), colour: isColour(colour) ? colour : id % COLOURS.length,
    x: 0, y: 0, z: 0, yaw: 0, pitch: 0, alive: false, grounded: true, dodging: false, gliding: false, held: false, away: false,
    beast: null, weapon: null, level: 1, health: 1, spell: null, swingAt: 0, swingStep: 0, heavy: false, castAt: 0, hurtAt: 0,
    emote: null, seen: false,
    // Not drawn: the packets still to be shown, how the friend's clock stands to this one, the counts last seen.
    track: [], ahead: Infinity, swings: null, casts: null, hurts: null, emoteAt: -Infinity, pointAt: -Infinity,
  };
}

/**
 * One session. `host` leads; a guest is given its `id` and the others by the host's welcome.
 * @param {object} deps
 * @param {boolean} deps.host
 * @param {number} [deps.id]
 * @param {{ name: number[], colour: number }} deps.card this player's own
 * @param {(friends: object[]) => void} deps.changed someone came, left or changed how they look
 * @param {(what: string, by: object) => void} [deps.said] 'join' | 'left' | 'emote' | 'ping', for the HUD
 * @param {(why: string) => void} [deps.ended] the host said goodbye: 'closed' | 'removed'
 */
export function createPlay({ host, id = 0, card, changed, said = () => {}, ended = () => {} }) {
  const friends = [];
  const links = new Map(); // player id -> { link, seq, last }
  let seq = 0;
  let sentAt = -Infinity, rolledAt = -Infinity, settledAt = -Infinity;
  let hurts = 0, hurtT = null;
  let lastLook = '';
  let over = false;
  // Never given twice while the world is open: a friend's number begins the ids of the mobs they made.
  let lastId = 0;

  const send = (to, msg) => { links.get(host ? to : 0)?.link.send(msg); };
  const friend = (fid) => friends.find((f) => f.id === fid);
  const self = { away: false };
  const everyone = () => {
    const m = me();
    return [{ id: m.id, x: m.x, y: m.y, z: m.z, alive: m.alive, away: self.away }, ...friends.filter((f) => f.seen)];
  };
  const mobs = createMobSync({ host, self: () => id, send, friends: () => friends.filter((f) => f.seen), everyone });
  // The world goes to everyone linked, those still loading it too: what changes meanwhile must not be missed.
  const linked = () => (host ? [...links.keys()].map((k) => friend(k) ?? { id: k, x: 0, y: 0, z: 0 }) : []);
  const world = createWorldSync({ host, send, friends: linked });
  dragonFeed.reset();
  if (host) net.dragonMove = (m, a, w) => { for (const f of friends) send(f.id, { t: 'dragon', m, a, w }); };
  const party = createPartySync({ host, tell: (msg, but) => { if (!host) send(0, msg); else for (const f of friends) if (f.id !== but && f.here) send(f.id, msg); } });
  const duel = createDuelRun();
  let tickedAt = 0;
  const publish = () => { setFriends(friends, id); changed(friends); };

  /* ---------- what this player does ---------- */

  function flags() {
    const s = useGameStore.getState();
    return (s.isAlive !== false ? P.alive : 0) | (deeds.grounded ? P.grounded : 0) | (deeds.dodging ? P.dodging : 0)
      | (s.voidhandHeld ? P.held : 0) | (self.away ? P.away : 0) | (deeds.heavy ? P.heavy : 0) | (travelPose.mode === 'glide' ? P.gliding : 0) | P.playing;
  }
  function selfPacket() {
    const s = useGameStore.getState();
    const m = me();
    const t = s.lastHitDir?.t ?? null;
    if (t !== hurtT) { hurtT = t; if (t !== null) hurts += 1; }
    const r = s.gameCamera?.rotation;
    return {
      id, x: m.x, y: m.y, z: m.z, yaw: r?.y ?? 0, pitch: r?.x ?? 0, flags: flags(), health: s.maxHealth > 0 ? s.playerHealth / s.maxHealth : 1,
      swings: deeds.swings, step: deeds.step, casts: deeds.casts, spell: Math.max(0, SPELLS.indexOf(s.activeSpell)), hurts,
    };
  }
  /** What changes seldom goes over the sure channel, when it does. */
  function look() {
    const s = useGameStore.getState();
    const l = { t: 'look', w: s.equipment?.weapon ?? null, l: s.level, b: s.beastFormActive ? s.activeBeastForm : null };
    const text = JSON.stringify(l);
    if (text === lastLook) return;
    lastLook = text;
    if (host) for (const f of friends) send(f.id, { ...l, i: 0 }); else send(0, l);
  }
  function wear(f, { w, l, b }) {
    f.weapon = getItemSlot(w) === 'weapon' ? w : null;
    f.beast = typeof b === 'string' && Object.hasOwn(BEAST_FORMS, b) ? b : null;
    const level = Number.isInteger(l) && l > 0 && l < 1000 ? l : 1;
    if (level === f.level) return false;
    f.level = level;
    return true;
  }

  /** The dragon while it fights, for net/codec.js. */
  function dragon() {
    if (!host || !bossCombat.active || !(bossCombat.health > 0)) return null;
    const t = worldNow();
    return { ...bossCombat.position, yaw: bossCombat.yaw, stagger: Math.max(0, bossCombat.staggerUntil - t), down: Math.max(0, bossCombat.knockdownUntil - t) };
  }

  function broadcast(now) {
    const boss = dragon();
    const mine = selfPacket();
    const at = me();
    const state = (peer, players) => {
      const link = links.get(peer.id)?.link;
      // A page drawing a few frames a second hears about one message between two of them: told twenty times a second it
      // fell further behind with each, until its friend stood where they had been ten seconds ago. Told less, it keeps up.
      if (!link || now - (link.toldAt ?? -Infinity) < Math.min(link.rtt / 4, SLOWEST_MS) - 4) return;
      link.toldAt = now;
      const buf = encodeState({ seq, time: now, world: worldNow(), origin: peer.all ? at : peer, players, mobs: mobs.snapshot(peer, mobRoom(players.length)), boss });
      link.sendFast(buf);
    };
    seq = (seq + 1) & 0xffff;
    if (!host) { state({ id: 0, x: at.x, y: at.y, z: at.z, all: true }, [mine]); return; }
    for (const f of friends) {
      if (!f.seen) continue;
      state(f, [mine, ...friends.filter((o) => o !== f && o.seen).map((o) => ({
        id: o.id, x: o.x, y: o.y, z: o.z, yaw: o.yaw, pitch: o.pitch, health: o.health, swings: o.swings ?? 0, step: o.swingStep, casts: o.casts ?? 0,
        spell: Math.max(0, SPELLS.indexOf(o.spell)), hurts: o.hurts ?? 0,
        flags: (o.alive ? P.alive : 0) | (o.grounded ? P.grounded : 0) | (o.dodging ? P.dodging : 0) | (o.held ? P.held : 0) | (o.away ? P.away : 0) | (o.heavy ? P.heavy : 0) | (o.gliding ? P.gliding : 0),
      }))]);
    }
  }

  /* ---------- what the others do ---------- */

  function hearPlayer(f, p, time, now) {
    if (!f.seen) {
      f.seen = true;
      Object.assign(f, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch });
      publish();
    }
    // The friend's clock as heard here: the quickest packet of late says how the two stand, and it drifts back slowly.
    f.ahead = Math.min(f.ahead + 0.05, now - time);
    f.track.push({ at: time, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch });
    if (f.track.length > 24) f.track.shift();
    f.alive = !!(p.flags & P.alive);
    f.grounded = !!(p.flags & P.grounded);
    f.dodging = !!(p.flags & P.dodging);
    f.gliding = !!(p.flags & P.gliding);
    f.held = !!(p.flags & P.held);
    f.away = !!(p.flags & P.away);
    f.health = p.health;
    f.spell = SPELLS[p.spell] ?? null;
    if (f.swings !== null && p.swings !== f.swings) { f.swingAt = now; f.swingStep = p.step; f.heavy = !!(p.flags & P.heavy); }
    if (f.casts !== null && p.casts !== f.casts) f.castAt = now;
    if (f.hurts !== null && p.hurts !== f.hurts) f.hurtAt = now;
    f.swings = p.swings;
    f.casts = p.casts;
    f.hurts = p.hurts;
  }

  /** Put each friend where they were BEHIND_MS ago, between the two packets either side. */
  function glide(now) {
    for (const f of friends) {
      const tr = f.track;
      if (!tr.length) continue;
      const t = now - f.ahead - BEHIND_MS;
      while (tr.length > 2 && tr[1].at <= t) tr.shift();
      const a = tr[0];
      const b = tr[1] ?? a;
      const span = b.at - a.at;
      if (span <= 0 || t <= a.at) { place(f, a); continue; }
      if (Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > JUMP_M) { place(f, t < b.at ? a : b); continue; }
      const k = Math.min(t - a.at, span + AHEAD_MS) / span;
      f.x = a.x + (b.x - a.x) * k;
      f.y = a.y + (b.y - a.y) * k;
      f.z = a.z + (b.z - a.z) * k;
      const turn = Math.min(k, 1);
      f.yaw = wrap(a.yaw + wrap(b.yaw - a.yaw) * turn);
      f.pitch = a.pitch + (b.pitch - a.pitch) * turn;
    }
  }
  const place = (f, p) => { f.x = p.x; f.y = p.y; f.z = p.z; f.yaw = p.yaw; f.pitch = p.pitch; };

  function hearFast(from, buf) {
    const l = links.get(from);
    const s = decodeState(buf);
    if (!l || !s || !newer(s.seq, l.seq)) return;
    l.seq = s.seq;
    const now = performance.now();
    if (host) {
      const f = friend(from);
      if (!f || !s.players[0]) return;
      hearPlayer(f, s.players[0], s.time, now);
      mobs.onState(from, s.mobs);
      return;
    }
    for (const p of s.players) { const f = friend(p.id); if (f) hearPlayer(f, p, s.time, now); }
    mobs.leaderClock(s.world);
    if (s.boss) dragonFeed.pose = { ...s.boss, heardAt: now };
    mobs.onState(0, s.mobs);
  }

  const place3 = (p) => Array.isArray(p) && p.length === 3 && p.every((v) => Number.isFinite(v) && Math.abs(v) < 1e6);
  function emoted(fid, k) {
    const f = friend(fid);
    const now = performance.now();
    if (!f || !isWord(k) || now - f.emoteAt < EMOTE_GAP_MS * 0.7) return false;
    f.emoteAt = now;
    f.emote = { kind: k, at: now };
    said('emote', f);
    return true;
  }

  const mayPoint = (fid) => {
    const f = friend(fid);
    const now = performance.now();
    if (!f || now - f.pointAt < EMOTE_GAP_MS * 0.7) return false;
    f.pointAt = now;
    return true;
  };

  const forHost = {
    // A friend's world is up and they are in it.
    here(from) {
      const f = friend(from);
      if (!f || f.here) return;
      f.here = true;
      party.again();
      lastLook = '';
      for (const o of friends) if (o !== f && o.look) send(from, { ...o.look, i: o.id });
      said('join', f);
    },
    look(from, { w, l, b }) {
      const f = friend(from);
      if (!f) return;
      f.look = { t: 'look', w, l, b };
      if (wear(f, f.look)) publish();
      for (const o of friends) if (o !== f) send(o.id, { ...f.look, i: from });
    },
    emote(from, { k }) { if (emoted(from, k)) for (const o of friends) if (o.id !== from) send(o.id, { t: 'emote', i: from, k }); },
    ping(from, { p }) { if (place3(p) && mayPoint(from)) { said('ping', { ...friend(from), at: p }); for (const o of friends) if (o.id !== from) send(o.id, { t: 'ping', i: from, p }); } },
    bye(from) { links.get(from)?.link.close(); },
  };
  const forGuest = {
    join(from, { f }) { if (f && Number.isInteger(f.id) && f.id !== id && f.id > 0 && f.id < 256 && !friend(f.id)) { friends.push(newFriend(f)); publish(); } },
    left(from, { i }) { drop(i); },
    look(from, msg) { const f = friend(msg.i); if (f && wear(f, msg)) publish(); },
    emote(from, { i, k }) { emoted(i, k); },
    ping(from, { i, p }) { if (place3(p) && friend(i)) said('ping', { ...friend(i), at: p }); },
    // Known here only by name: the dragon's code may not have loaded, and it checks the name when it takes the move up.
    dragon(from, { m, a, w }) { if (isWord(m) && place3(a) && w >= 0 && w < 5000 && dragonFeed.moves.length < 8) dragonFeed.moves.push({ m, a, w, at: performance.now() }); },
    bye(from, { r }) { ended(r === 'removed' ? 'removed' : 'closed'); },
  };

  function hear(from, msg) {
    if (over) return;
    const mine = host ? forHost : forGuest;
    if (Object.hasOwn(mine, msg.t)) mine[msg.t](from, msg);
    else if (!world.on(from, msg) && !party.on(from, msg)) mobs.on(from, msg);
  }

  function drop(fid) {
    const i = friends.findIndex((f) => f.id === fid);
    if (i < 0) return;
    const [f] = friends.splice(i, 1);
    mobs.left(fid);
    party.left(fid);
    publish();
    if (f.here || !host) said('left', f);
  }

  function attach(fid, link) {
    links.set(fid, { link, seq: null });
    let at = 0, n = 0;
    link.onMessage = (msg) => {
      const t = performance.now();
      if (t - at > 1000) { at = t; n = 0; }
      n += 1;
      if (host && n > MAX_MESSAGES_PER_S) { if (n > MAX_MESSAGES_PER_S * 4) link.close(); return; }
      try { hear(fid, msg); } catch (err) { console.warn('coop: a message from a friend failed', msg.t, err); }
    };
    link.onFast = (buf) => { try { hearFast(fid, buf); } catch (err) { console.warn('coop: a packet from a friend failed', err); } };
  }

  if (host) { setNetRole('host'); publish(); }

  return {
    friends,
    world,
    mobs,
    /**
     * A friend's browser joins the host's: they are given an id, and everyone is told. `welcome(id)` sends them the world,
     * after which every change to it follows.
     */
    let(link, { name, colour }, welcome) {
      const fid = (lastId += 1);
      const taken = new Set([card.colour, ...friends.map((f) => f.colour)]);
      if (!isColour(colour) || taken.has(colour)) colour = COLOURS.findIndex((c, i) => !taken.has(i));
      const f = newFriend({ id: fid, name, colour });
      attach(fid, link);
      link.onClose = () => {
        links.delete(fid);
        drop(fid);
        for (const o of friends) send(o.id, { t: 'left', i: fid });
      };
      welcome({ id: fid, colour, players: [{ id: 0, ...card }, ...friends.map((o) => ({ id: o.id, name: o.name, colour: o.colour }))], state: world.now() });
      for (const o of friends) send(o.id, { t: 'join', f: { id: fid, name: f.name, colour } });
      friends.push(f);
      publish();
      return f;
    },
    /** A guest's side of that: its id, the players already here, and the way to the host. */
    enter(link, { id: mine, players, state }) {
      id = mine;
      world.as(() => id);
      for (const p of Array.isArray(players) ? players.slice(0, MAX_PLAYERS) : []) if (Number.isInteger(p?.id) && p.id !== id && p.id >= 0 && p.id < 256) friends.push(newFriend(p));
      setFriends(friends, id); // the state below may name this player
      setNetRole('guest', (n, a) => { send(0, { t: 'act', n, a }); return true; });
      world.on(0, { t: 'world', v: state });
      publish();
      attach(0, link); // last: what changed since that state was taken is waiting in the link
    },
    /** The guest's world stands and they have started: the others may see them. */
    here() { send(0, { t: 'here' }); lastLook = ''; look(); this.shown = true; },
    /** @internal whether this browser sends where it is: a guest only once it is in the world */
    shown: host,
    link: (fid) => links.get(fid)?.link ?? null,

    /** Once a frame, and once a second from a timer while the page is hidden and draws none. */
    tick(now = performance.now()) {
      if (over) return;
      glide(now);
      if (!this.shown) return;
      duel.tick(now);
      party.tick(now, (now - tickedAt) / 1000);
      tickedAt = now;
      mobs.flush();
      if (now - settledAt >= SETTLE_MS) { settledAt = now; mobs.settle(); look(); }
      if (now - rolledAt >= ROLL_MS) { rolledAt = now; mobs.roll(); }
      if (now - sentAt >= SEND_MS - 4) { sentAt = now; broadcast(now); }
    },
    /** The page went out of sight or came back. A hidden page runs no mobs, so they go to whoever is near. */
    away(v) {
      if (self.away === v) return;
      self.away = v;
      if (v && this.shown) { mobs.settle(); broadcast(performance.now()); }
    },
    emote(k) {
      if (host) for (const f of friends) send(f.id, { t: 'emote', i: 0, k }); else send(0, { t: 'emote', k });
    },
    ping(p) {
      if (host) for (const f of friends) send(f.id, { t: 'ping', i: 0, p }); else send(0, { t: 'ping', p });
    },
    duel,
    /** End it for this browser. `why` is what the others are told. */
    stop(why = 'closed') {
      if (over) return;
      for (const { link } of links.values()) { link.onClose = null; link.send({ t: 'bye', r: why }); }
      over = true;
      const open = [...links.values()];
      setTimeout(() => { for (const { link } of open) link.close(); }, 200); // the word gets out first
      mobs.stop();
      party.stop();
      duel.stop();
      world.stop();
      net.dragonMove = null;
      dragonFeed.reset();
      friends.length = 0;
      setFriends([], 0);
      if (host) setNetRole('solo');
      changed(friends);
    },
  };
}
