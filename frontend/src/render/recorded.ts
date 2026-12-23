// recorded.ts: a monster whose moves are recorded (motion/body.ts) does what the stamps on its entity say: it swings while its
// windup runs, so that the blow crosses as the strike lands; gives the way a blow went; reels; falls. Between, it stands, walks
// and runs by its ground speed.
import type { Object3D } from 'three';
import { BodyMotion } from '../motion/body.ts';
import { stepAt, type Motion } from '../motion/pack.ts';
import { isStaggered } from '../game/perfectDodge.ts';
import type { Mob } from '../ecs/entity.ts';

/** What a body reads of the creature it is: any of it, and never its id. */
export type Fighter = Partial<Omit<Mob, 'id'>>;

/** The blows a body may have, in the order it throws them. */
const BLOWS = ['swipeR', 'swipeL', 'swipeR', 'slam'] as const;
/** How far a blow may carry the body from the place the world holds for it, m: a leap of three metres would land behind its prey. */
const LUNGE_M = 0.9;

export interface Recorded {
  body: BodyMotion; root: Object3D; blows: string[]; thrown: number;
  windup: number; struck: number; hit: number; reeling: boolean; dead: boolean; ahead: number;
}

export function makeRecorded(root: Object3D, motion: Motion): Recorded {
  const body = new BodyMotion(root, motion), blows = BLOWS.filter((b) => body.has(b));
  return { body, root, blows, thrown: Math.floor(Math.random() * blows.length), windup: 0, struck: 0, hit: 0, reeling: false, dead: false, ahead: 0 };
}

/** From which of its own sides a blow going (x, z) in the world came to a body facing `turn`, and the way it goes in its space. */
export function sideOf(x: number, z: number, turn: number): { side: 'F' | 'B' | 'L' | 'R'; x: number; z: number } {
  const s = Math.sin(turn), c = Math.cos(turn), ahead = x * s + z * c, left = x * c - z * s;
  const side = Math.abs(ahead) >= Math.abs(left) ? (ahead < 0 ? 'F' : 'B') : left < 0 ? 'L' : 'R';
  return { side, x: left, z: ahead };
}

/** One frame: `dt` world seconds, at `mps` over the ground. now and wnow are the wall's clock and the world's, ms. Says whether it is dead. */
export function stepRecorded(me: Recorded, entity: Fighter | null, dt: number, mps: number, now: number, wnow: number): boolean {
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
  }
  if (body.clip && body.done && !me.dead) body.play(null, { blend: 240 });
  body.step(dt, mps);
  me.ahead = me.dead ? stepAt(body.clip!, body.ms) : lunge(body) || me.ahead * Math.exp(-dt * 5);
  if (Math.abs(me.ahead) < 1e-3) me.ahead = 0;
  me.root.position.z = me.ahead;
  return me.dead;
}

/** The world holds its place while it swings: the body goes ahead on its own feet, and comes back as it recovers. */
function lunge({ clip, ms }: BodyMotion): number {
  if (!clip?.live || ms > clip.live[1] + 60) return 0;
  return stepAt(clip, ms) * Math.min(1, LUNGE_M / Math.max(0.01, stepAt(clip, clip.live[1])));
}

/** Throw the next blow as a windup starts, so that its edge goes live as the windup runs out. */
function swing(me: Recorded, entity: Fighter, wnow: number): void {
  const { body } = me, until = entity.windupUntil ?? 0;
  if (until > wnow && until !== me.windup && me.blows.length && !me.reeling) {
    me.windup = until;
    const name = me.blows[me.thrown++ % me.blows.length], live = body.motion.clips.get(name)!.live![0], left = until - wnow;
    // The time to read it is the game's: a longer wind-up of the body's own quickens, and past half as fast again starts part way in.
    const rate = Math.min(1.5, Math.max(0.6, live / left));
    body.play(name, { at: Math.max(0, live - left * rate), rate, blend: 130 });
  }
  // One of a squad, this player's or a friend's, strikes with no windup (world/SquadAISystem.tsx): its edge is all but live already.
  const struck = entity.isAlly || entity.isCompanion ? entity.lastAttackTime ?? 0 : 0;
  if (struck !== me.struck) {
    me.struck = struck;
    if (wnow - struck < 200 && me.blows.length && !me.reeling) {
      const name = me.blows[me.thrown++ % me.blows.length];
      body.play(name, { at: Math.max(0, body.motion.clips.get(name)!.live![0] - 60), blend: 90 });
    }
  }
  const live = body.clip?.live;
  if (!live) return;
  if (body.ms >= live[0]) body.rate = 1;
  // Called off before it came (its prey is far away, or it was stopped): it lets its arm down. One that finds nobody there swings
  // all the same, and misses.
  else if (until !== me.windup && wnow < me.windup - 40) body.play(null, { blend: 260 });
}
