// recorded.ts: a monster whose moves are recorded (motion/body.ts) does what the stamps on its entity say: it swings while its
// windup runs, so that the blow crosses as the strike lands; gives the way a blow went; reels; falls. Between, it stands, walks
// and runs by its ground speed.
import type { Object3D } from 'three';
import { BodyMotion } from '../motion/body.ts';
import { LivingBody, type Told as Stands } from '../motion/life.ts';
import { stepAt, type Motion } from '../motion/pack.ts';
import { isStaggered } from '../game/perfectDodge.ts';
import { kindOf } from '../game/mobMoves.ts';
import type { Mob } from '../ecs/entity.ts';

/** What a body reads of the creature it is: any of it, and never its id. */
export type Fighter = Partial<Omit<Mob, 'id'>>;

/** The blows a body has for a move of the monsters' mind (game/mobMoves.ts) with no recording of its own name, one after the other. */
const BLOWS = ['swipeR', 'swipeL', 'bite', 'gore'] as const;
/** What a body does while it means to charge. */
const OWN: Readonly<Record<string, string>> = { charge: 'roar' };
/** Where a clip that strikes nothing is at its height, ms: a roar comes to it as the charge begins. */
const HEIGHT_MS = 1300;
/** How far a blow may carry the body from the place the world holds for it, m: a leap of three metres would land behind its prey. */
const LUNGE_M = 0.9;

/** What a pet's heart may tell its body beside the stamps every monster has: how long it is glad, or howls. */
export type Told = Fighter & { happyUntil?: number; howlUntil?: number };

export interface Recorded {
  body: BodyMotion; root: Object3D; blows: string[]; thrown: number;
  windup: number; hit: number; struck: number; howl: number; stamped: number; reeling: boolean; asleep: boolean; dead: boolean; ahead: number; carried: boolean;
  /** A person's: its feet stay where they are put down, and step round when it is to face another way. */
  life: LivingBody | null;
  /** Where that one stands and is to face, in the world, and the way its root is drawn facing already. */
  stands: Stands; drawn: number;
}

/** `person`: whoever draws it tells it every frame where it `stands`, so that its feet can keep their places, if its moves have the steps for it. */
export function makeRecorded(root: Object3D, motion: Motion, person = false): Recorded {
  const life = person && motion.clips.has('turnL') ? new LivingBody(root, motion) : null, body = life ?? new BodyMotion(root, motion), blows = BLOWS.filter((b) => body.has(b));
  return { body, root, blows, thrown: Math.floor(Math.random() * blows.length), windup: 0, hit: 0, struck: 0, howl: 0, stamped: 0, reeling: false, asleep: false, dead: false, ahead: 0, carried: false, life, stands: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, ground: true }, drawn: 0 };
}

/** From which of its own sides a blow going (x, z) in the world came to a body facing `turn`, and the way it goes in its space. */
export function sideOf(x: number, z: number, turn: number): { side: 'F' | 'B' | 'L' | 'R'; x: number; z: number } {
  const s = Math.sin(turn), c = Math.cos(turn), ahead = x * s + z * c, left = x * c - z * s;
  const side = Math.abs(ahead) >= Math.abs(left) ? (ahead < 0 ? 'F' : 'B') : left < 0 ? 'L' : 'R';
  return { side, x: left, z: ahead };
}

/** One frame: `dt` world seconds, at `mps` over the ground ahead and `left` of it aside. now and wnow are the wall's clock and the world's, ms. Says whether it is dead. */
export function stepRecorded(me: Recorded, entity: Told | null, dt: number, mps: number, now: number, wnow: number, left = 0): boolean {
  const { body } = me;
  if (entity?.dyingUntil) {
    if (!me.dead) { me.dead = true; body.play('die', { blend: 90, stays: true }); }
  } else if (entity?.missionSleeps) {
    // A cave's giant (missions/caves/caves.ts) is a heap of rock on its knees until it wakes.
    if (!me.asleep) { me.asleep = true; body.stand('kneel'); if (body.clip) body.play(null, { blend: 500 }); }
    me.hit = entity.lastHit ?? 0;
  } else if (entity) {
    me.dead = false;
    if (me.asleep) { me.asleep = false; me.reeling = true; body.stand('idle'); body.play('wake', { blend: 220 }); }
    if (entity.lastHit && entity.lastHit !== me.hit) {
      const fresh = me.hit !== 0 || now - entity.lastHit < 200;
      me.hit = entity.lastHit;
      const d = entity.hitDirection;
      if (fresh && d) {
        const from = sideOf(d.x, d.z, entity.rotation || 0);
        body.jolt(from.x, from.z, 2);
        if (!LYING.has(body.clip?.name ?? '')) body.flinch(`flinch${from.side}`);
      }
    }
    const reeling = isStaggered(entity, wnow);
    if (reeling && !me.reeling) {
      const d = entity.hitDirection, own = LYING.has(body.clip?.name ?? '') ? 'rise' : ordeal(me, entity, wnow);
      body.play(own ?? `stagger${d ? sideOf(d.x, d.z, entity.rotation || 0).side : 'F'}`, { blend: own === 'wake' ? 0 : 80 });
    }
    me.reeling = reeling;
    swing(me, entity, wnow);
    if (!reeling) { stamp(me, entity, wnow); feel(me, entity, wnow); live(me, entity.isAggro ? null : entity.does, !!entity.isAggro, !entity.natural || !!entity.isAlly); }
  }
  if (body.clip && body.done && !me.dead) body.play(null, { blend: 240 });
  if (me.life) {
    me.life.go(dt, me.stands);
    me.root.rotation.y = me.life.yaw - me.drawn;
  } else body.step(dt, mps, left);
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

/** What a mission's guardian is held still by, where it has a move for it: its waking, before the first blow either way, and the
 *  breaking of what it wears. */
function ordeal({ body, windup }: Recorded, { crackedAt = 0, lastHit }: Told, wnow: number): string | null {
  if (crackedAt && wnow - crackedAt < 400) return body.has('crack') ? 'crack' : null;
  return !lastHit && !windup && body.has('wake') ? 'wake' : null;
}

/** The stamp a guardian warns of (missions/bell/warden.ts): its feet land as the wave leaves them. */
function stamp(me: Recorded, { warnAt = 0 }: Told, wnow: number): void {
  if (!warnAt || warnAt === me.stamped || !me.body.has('stamp')) return;
  me.stamped = warnAt;
  if (wnow - warnAt < 400) me.body.play('stamp', { at: wnow - warnAt, blend: 160 });
}

/** A pet's own feelings (pets/): its joy at a pat for as long as that lasts, and the howl that calls the lightning, once a call. */
function feel(me: Recorded, { howlUntil = 0, happyUntil = 0 }: Told, wnow: number): void {
  const { body } = me;
  if (howlUntil > wnow && howlUntil !== me.howl) { me.howl = howlUntil; body.play('howl', { blend: 160 }); }
  else if (happyUntil > wnow && (!body.clip || (body.clip.name === 'joy' && body.done))) body.play('joy', { blend: 140 });
}

const LYING: ReadonlySet<string> = new Set(['lieDown', 'sleep']);
/** What a beast does with nobody after it (game/wildLife.ts), where it has the moves: down, asleep and up again, or its head in the grass. In a fight one
 *  that `springs` is on its feet at once; a monster has to get there. */
function live({ body }: Recorded, does: Told['does'], fights: boolean, springs: boolean): void {
  const now = body.clip?.name ?? '';
  if (LYING.has(now)) {
    if (fights && springs) body.play(null, { blend: 180 });
    else if (does !== 'sleep') body.play('rise', { blend: now === 'sleep' ? 260 : 420 });
    else if (now === 'lieDown' && body.done) body.play('sleep', { blend: 300 });
  } else if (now === 'graze') {
    if (does !== 'graze') body.play(null, { blend: fights ? 160 : 340 });
  } else if (!now && does && body.has(does)) body.play(does === 'sleep' ? 'lieDown' : does, { blend: 420, stays: true });
}

/** Throw the next blow as a windup starts, so that its edge goes live as the windup runs out. */
function swing(me: Recorded, entity: Told, wnow: number): void {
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
  // One that strikes with no wind-up told, as a pet does: the last of its own, and the blow.
  const struck = entity.lastAttackTime ?? 0;
  if (struck !== me.struck) {
    me.struck = struck;
    if (wnow - struck < 120 && !body.clip && me.blows.length) body.play(me.blows[0], { at: Math.max(0, body.motion.clips.get(me.blows[0])!.live![0] - 90), blend: 90 });
  }
  if (body.clip?.name === OWN.charge && entity.rushing) body.play(null, { blend: 140 }); // and off it goes, on its own feet
  const live = body.clip?.live;
  if (!live) return;
  if (body.ms >= live[0]) body.rate = 1;
  // Called off before it came (its prey is far away, or it was stopped): it lets its arm down. One that finds nobody there swings
  // all the same, and misses.
  else if (until !== me.windup && wnow < me.windup - 40) body.play(null, { blend: 260 });
}
