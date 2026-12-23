// recorded.ts: a monster whose moves are recorded (motion/body.ts) does what the stamps on its entity say: it swings while its
// windup runs, so that the blow crosses as the strike lands; gives the way a blow went; reels; falls. Between, it stands, walks
// and runs by its ground speed.
import type { Object3D } from 'three';
import { BodyMotion } from '../motion/body.ts';
import { stepAt, type Motion } from '../motion/pack.ts';
import { isStaggered } from '../game/perfectDodge.ts';
import { kindOf } from '../game/mobMoves.ts';
import type { Mob } from '../ecs/entity.ts';

<<<<<<< HEAD
/** What a body reads of the creature it is: any of it, and never its id. */
export type Fighter = Partial<Omit<Mob, 'id'>>;

/** The blows a body may have, in the order it throws them. */
const BLOWS = ['swipeR', 'swipeL', 'swipeR', 'slam'] as const;
||||||| 0195d8faa
/** The blows a body may have, in the order it throws them. */
const BLOWS = ['swipeR', 'swipeL', 'swipeR', 'slam'] as const;
=======
/** The blows a body has for a move of the monsters' mind (game/mobMoves.ts) with no recording of its own name, one after the other. */
const BLOWS = ['swipeR', 'swipeL', 'bite', 'gore'] as const;
/** What a body does while it means to charge. */
const OWN: Readonly<Record<string, string>> = { charge: 'roar' };
/** Where a clip that strikes nothing is at its height, ms: a roar comes to it as the charge begins. */
const HEIGHT_MS = 1300;
>>>>>>> next/sky
/** How far a blow may carry the body from the place the world holds for it, m: a leap of three metres would land behind its prey. */
const LUNGE_M = 0.9;

/** What a pet's heart may tell its body beside the stamps every monster has: how long it is glad, or howls. */
export type Told = Mob & { happyUntil?: number; howlUntil?: number };

export interface Recorded {
  body: BodyMotion; root: Object3D; blows: string[]; thrown: number;
<<<<<<< HEAD
  windup: number; struck: number; hit: number; reeling: boolean; dead: boolean; ahead: number;
||||||| 0195d8faa
  windup: number; hit: number; reeling: boolean; dead: boolean; ahead: number;
=======
  windup: number; hit: number; struck: number; howl: number; reeling: boolean; dead: boolean; ahead: number; carried: boolean;
>>>>>>> next/sky
}

export function makeRecorded(root: Object3D, motion: Motion): Recorded {
  const body = new BodyMotion(root, motion), blows = BLOWS.filter((b) => body.has(b));
<<<<<<< HEAD
  return { body, root, blows, thrown: Math.floor(Math.random() * blows.length), windup: 0, struck: 0, hit: 0, reeling: false, dead: false, ahead: 0 };
||||||| 0195d8faa
  return { body, root, blows, thrown: Math.floor(Math.random() * blows.length), windup: 0, hit: 0, reeling: false, dead: false, ahead: 0 };
=======
  return { body, root, blows, thrown: Math.floor(Math.random() * blows.length), windup: 0, hit: 0, struck: 0, howl: 0, reeling: false, dead: false, ahead: 0, carried: false };
>>>>>>> next/sky
}

/** From which of its own sides a blow going (x, z) in the world came to a body facing `turn`, and the way it goes in its space. */
export function sideOf(x: number, z: number, turn: number): { side: 'F' | 'B' | 'L' | 'R'; x: number; z: number } {
  const s = Math.sin(turn), c = Math.cos(turn), ahead = x * s + z * c, left = x * c - z * s;
  const side = Math.abs(ahead) >= Math.abs(left) ? (ahead < 0 ? 'F' : 'B') : left < 0 ? 'L' : 'R';
  return { side, x: left, z: ahead };
}

/** One frame: `dt` world seconds, at `mps` over the ground. now and wnow are the wall's clock and the world's, ms. Says whether it is dead. */
<<<<<<< HEAD
export function stepRecorded(me: Recorded, entity: Fighter | null, dt: number, mps: number, now: number, wnow: number): boolean {
||||||| 0195d8faa
export function stepRecorded(me: Recorded, entity: Mob | null, dt: number, mps: number, now: number, wnow: number): boolean {
=======
export function stepRecorded(me: Recorded, entity: Told | null, dt: number, mps: number, now: number, wnow: number): boolean {
>>>>>>> next/sky
  const { body } = me;
  if (entity?.dyingUntil) {
    if (!me.dead) { me.dead = true; body.play('die', { blend: 90 }); }
  } else if (entity) {
    me.dead = false;
    if (entity.lastHit && entity.lastHit !== me.hit) {
      const fresh = me.hit !== 0 || now - entity.lastHit < 200;
      me.hit = entity.lastHit;
      const d = entity.hitDirection;
      if (fresh && d) {
        const from = sideOf(d.x, d.z, entity.rotation || 0);
        body.jolt(from.x, from.z, 2);
        body.flinch(`flinch${from.side}`);
      }
    }
    const reeling = isStaggered(entity, wnow);
    if (reeling && !me.reeling) {
      const d = entity.hitDirection;
      body.play(`stagger${d ? sideOf(d.x, d.z, entity.rotation || 0).side : 'F'}`, { blend: 80 });
    }
    me.reeling = reeling;
    swing(me, entity, wnow);
    if (!reeling) feel(me, entity, wnow);
  }
  if (body.clip && body.done && !me.dead) body.play(null, { blend: 240 });
  body.step(dt, mps);
  me.ahead = me.dead ? stepAt(body.clip!, body.ms) : lunge(me) || me.ahead * Math.exp(-dt * 5);
  if (Math.abs(me.ahead) < 1e-3) me.ahead = 0;
  me.root.position.z = me.ahead;
  return me.dead;
}

/** The world holds its place while it swings: the body goes ahead on its own feet, and comes back as it recovers. In a rush or a
 *  leap the world carries it, and its feet must not carry it twice. */
function lunge({ body: { clip, ms }, carried }: Recorded): number {
  if (!clip?.live || carried || ms > clip.live[1] + 60) return 0;
  return stepAt(clip, ms) * Math.min(1, LUNGE_M / Math.max(0.01, stepAt(clip, clip.live[1])));
}

/** A pet's own feelings (pets/): its joy at a pat for as long as that lasts, and the howl that calls the lightning, once a call. */
function feel(me: Recorded, { howlUntil = 0, happyUntil = 0 }: Told, wnow: number): void {
  const { body } = me;
  if (howlUntil > wnow && howlUntil !== me.howl) { me.howl = howlUntil; body.play('howl', { blend: 160 }); }
  else if (happyUntil > wnow && (!body.clip || (body.clip.name === 'joy' && body.done))) body.play('joy', { blend: 140 });
}

/** Throw the next blow as a windup starts, so that its edge goes live as the windup runs out. */
<<<<<<< HEAD
function swing(me: Recorded, entity: Fighter, wnow: number): void {
||||||| 0195d8faa
function swing(me: Recorded, entity: Mob, wnow: number): void {
=======
function swing(me: Recorded, entity: Told, wnow: number): void {
>>>>>>> next/sky
  const { body } = me, until = entity.windupUntil ?? 0;
  if (until > wnow && until !== me.windup && !me.reeling) {
    const act = OWN[entity.act ?? ''] ?? entity.act ?? '', name = body.has(act) ? act : entity.act === 'hop' ? '' : me.blows[me.thrown++ % me.blows.length];
    me.windup = until;
    me.carried = kindOf(entity.type ?? '').moves[entity.act ?? '']?.how === 'dash';
    if (name) {
      const live = body.motion.clips.get(name)!.live?.[0] ?? HEIGHT_MS, left = until - wnow;
      // The time to read it is the game's: a longer wind-up of the body's own quickens, and past half as fast again starts part way in.
      const rate = Math.min(1.5, live / left);
      body.play(name, { at: Math.max(0, live - left * rate), rate, blend: 130 });
    }
  }
<<<<<<< HEAD
  // One of a squad, this player's or a friend's, strikes with no windup (world/SquadAISystem.tsx): its edge is all but live already.
  const struck = entity.isAlly || entity.isCompanion ? entity.lastAttackTime ?? 0 : 0;
  if (struck !== me.struck) {
    me.struck = struck;
    if (wnow - struck < 200 && me.blows.length && !me.reeling) {
      const name = me.blows[me.thrown++ % me.blows.length];
      body.play(name, { at: Math.max(0, body.motion.clips.get(name)!.live![0] - 60), blend: 90 });
    }
  }
||||||| 0195d8faa
=======
  // One that strikes with no wind-up told, as a pet does: the last of its own, and the blow.
  const struck = entity.lastAttackTime ?? 0;
  if (struck !== me.struck) {
    me.struck = struck;
    if (wnow - struck < 120 && !body.clip && me.blows.length) body.play(me.blows[0], { at: Math.max(0, body.motion.clips.get(me.blows[0])!.live![0] - 90), blend: 90 });
  }
  if (body.clip?.name === OWN.charge && entity.rushing) body.play(null, { blend: 140 }); // and off it goes, on its own feet
>>>>>>> next/sky
  const live = body.clip?.live;
  if (!live) return;
  if (body.ms >= live[0]) body.rate = 1;
  // Called off before it came (its prey is far away, or it was stopped): it lets its arm down. One that finds nobody there swings
  // all the same, and misses.
  else if (until !== me.windup && wnow < me.windup - 40) body.play(null, { blend: 260 });
}
