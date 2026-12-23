// partySync.js — what a friend brings with them, on this screen: their squad at their side and the spells they throw.
//
// Both belong to the browser that made them. A friend's squad member is drawn and nothing else: it is no mob and no ally
// of this player's, so nothing here aims at it, counts it or orders it. A friend's bolt flies and bursts here, and the
// blow it lands comes from their own browser (net/mobSync.js).
import * as THREE from 'three';
import { ecs, alliesQuery } from '../ecs/world.ts';
import type { Ally } from '../ecs/entity.ts';
import { MOB_TYPES, mobEntity } from '../game/mobTypes.ts';
import type { SpellId } from '../game/spells.ts';
import { HYBRIDS, hybridAlly } from '../game/hybrids.js';
import { useGameStore } from '../store/useGameStore.jsx';
import type { Triple } from '../types/place.ts';
import { dispatch, isInt, isPlace } from './messages.ts';
import type { Handlers, Message, PackMember, PlayerId } from './messages.ts';
import { net } from './role.ts';

const EVERY_MS = 100;
const MAX_PACK = 6;
const JUMP_M = 12;
const SPELLS: readonly SpellId[] = ['fireball', 'iceball', 'lightning', 'arcane'];
const CASTS_PER_S = 12;

/** One of a friend's squad as it is drawn here. */
interface Companion { type: string; at: Triple; yaw: number; hit: boolean; entity: Ally | null }

const round = (v: number) => Math.round(v * 100) / 100;

const isMember = (e: unknown): e is PackMember => Array.isArray(e) && typeof e[0] === 'string' && e[0].length < 40 && isPlace(e[1]) && Number.isFinite(e[2]);

function bodyOf(type: string, id: string, at: THREE.Vector3): Ally | null {
  let e: Ally | null = null;
  if (Object.hasOwn(HYBRIDS, type)) e = hybridAlly(HYBRIDS[type as keyof typeof HYBRIDS], id, at, 0);
  else if (Object.hasOwn(MOB_TYPES, type)) e = mobEntity(type, id, at);
  if (!e) return null;
  delete e.isMob;
  delete e.isAlly;
  e.isCompanion = true;
  return e;
}

/**
 * `tell` reaches every other player but the one named; the `host` passes a friend's on to the others.
 */
export function createPartySync({ host, tell }: { host: boolean; tell: (msg: Message, but?: PlayerId) => void }) {
  const packs = new Map<PlayerId, Companion[]>();
  const casts = new Map<PlayerId, { at: number; n: number }>();
  let sentAt = -Infinity, sent = '[]';

  const drop = (p: Companion | undefined) => { if (p?.entity && ecs.has(p.entity)) ecs.remove(p.entity); };
  function wear(fid: PlayerId, list: PackMember[]) {
    const pack = packs.get(fid) ?? [];
    packs.set(fid, pack);
    while (pack.length > list.length) drop(pack.pop());
    list.forEach(([type, at, yaw, hit], i) => {
      const was: Companion | undefined = pack[i];
      if (was && was.type !== type) drop(was);
      const p = was?.type === type ? was : (pack[i] = { type, entity: null, at, yaw, hit: false });
      p.at = at;
      p.yaw = yaw;
      if (hit) p.hit = true;
    });
  }

  const handlers: Handlers = {
    pack(from, { i, a }) {
      if (!Array.isArray(a)) return;
      const list = a.slice(0, MAX_PACK).filter(isMember);
      const who = host ? from : i;
      if (!isInt(who)) return;
      wear(who, list);
      if (host) tell({ t: 'pack', i: from, a: list }, from);
    },
    cast(from, { i, s, p, d }) {
      const who = host ? from : i;
      const spell = SPELLS.find((k) => k === s);
      if (!isInt(who) || !spell || !isPlace(p) || !isPlace(d)) return;
      const now = performance.now();
      let c = casts.get(who);
      if (!c || now - c.at > 1000) casts.set(who, (c = { at: now, n: 0 }));
      if (++c.n > CASTS_PER_S) return;
      useGameStore.getState().friendSpell?.(spell, p, d);
      if (host) tell({ t: 'cast', i: from, s: spell, p, d }, from);
    },
  };

  const fine = (v: number) => Math.round(v * 1000) / 1000;
  net.cast = (s, p, d) => tell({ t: 'cast', i: 0, s, p: [round(p.x), round(p.y), round(p.z)], d: [fine(d.x), fine(d.y), fine(d.z)] });

  return {
    /** Once a frame: tell where this player's squad is, and walk the friends' toward where theirs are. */
    tick(now: number, dt: number) {
      if (now - sentAt >= EVERY_MS) {
        const a = alliesQuery.entities.slice(0, MAX_PACK).filter((e) => e.health > 0).map(({ type, position: { x, y, z }, rotation, lastAllyAttack = 0, toldAttack }): PackMember =>
          [type, [round(x), round(y), round(z)], round(rotation || 0), lastAllyAttack > 0 && lastAllyAttack !== toldAttack ? 1 : 0]);
        const text = JSON.stringify(a);
        sentAt = now;
        if (text !== sent) {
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
            if (e) { ecs.add(e); p.entity = e; }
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
    on: (from: PlayerId, msg: { t: string }) => dispatch(handlers, from, msg),
    left(id: PlayerId) { for (const p of packs.get(id) ?? []) drop(p); packs.delete(id); casts.delete(id); },
    stop() { for (const id of [...packs.keys()]) this.left(id); net.cast = null; },
  };
}
