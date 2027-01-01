// partySync.js — what a friend brings with them, on this screen: their squad at their side, what their powers do, and what they ride and
// throw (net/ways.ts).
//
// Both belong to the browser that made them. A friend's squad member is drawn and nothing else: it is no mob and no ally
// of this player's, so nothing here aims at it, counts it or orders it. A friend's spell flies and bursts here, and the
// blow it lands comes from their own browser (net/mobSync.js).
import * as THREE from 'three';
import { ecs, alliesQuery } from '../ecs/world.ts';
import type { Ally } from '../ecs/entity.ts';
import { MOB_TYPES, mobEntity } from '../game/mobTypes.ts';
import { HYBRIDS, hybridAlly } from '../game/hybrids.js';
import { GameMethods } from '../GameMethods.ts';
import type { Triple } from '../types/place.ts';
import { allowance } from './allowance.ts';
import { dispatch, isInt, isPlace } from './messages.ts';
import type { Handlers, Message, PackMember, PlayerId } from './messages.ts';
import { isWay, isWayName, waysTold, type Way, type WayName } from './ways.ts';

const EVERY_MS = 100;
const MAX_PACK = 6;
const JUMP_M = 12;
/** How often what the powers put on stage is told, and the notes a friend may send in a second (powers/mirror.ts sends 150). */
const FX_MS = 60, NOTES_PER_S = 300;

/** What carries a friend: its type and where it stands (pets/creatureRide.ts). */
export interface Under { type: string; x: number; y: number; z: number }
export type Pass = (from: PlayerId, o: Triple, notes: number[][]) => number[][];
/** One of a friend's squad as it is drawn here. */
interface Companion { type: string; at: Triple; yaw: number; hit: boolean; size: number; starlit: boolean; entity: Ally | null }

const round = (v: number) => Math.round(v * 100) / 100;

const isNote = (n: unknown): n is number[] => Array.isArray(n) && n.length > 1 && n.length < 20 && n.every(Number.isFinite);
const isMember = (e: unknown): e is PackMember => Array.isArray(e) && typeof e[0] === 'string' && e[0].length < 40 && isPlace(e[1]) && Number.isFinite(e[2]);

function bodyOf(type: string, id: string, at: THREE.Vector3, starlit: boolean): Ally | null {
  let e: Ally | null = null;
  if (Object.hasOwn(HYBRIDS, type)) e = hybridAlly(HYBRIDS[type as keyof typeof HYBRIDS], id, at, 0);
  else if (Object.hasOwn(MOB_TYPES, type)) e = mobEntity(type, id, at);
  if (!e) return null;
  delete e.isMob;
  delete e.isAlly;
  e.isCompanion = true;
  if (starlit) e.starlit = true;
  return e;
}

/**
 * `tell` reaches every other player but the one named; the `host` passes a friend's on to the others. `mends`: what this player says
 * may come late and all at once (net/allowance.ts). `pass`: which of a player's notes a world with rules of its own lets the others see.
 * `goes`: friend `id` does so now, or no longer. `under`: where what carries that friend stands, while something of theirs does.
 */
export function createPartySync({ host, mends, tell, goes, pass, under }: { host: boolean; mends: (id: PlayerId) => boolean; tell: (msg: Message, but?: PlayerId) => void; goes: (id: PlayerId, k: WayName, a: Way | null) => void; pass?: Pass; under?: (id: PlayerId) => Under | null }) {
  const packs = new Map<PlayerId, Companion[]>();
  const heard = new Map<PlayerId, ReturnType<typeof allowance>>();
  let sentAt = -Infinity, fxAt = -Infinity, sent = '[]';
  const said = new Map<WayName, string>();

  const drop = (p: Companion | undefined) => { if (p?.entity && ecs.has(p.entity)) ecs.remove(p.entity); };
  function wear(fid: PlayerId, list: PackMember[]) {
    const pack = packs.get(fid) ?? [];
    packs.set(fid, pack);
    while (pack.length > list.length) drop(pack.pop());
    list.forEach(([type, at, yaw, hit, size, lit], i) => {
      const was: Companion | undefined = pack[i], starlit = lit === 1, same = was?.type === type && was.starlit === starlit;
      if (was && !same) drop(was);
      const p = was && same ? was : (pack[i] = { type, starlit, entity: null, at, yaw, hit: false, size: 1 });
      p.at = at;
      p.yaw = yaw;
      if (hit) p.hit = true;
      p.size = Number.isFinite(size) ? Math.min(3, Math.max(0.5, size!)) : 1;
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
    way(from, { i, k, a }) {
      const who = host ? from : i, of = isWay(a) ? a : null;
      if (!isInt(who) || !isWayName(k)) return;
      goes(who, k, of);
      if (host) tell({ t: 'way', i: from, k, a: of }, from);
    },
    fx(from, { i, o, a }) {
      const who = host ? from : i;
      if (!isInt(who) || !isPlace(o) || !Array.isArray(a) || !a.length) return;
      let past = heard.get(who);
      if (!past) heard.set(who, (past = allowance(NOTES_PER_S, () => mends(who))));
      const read = a.slice(0, Math.max(0, a.length - Math.max(0, past(a.length)))).filter(isNote), notes = pass ? pass(who, o, read) : read;
      if (!notes.length) return;
      GameMethods.powers?.shows(who, { o, a: notes });
      if (host) tell({ t: 'fx', i: from, o, a: notes }, from);
    },
  };

  return {
    /** Once a frame: tell where this player's squad is, and walk the friends' toward where theirs are. */
    tick(now: number, dt: number) {
      if (now - sentAt >= EVERY_MS) {
        const a = alliesQuery.entities.slice(0, MAX_PACK).filter((e) => e.health > 0).map(({ type, position: { x, y, z }, rotation, lastAllyAttack = 0, toldAttack, missionSize, starlit }): PackMember =>
          [type, [round(x), round(y), round(z)], round(rotation || 0), lastAllyAttack > 0 && lastAllyAttack !== toldAttack ? 1 : 0, round(missionSize || 1), ...(starlit ? [1] as const : [] as const)]);
        const text = JSON.stringify(a);
        sentAt = now;
        if (text !== sent) {
          sent = text;
          for (const e of alliesQuery.entities) e.toldAttack = e.lastAllyAttack;
          tell({ t: 'pack', i: 0, a });
        }
        for (const [k, read] of waysTold()) {
          const w = read(), now_ = w ? w.join() : '';
          if (now_ === (said.get(k) ?? '')) continue;
          said.set(k, now_);
          tell({ t: 'way', i: 0, k, a: w });
        }
      }
      if (now - fxAt >= FX_MS) { fxAt = now; const told = GameMethods.powers?.tells(); if (told) tell({ t: 'fx', i: 0, ...told }); }
      const k = 1 - Math.exp(-10 * Math.min(dt, 0.1));
      for (const [fid, pack] of packs) {
        const by = under?.(fid) ?? null, off = (p: Companion) => Math.hypot(p.at[0] - by!.x, p.at[1] - by!.y, p.at[2] - by!.z);
        // Of two of one kind it is the one that was told of nearest to them.
        const borne = by && pack.reduce<Companion | null>((a, p) => (p.type === by.type && (!a || off(p) < off(a)) ? p : a), null);
        pack.forEach((p, i) => {
          // Of a kind whose chunk is still on its way, it is drawn once it is known.
          if (!p.entity) {
            const e = bodyOf(p.type, `friend_${fid}_${i}`, new THREE.Vector3(...p.at), p.starlit);
            if (e) { ecs.add(e); p.entity = e; }
            return;
          }
          const e = p.entity, up = p === borne ? by : null;
          let [x, y, z] = p.at;
          // Under its rider it goes with them, and not by its own word, which comes seldomer and is as much older as their line is bad.
          if (up) ({ x, y, z } = up);
          const far = Math.hypot(x - e.position.x, y - e.position.y, z - e.position.z);
          if (up || far > JUMP_M) { e.position.set(x, y, z); e.snapSync = true; } else e.position.set(e.position.x + (x - e.position.x) * k, e.position.y + (y - e.position.y) * k, e.position.z + (z - e.position.z) * k);
          e.rotation = p.yaw;
          e.isMoving = far > (up ? dt * 0.6 : 0.08);
          if (p.size !== (e.missionSize ?? 1)) e.missionSize = p.size;
          if (p.hit) { p.hit = false; e.swung = true; }
        });
      }
    },
    /** For a friend who has just come: they know of none yet. */
    again() { sent = ''; for (const [k, was] of said) if (was) said.set(k, '?'); GameMethods.powers?.tellAgain(); },
    on: (from: PlayerId, msg: { t: string }) => dispatch(handlers, from, msg),
    left(id: PlayerId) { for (const p of packs.get(id) ?? []) drop(p); packs.delete(id); heard.delete(id); GameMethods.powers?.forget(id); },
    stop() { for (const id of [...packs.keys()]) this.left(id); GameMethods.powers?.forget(); },
  };
}
