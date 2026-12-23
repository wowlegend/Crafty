// partySync.js — what a friend brings with them, on this screen: their squad at their side and the spells they throw.
//
// Both belong to the browser that made them. A friend's squad member is drawn and nothing else: it is no mob and no ally
// of this player's, so nothing here aims at it, counts it or orders it. A friend's bolt flies and bursts here, and the
// blow it lands comes from their own browser (net/mobSync.js).
import * as THREE from 'three';
import { ecs, alliesQuery } from '../ecs/world';
import { MOB_TYPES, mobEntity } from '../game/mobTypes.js';
import { HYBRIDS, hybridAlly } from '../game/hybrids.js';
import { useGameStore } from '../store/useGameStore';
import { net } from './role.js';

const EVERY_MS = 100;
const MAX_PACK = 6;
const JUMP_M = 12;
const SPELLS = ['fireball', 'iceball', 'lightning', 'arcane'];
const CASTS_PER_S = 12;

const finite = (v) => Array.isArray(v) && v.length === 3 && v.every((n) => Number.isFinite(n) && Math.abs(n) < 1e6);
const round = (v) => Math.round(v * 100) / 100;

function bodyOf(type, id, at) {
  let e = null;
  if (Object.hasOwn(HYBRIDS, type)) e = hybridAlly(HYBRIDS[type], id, at, 0);
  else if (Object.hasOwn(MOB_TYPES, type)) e = mobEntity(type, id, at);
  if (!e) return null;
  delete e.isMob;
  delete e.isAlly;
  e.isCompanion = true;
  return e;
}

/**
 * @param {object} deps
 * @param {(msg: object, but?: number) => void} deps.tell every other player, but the one named
 * @param {boolean} deps.host whether to pass a friend's on to the others
 */
export function createPartySync({ host, tell }) {
  const packs = new Map(); // player id -> [{ type, to, yaw, entity }]
  const casts = new Map();
  let sentAt = -Infinity, sent = '[]';

  const drop = (p) => { if (p.entity && ecs.has(p.entity)) ecs.remove(p.entity); };
  function wear(fid, list) {
    const pack = packs.get(fid) ?? [];
    packs.set(fid, pack);
    while (pack.length > list.length) drop(pack.pop());
    list.forEach(([type, at, yaw, hit], i) => {
      let p = pack[i];
      if (p && p.type !== type) { drop(p); p = null; }
      if (!p) pack[i] = p = { type, entity: null, at: null, yaw: 0, hit: false };
      p.at = at;
      p.yaw = yaw;
      if (hit) p.hit = true;
    });
  }

  const handlers = {
    pack(from, { i, a }) {
      if (!Array.isArray(a)) return;
      const list = a.slice(0, MAX_PACK).filter((e) => Array.isArray(e) && typeof e[0] === 'string' && e[0].length < 40 && finite(e[1]) && Number.isFinite(e[2]));
      wear(host ? from : i, list);
      if (host) tell({ t: 'pack', i: from, a: list }, from);
    },
    cast(from, { i, s, p, d }) {
      if (!SPELLS.includes(s) || !finite(p) || !finite(d)) return;
      const who = host ? from : i;
      const now = performance.now();
      let c = casts.get(who);
      if (!c || now - c.at > 1000) casts.set(who, (c = { at: now, n: 0 }));
      if (++c.n > CASTS_PER_S) return;
      useGameStore.getState().friendSpell?.(s, p, d);
      if (host) tell({ t: 'cast', i: from, s, p, d }, from);
    },
  };

  net.cast = (s, p, d) => tell({ t: 'cast', i: 0, s, p: [p.x, p.y, p.z].map(round), d: [d.x, d.y, d.z].map((v) => Math.round(v * 1000) / 1000) });

  return {
    /** Once a frame: tell where this player's squad is, and walk the friends' toward where theirs are. */
    tick(now, dt) {
      if (now - sentAt >= EVERY_MS) {
        const a = alliesQuery.entities.slice(0, MAX_PACK).filter((e) => e.health > 0)
          .map((e) => [e.type, [e.position.x, e.position.y, e.position.z].map(round), round(e.rotation || 0), e.lastAllyAttack !== e.toldAttack && e.lastAllyAttack > 0 ? 1 : 0]);
        const text = JSON.stringify(a);
        if (text !== sent) {
          sentAt = now;
          sent = text;
          for (const e of alliesQuery.entities) e.toldAttack = e.lastAllyAttack;
          tell({ t: 'pack', i: 0, a });
        }
      }
      const k = 1 - Math.exp(-10 * Math.min(dt, 0.1));
      for (const [fid, pack] of packs) {
        pack.forEach((p, i) => {
          // Of a kind whose chunk is still on its way, it is drawn once it is known.
          if (!p.entity) {
            const e = bodyOf(p.type, `friend_${fid}_${i}`, new THREE.Vector3(...p.at));
            if (e) p.entity = ecs.add(e);
            return;
          }
          const e = p.entity;
          const [x, y, z] = p.at;
          const far = Math.hypot(x - e.position.x, y - e.position.y, z - e.position.z);
          if (far > JUMP_M) { e.position.set(x, y, z); e.snapSync = true; } else e.position.set(e.position.x + (x - e.position.x) * k, e.position.y + (y - e.position.y) * k, e.position.z + (z - e.position.z) * k);
          e.rotation = p.yaw;
          e.isMoving = far > 0.08;
          if (p.hit) { p.hit = false; e.swung = true; }
        });
      }
    },
    /** For a friend who has just come: they know of none yet. */
    again() { sent = ''; },
    on(from, msg) {
      if (!Object.hasOwn(handlers, msg.t)) return false;
      handlers[msg.t](from, msg);
      return true;
    },
    left(id) { for (const p of packs.get(id) ?? []) drop(p); packs.delete(id); casts.delete(id); },
    stop() { for (const id of [...packs.keys()]) this.left(id); net.cast = null; },
  };
}
