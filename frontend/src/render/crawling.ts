// crawling.ts: what a spider or a skitterling does with its body (motion/crawl.ts), read from the stamps on its entity: it rears and slams its fangs
// down as its windup runs out, gathers itself and springs, takes the ground on its front legs, is knocked askew, reels with its
// legs spread, and dies on its back with them closed. Between, it scuttles on feet that hold the ground, and cannot keep still, but for one asleep,
// which lies on its belly with its legs let out round it.
import type { Object3D } from 'three';
import { Crawler, type CrawlPlan } from '../motion/crawl.ts';
import { isStaggered } from '../game/perfectDodge.ts';
import { kindOf } from '../game/mobMoves.ts';
import { sideOf, type Fighter } from './recorded.ts';
import { roll } from '../utils/maths.ts';

interface Kind extends CrawlPlan {
  /** Its size beside the spider's: how far it throws itself about, m. */
  k: number;
  /** Front legs thrown up in a threat: for each pair that goes, where. */
  threat: readonly (readonly [x: number, y: number, z: number])[];
  /** In the air: reaching ahead, for each pair, as it leaves and as it comes down. */
  leave: readonly (readonly [number, number, number])[];
  come: readonly (readonly [number, number, number])[];
}
const SPIDER: Kind = {
  k: 1, stride: [0.5, 0.245], lift: 0.17, slack: 0.1, bob: 0.014,
  legs: [[0.756, 0.012, 1.088, 0], [1.17, 0.012, 0.488, 0.56], [1.151, 0.012, -0.236, 0.12], [1.085, 0.012, -0.834, 0.68]],
  threat: [[1.06, 2.0, 0.68], [1.52, 1.02, 0.62]],
  leave: [[0.5, 1.25, 1.05], [0.95, 0.95, 0.75], [1.05, 0.35, -0.55], [0.6, -0.1, -1.5]],
  come: [[0.45, 0.45, 1.5], [0.95, 0.35, 1.05], [1.1, 0.45, -0.1], [0.9, 0.5, -1.0]],
};
const SKITTER: Kind = {
  k: 0.45, stride: [0.36, 0.113], lift: 0.09, slack: 0.05, bob: 0.01,
  legs: [[0.382, 0.009, 0.393, 0], [0.55, 0.009, 0.014, 0.5], [0.444, 0.009, -0.414, 0]],
  threat: [[0.34, 0.36, 0.5]],
  leave: [[0.24, 0.42, 0.5], [0.5, 0.2, -0.05], [0.3, 0.02, -0.62]],
  come: [[0.24, 0.12, 0.6], [0.5, 0.12, 0.2], [0.42, 0.16, -0.4]],
};

const ease = (u: number) => u * u * (3 - 2 * u);
/** The value at `t` of keys [t0, v0, t1, v1, ...], each eased into the next; held before the first and after the last. */
function key(t: number, K: readonly number[]): number {
  if (t <= K[0]) return K[1];
  for (let i = 2; i < K.length; i += 2) if (t < K[i]) return K[i - 1] + (K[i + 1] - K[i - 1]) * ease((t - K[i - 2]) / (K[i] - K[i - 2]));
  return K[K.length - 1];
}
// The bite, ms from the moment it lands: up before, down in it, and up again.
const REAR = [-1, 0, -0.88, -0.12, -0.35, 1.03, 0, 1] as const;     // of the windup, but for its last SLAM_MS
const SLAM_MS = 85;
const DROP = [-SLAM_MS, 1, -8, 0] as const;
const LUNGE = [-SLAM_MS, 0, 0, 1, 170, 0.92, 440, 0] as const;
const BITE = [-60, 0, 12, 1, 230, 0.8, 440, 0] as const;
const BITE_MS = 440;
// The spring: it sinks back on its hind legs, front ones up, and straightens as it goes.
const GATHER = [-1, 0, -0.5, 1, -0.14, 1.06, 0, 0.1] as const;
const PUSH = [-0.16, 0, 0, 1] as const;
const FEEL = [-0.85, 0, -0.45, 1] as const;
const LAND = [0, 0.3, 70, 1, 190, 0.5, 400, 0] as const;
const LAND_MS = 400;
const WINCE = [0, 0, 45, 1, 130, 0.8, 260, 0] as const;
const WINCE_MS = 260;
// The end, ms: it rears from the blow, topples, and closes; it kicks once as it does.
const KNOCKED = [0, 0, 110, 1, 260, 0.6, 430, 0] as const;
const TOPPLE = [60, 0, 400, 2.9, 480, 2.68, 590, 2.86] as const;
const CLOSE = [130, 0, 420, 0.5, 600, 0.38, 860, 1.05, 960, 1] as const;

export interface Crawling {
  body: Crawler; kind: Kind; mouth: Mouth;
  windup: number; windMs: number; act: string; blow: number; struck: number; hit: number; landed: number; dieAt: number;
  reel: number; lies: number; struckAt: number; fromX: number; fromZ: number; alert: number; born: number; rushed: boolean; dead: boolean; busy: boolean; fallX: number; fallZ: number;
}
type Mouth = (open: number, bite: number, stir: number) => void;

/** Has this model legs to crawl on? */
export const canCrawl = (root: Object3D): boolean => !!root.getObjectByName('femur1_L');

export function makeCrawling(root: Object3D): Crawling {
  const kind = root.getObjectByName('femur4_L') ? SPIDER : SKITTER, get = (n: string) => root.getObjectByName(n);
  const pair = (stem: string, turn: (o: Object3D, s: 1 | -1) => void) => { for (const s of [1, -1] as const) { const o = get(`${stem}_${s > 0 ? 'L' : 'R'}`); if (o) turn(o, s); } };
  const mouth: Mouth = kind === SPIDER
    ? (open, bite, stir) => {
      pair('fang', (o, s) => { o.rotation.set(-0.55 * open + 0.3 * bite, 0, s * (0.5 * open - 0.22 * bite)); });
      pair('palp', (o, s) => { o.rotation.set(-0.35 * open - stir * (s > 0 ? 0.3 : 0.18), s * stir * 0.15, 0); });
    }
    : (open, bite, stir) => {
      pair('nip', (o, s) => { o.rotation.set(-0.8 * open - 0.1 * stir, s * (0.6 * open - 0.25 * bite), 0); });
      pair('claw', (o, s) => { o.rotation.set(0, s * (0.5 * open - 0.4 * bite - 0.22 * Math.max(0, stir)), 0); });
    };
  return {
    body: new Crawler(root, kind), kind, mouth, windup: 0, windMs: 400, act: '', blow: -1e9, struck: 0, hit: 0, landed: -1e9, dieAt: 0,
    reel: 0, lies: 0, struckAt: -1e9, fromX: 0, fromZ: 0, alert: 0, born: Math.random() * 1e4, rushed: false, dead: false, busy: false, fallX: 0, fallZ: -1,
  };
}

/** One frame, as render/recorded.ts has it: dt world seconds, now and wnow the wall's clock and the world's, ms. Says whether it is dead. */
export function stepCrawling(me: Crawling, entity: Fighter | null, dt: number, now: number, wnow: number, floorAt: ((x: number, z: number, y: number) => number | null) | null): boolean {
  const { body, kind } = me, { ask } = body, { k } = kind, t = (wnow + me.born) / 1000, turn = entity?.rotation || 0;
  let open = 0, bite = 0, stir = 0;
  me.busy = false;

  if (entity?.dyingUntil) {
    if (!me.dead) {
      me.dead = true; me.dieAt = now;
      const d = entity.hitDirection, from = d ? sideOf(d.x, d.z, turn) : null;
      me.fallX = from?.x ?? 0.4; me.fallZ = from?.z ?? -0.9;
    }
    const ms = now - me.dieAt, up = key(ms, KNOCKED), shut = key(ms, CLOSE), n = Math.hypot(me.fallX, me.fallZ) || 1;
    ask.fall = key(ms, TOPPLE); ask.fallX = me.fallX / n; ask.fallZ = me.fallZ / n;
    ask.y = 0.14 * k * up; ask.pitch = -0.4 * up; ask.tail = 0.25 * shut; ask.head = 0.4 * shut;
    for (const l of body.legs) l.shut = shut * (l.pair === 1 && l.side > 0 ? 0.72 : 1) + 0.18 * Math.sin(ms * 0.055 + l.pair * 2) * key(ms, [250, 0, 420, 1, 800, 0]);
    open = up;
  } else if (entity) {
    me.dead = false;
    if (entity.lastHit && entity.lastHit !== me.hit) {
      const fresh = me.hit !== 0 || now - entity.lastHit < 200, d = entity.hitDirection;
      me.hit = entity.lastHit;
      if (fresh && d) { const to = sideOf(d.x, d.z, turn); body.shove(to.x * 10 * k, -4 * k, to.z * 10 * k, to.z * 12, -to.x * 13, to.z * 11); me.struckAt = wnow; me.fromX = to.x; me.fromZ = to.z; }
    }
    const reeling = isStaggered(entity, wnow);
    me.reel += ((reeling ? 1 : 0) - me.reel) * (1 - Math.exp(-dt * (reeling ? 18 : 6)));
    // Down slowly, and up all at once.
    const rests = entity.does === 'sleep' && !reeling;
    me.lies = Math.min(1, Math.max(0, me.lies + (rests ? dt / 1.6 : -dt / 0.28)));
    me.alert += ((entity.isAggro ? 1 : 0) - me.alert) * (1 - Math.exp(-dt * 4));

    const until = entity.windupUntil ?? 0;
    if (until > wnow && until !== me.windup) { me.windup = me.blow = until; me.windMs = Math.max(180, until - wnow); me.act = entity.act ?? ''; }
    // Called off before it came: it lets itself down.
    if (me.blow > wnow + 40 && until !== me.windup) me.blow = -1e9;
    const struck = entity.lastAttackTime ?? 0;
    if (struck !== me.struck) { me.struck = struck; if (wnow - struck < 120 && Math.abs(me.blow - struck) > 400) { me.blow = struck; me.act = 'bite'; } } // one that strikes with no wind-up told, as an ally does
    const flies = kindOf(entity.type ?? '').moves[me.act]?.how === 'dash';
    if (me.rushed && !entity.rushing) { me.landed = wnow; body.shove(0, -1.2 * k, 0); }
    me.rushed = !!entity.rushing;
    const toss = entity.toss, over = toss ? (wnow - toss.at) / toss.ms : 1;
    body.air = over > 0.02 && over < 1;

    const ms = wnow - me.blow, lies = ease(me.lies), calm = (1 - me.reel) * (1 - lies);
    if (body.air) {
      // Thrown by its own legs it reaches for what it is after; thrown by a blow it only sprawls.
      const own = !!entity.rushing || flies && wnow - me.blow < 900, u = own ? ease(over) : 0.3 + 0.2 * Math.sin(t * 19), out = Math.min(1, over * 7);
      for (const l of body.legs) {
        const a = kind.leave[l.pair], b = kind.come[l.pair], shake = own ? 0 : 0.12 * k * Math.sin(t * 24 + l.pair * 2 + l.side);
        body.raise(l.pair, l.side, out, a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u + shake, a[2] + (b[2] - a[2]) * u);
      }
      ask.pitch = own ? -0.34 + 0.6 * u : -0.3; ask.tail = own ? 0.3 - 0.5 * u : 0.3; ask.y = 0.06 * k;
      open = own ? 1 : 0.4; me.busy = true;
    } else if (flies && ms < 0) {
      const u = ms / me.windMs, down = key(u, GATHER), go = key(u, PUSH), feel = key(u, FEEL);
      ask.y = (-0.2 * down + 0.12 * go) * k; ask.z = (-0.2 * down + 0.3 * go) * k; ask.pitch = -0.2 * down - 0.1 * go; ask.tail = 0.18 * down; ask.head = 0.12 * down;
      const [x, y, z] = kind.leave[0];
      for (const s of [1, -1] as const) body.raise(0, s, feel, x, y * (0.72 + 0.2 * go) + 0.03 * k * Math.sin(t * 44 + s), z);
      open = 0.7 * feel; stir = Math.sin(t * 40) * down; me.busy = true;
    } else if (!flies && ms < BITE_MS && ms > -me.windMs - 5) {
      const lead = me.windMs - SLAM_MS, e = ms < -SLAM_MS ? key((ms + SLAM_MS) / lead, REAR) : key(ms, DROP), up = Math.max(0, e), go = key(ms, LUNGE);
      bite = key(ms, BITE); open = up * (1 - bite);
      ask.y = (0.1 * up + 0.3 * Math.min(0, e) - 0.05 * go) * k; ask.z = (-0.17 * up + 0.42 * go) * k; ask.pitch = -0.54 * up + 0.16 * go;
      ask.tail = 0.16 * up - 0.2 * go; ask.head = 0.28 * up - 0.16 * go;
      kind.threat.forEach(([x, y, z], pair) => {
        for (const s of [1, -1] as const) {
          if (up > 0) body.raise(pair, s, up, x * (s > 0 ? 1 : 0.92), (y + 0.05 * k * Math.sin(t * 60 + s) * up) * (s > 0 ? 0.96 : 1.04), z);
          // They come down ahead of where they stood, and are drawn back a step at a time.
          if (ms > -SLAM_MS && ms < 0) body.plant(pair, s, kind.legs[pair][0] + 0.06 * k, kind.legs[pair][2] + 0.3 * k);
        }
      });
      me.busy = true;
    } else {
      const down = wnow - me.landed;
      if (down < LAND_MS) {
        const q = key(down, LAND);
        ask.y = -0.24 * k * q; ask.z = 0.1 * k * q; ask.pitch = 0.16 * q; ask.tail = -0.3 * q; bite = q; me.busy = down < 260;
      }
      fidget(me, t, calm);
      stir = Math.sin(t * 13) * (0.5 + 0.5 * Math.sin(t * 2.1));
      open = 0.16 + 0.12 * me.alert + 0.12 * Math.sin(t * 9) * (0.5 + 0.5 * Math.sin(t * 1.7));
      if (lies > 0) { laidOut(me, t, lies); stir *= 1 - lies; open += (0.9 - open) * lies; }
    }
    const since = wnow - me.struckAt;
    if (since < WINCE_MS) {
      // The legs on the side the blow came from are snatched off the ground.
      const w = key(since, WINCE);
      for (const l of body.legs) if (!l.up && -(l.side * me.fromX * 1.2 + Math.sign(l.home.z) * me.fromZ) > 0.5) body.raise(l.pair, l.side, w, Math.abs(l.home.x) * 0.9, (l.pair ? 0.35 : 0.75) * k, l.home.z * 0.85);
      open = Math.max(open, w); me.busy = true;
    }
    if (me.reel > 0.01) {
      // Its legs go out from under it, and it gropes for the ground with one of them.
      const r = me.reel, w = Math.sin(t * 7.3), q = Math.sin(t * 11.1);
      ask.y += -0.27 * k * r; ask.x += 0.09 * w * k * r; ask.roll += 0.24 * w * r; ask.pitch += (0.1 + 0.13 * q) * r; ask.yaw += 0.16 * Math.sin(t * 4.1) * r; ask.headRoll += 0.3 * w * r; ask.headYaw += 0.25 * q * r;
      for (const l of body.legs) if (!l.up) body.raise(l.pair, l.side, r * 0.8, Math.abs(l.home.x) * 1.14, l.home.y + Math.max(0, Math.sin(t * 9 + l.pair * 2.4 + l.side) - 0.5) * 0.9 * k, l.home.z * 1.14);
      open = 0.5 * r + open * (1 - r); me.busy = true;
    }
  }
  me.mouth(open, bite, stir);
  body.step(dt, floorAt);
  return me.dead;
}

/** Asleep: its belly on the ground, going slowly up and down, and its legs let out flat round it. Now and then one of them twitches. */
function laidOut({ body, kind }: Crawling, t: number, by: number): void {
  const { ask } = body, { k } = kind, breath = Math.sin(t * 1.5);
  ask.y += (-0.3 + 0.012 * breath) * k * by; ask.pitch -= 0.10 * by; ask.tail += (0.10 + 0.03 * breath) * by; ask.head -= 0.30 * by;
  for (const l of body.legs) {
    const twitch = Math.max(0, Math.sin(t * 0.9 + l.pair * 2.1 + l.side) - 0.985) * 3 * Math.abs(Math.sin(t * 31));
    body.raise(l.pair, l.side, by, Math.abs(l.home.x) * 1.22, l.home.y + twitch * k, l.home.z * 1.22);
  }
}

/** What it does while it stands: it breathes, looks about in jerks, and feels the ground ahead. Facing a foe it holds its front legs up. */
function fidget({ body, kind, alert }: Crawling, t: number, calm: number): void {
  const { ask } = body, { k } = kind, still = Math.max(0, 1 - body.mps * 1.6) * calm;
  // It looks one way, holds, and looks another: a new way every second or so, there in a twentieth of one.
  const beat = t * (k < 1 ? 1.5 : 0.8), n = Math.floor(beat), look = way(n - 1) + (way(n) - way(n - 1)) * ease(Math.min(1, (beat - n) * (k < 1 ? 11 : 16)));
  ask.y += (0.012 * Math.sin(t * 4.2) + 0.05 * alert * still) * k; ask.x += 0.014 * Math.sin(t * 2.1) * k * still;
  ask.pitch += -0.05 - 0.09 * alert * still + 0.012 * Math.sin(t * 4.2 + 1); ask.yaw += 0.05 * look * still;
  ask.tail += -0.06 + 0.04 * Math.sin(t * 4.2 - 1) + 0.09 * alert * still; ask.tailYaw += 0.05 * Math.sin(t * 2.1);
  ask.head += 0.1; ask.headYaw += 0.2 * look * still * (1 - alert); ask.headRoll += (k < 1 ? 0.22 : 0.09) * look * still;
  const [x, , z] = kind.legs[0];
  for (const s of [1, -1] as const) {
    const tap = Math.max(0, Math.sin(t * 1.3 + (s > 0 ? 0 : 2.6)) - 0.55) / 0.45, up = still * Math.max(tap * (1 - alert), alert * (0.55 + 0.45 * Math.sin(t * 5 + s * 1.4)));
    if (up > 0.02) body.raise(0, s, Math.min(1, up * 1.5), x, (0.16 + 0.2 * alert + 0.1 * Math.abs(Math.sin(t * 15)) * (1 - alert)) * up * k * 1.4, z + 0.12 * k);
  }
}
/** A number from -1 to 1 for each whole one. */
const way = (n: number): number => roll(n) * 2 - 1;
