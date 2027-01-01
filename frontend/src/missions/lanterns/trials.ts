// trials.ts: what an island asks before its lantern burns. Each is made for one island as the player lands there (run.ts), and runs on the
// world's leader four times a second until its `tick` says that it is over. None of them can be lost: a fall ends the road, nothing else does.
import type { VoiceName } from '../../audio/voiceNames.ts';
import type { Mob } from '../../ecs/entity.ts';
import { GameMethods } from '../../GameMethods.ts';
import type { Line } from '../../i18n/i18n.ts';
import type { GameState } from '../../store/gameState.ts';
import type { Point } from '../../types/place.ts';
import { show } from '../../arms/armsWorld.ts';
import { playerBlow } from '../../combat/damage.js';
import { crowdOf, DUELS, LIGHT, lightAt, RAIDERS, SONG, songOf, songsOf, THIEF, type Isle, type Trial } from './rules.ts';
import { singerAt } from './shape.ts';
import { bells } from './bells.ts';
import { volley } from './volley.ts';

export interface Local { x: number; h: number; z: number }
/** What a trial is told of its island and may do there. */
export interface IsleWorld {
  readonly isle: Isle; readonly at: number; /** How many whole roads lie behind the run. */ readonly legs: number; /** More or fewer of them come, by the day's laws. */ readonly many: number;
  now(): number;
  getState(): GameState;
  players(): (Local & { self: boolean; id: number })[];
  /** What a share of all the health there is is taken of: the frailest one's there. */
  health(): number;
  /** A place of the island's own, over its ground, in the world; and back. */
  spot(p: { x: number; z: number }, h?: number): Point;
  local(p: Point): Local;
  up(): Mob[];
  sound(name: VoiceName, p: Point, rate?: number, reach?: number): void;
  remove(e: Mob): void;
  send(type: string, more?: Partial<Mob>, k?: number): number | null;
  great(type: string): number | null;
  lord(): number | null;
  /** Lightning is to come down there: the ring that says so, and then the stroke. */
  bolt(p: Point, then?: () => void): void;
  /** Lightning, at once, to look at. */
  sky(p: Point): void;
}
/** What the screen says of it: its line, how far it is from 0 to 1 when that can be drawn, and the number in its words. */
export interface TrialView { readonly line: Line; readonly n?: number; readonly share?: number }
/** A ring of light on the ground: where, how wide, how full from 0 to 1. */
export interface Ring extends Point { readonly r: number; readonly full: number; readonly on: boolean; /** It is about to leap away: 0 to 1. */ readonly trembles?: number }
/** A stone that sings: which, how brightly it is lit, 0 to 1. */
export interface Singer extends Point { readonly i: number; readonly lit: number }
/** A storm bell: which, whether it has rung, and when it did last. */
export interface StormBell extends Point { readonly i: number; readonly rung: boolean; readonly at: number }
/** The stone king's face and his star: how often it has cracked, how far he has drawn breath and how lately he was hurt, 0 to 1, and whom he looks at. */
export interface StoneKing extends Point { /** The ground under him. */ readonly floor: number; readonly broken: number; readonly breath: number; readonly hurt: number; readonly looks: Point & { readonly floor: number }; readonly star: (Point & { readonly heat: number; readonly goes: boolean; readonly grows?: number }) | null }
export interface Going {
  tick(): boolean;
  view(): TrialView;
  frame?(dt: number): void;
  stop?(): void;
  rings?(): readonly Ring[];
  singers?(): readonly Singer[];
  bells?(): readonly StormBell[];
  king?(): StoneKing;
  /** For the other pages (told.ts): where the light walks, on the island; and the stone that sang last, with how many have. */
  walks?(): { x: number; z: number; r: number; full: number; on: boolean; trembles: number };
  rung?(): readonly [i: number, count: number];
  /** And what else they need to show it: a few numbers of its own. */
  more?(): readonly number[];
  /** A friend struck that stone, or the star of that number. */
  ring?(i: number): void;
  /** A swing from `at` along `dir`, both the island's own: true when it met something of the trial's. */
  struck?(at: Local, dir: Local): boolean;
  ahead?(at: Local, dir: Local): boolean;
  /** The act key, for one who has no blade out; and the line for it. */
  used?(at: Local): boolean;
  usable?(at: Local): Line | null;
  /** One of the island's monsters fell there, whoever felled it. */
  fell?(at: Local): void;
}

/** Two goes of monsters out of the ground. */
function crowd(w: IsleWorld): Going {
  const all = crowdOf(w.isle.land, w.at, Math.max(1, w.players().length), w.many, w.legs), half = Math.ceil(all.length / 2);
  let queue = all.slice(0, half), rest = all.slice(half), at = w.now() + 900;
  return {
    tick() {
      const t = w.now(), up = w.up().length;
      if (!queue.length && rest.length && up <= 1 && t > at) { queue = rest; rest = []; at = t + 700; }
      if (queue.length && t > at) { for (const f of queue.splice(0, 3)) w.send(f.type, f.elite ? { elite: f.elite } : {}); at = t + 450; }
      return !queue.length && !rest.length && !up && t > at;
    },
    view: () => ({ line: 'lanterns.crowd', n: w.up().length + queue.length + rest.length }),
  };
}
/** One great one alone, and further along with a helper or two. */
function duel(w: IsleWorld): Going {
  let sent = false; const at = w.now() + 900;
  return {
    tick() {
      if (!sent) { if (w.now() < at) return false; sent = true; w.great(DUELS[w.isle.land]); for (let i = 1; i < w.at + w.legs; i++) w.send(RAIDERS[w.isle.land]); return false; }
      return !w.up().length;
    },
    view: () => ({ line: 'lanterns.duel' }),
  };
}
function lord(w: IsleWorld): Going {
  let sent = false; const at = w.now() + 1500;
  return {
    tick() { if (!sent) { if (w.now() < at) return false; sent = true; w.lord(); return false; } return !w.up().length; },
    view: () => ({ line: 'lanterns.lord' }),
  };
}

/** How high over it one is still in it, metres: the light is a tall one, and a player may be a dragon. */
const LIT_M = 14;
/** A light walks about the island, and leaps. It fills while somebody stands in it, what hates light comes for them, and whoever falls in it feeds it: it is kept by fighting where
 *  it goes, and nothing of it is ever lost again. */
function light(w: IsleWorld): Going {
  let full = 0, was = w.now(), next = was + 900, on = false, said = 0, sent = 0;
  const born = was, where = () => lightAt(w.isle.seed, w.now() - born);
  return {
    tick() {
      const t = w.now(), dt = Math.min(0.6, (t - was) / 1000), p = where();
      was = t;
      on = w.players().some((q) => Math.hypot(q.x - p.x, q.z - p.z) < LIGHT.r && q.h < LIT_M);
      if (on) full = Math.min(1, full + dt / LIGHT.secs);
      // Three at once to begin with: two players stood in it for a quarter of a minute before anybody came near.
      if (t > next && w.up().length < Math.ceil((4 + (w.at + w.legs) * 2) * w.many)) { next = t + 1700 - w.at * 120; for (let i = sent ? 2 : 0; i < 3; i++) w.send(RAIDERS[w.isle.land], w.legs && sent % 4 === 3 ? { elite: 'ember' } : {}, 0.7); sent += 1; }
      if (full < 1) {
        const now = p.leaps ? 2 : p.trembles > 0 ? 1 : 0;
        if (now !== said) { said = now; if (now) w.sound(now === 1 ? 'lanternNote' : 'riftRise', w.spot(p, 1), now === 1 ? 1.5 : 1.7, 50); }
        return false;
      }
      for (const e of w.up()) { show('nova', 500, { x: e.position.x, y: e.position.y, z: e.position.z, r: 2.4 }); w.remove(e); }
      return true;
    },
    fell(at) {
      const p = where();
      if (full >= 1 || Math.hypot(at.x - p.x, at.z - p.z) > LIGHT.r + 1) return;
      full = Math.min(1, full + LIGHT.feeds);
      w.sound('lanternNote', w.spot(p, 1), 1 + full, 40);
    },
    view: () => ({ line: 'lanterns.light', share: full }),
    rings: () => { const p = where(); return [{ ...w.spot(p, 0.1), r: LIGHT.r, full, on, trembles: p.trembles }]; },
    walks: () => { const { x, z, trembles } = where(); return { x, z, r: LIGHT.r, full, on, trembles }; },
  };
}

/** A little chest on legs that has eaten the lantern's flame, and runs. */
function thief(w: IsleWorld): Going {
  /** What a blow takes off it, however hard it was: its own bar goes down by a fifth. A blow of three times three ends it there and then. */
  const each = Math.max(60, Math.round(playerBlow(w.getState()) * 3)), blows = THIEF.blows + THIEF.more * w.legs, mps = Math.min(8.4, THIEF.mps * THIEF.faster ** w.legs);
  let one: number | null = null, hits = 0, last = 0, hurtAt = 0, angle = 0, way = 1, rests = 0, over = false, leaps = 0;
  const from = w.now(), ends = from + THIEF.secs * 1000, me = () => (one === null ? null : w.up().find((e) => e.id === one) ?? null);
  return {
    tick() {
      if (one === null) {
        one = w.send('coffret', { isStatic: true, isAggro: false, passive: false, elite: undefined } as Partial<Mob>, 1);
        const e = me(); if (e) { e.health = e.maxHealth = last = each * blows; e.damage = 0; angle = Math.atan2(w.local(e.position).x, w.local(e.position).z); }
        for (let i = 0; i < w.at + w.legs; i++) w.send(RAIDERS[w.isle.land], {}, 0.7);
        return false;
      }
      return over && !me();
    },
    frame(dt) {
      const e = me(), t = w.now();
      if (!e) { over = true; return; }
      if (e.health < last - 0.5 && t - hurtAt > 220) {
        hits += 1; hurtAt = t; way = -way; rests = 0;
        w.sound('coin', e.position, 1 + hits * 0.1);
        GameMethods.pour?.('oak', [e.position.x, e.position.y + 0.4, e.position.z], Math.random, 0);
        if (hits >= blows) { over = true; GameMethods.damageMob?.(e.id, Math.ceil(e.health) + 1, 'physical', 'player'); return; }
      }
      last = e.health = each * (blows - hits);
      if (t > ends && !leaps) { leaps = t; w.sound('chestSnap', e.position, 1.3); }
      const l = w.local(e.position), all = w.players(), near = all.map((p) => ({ p, d: Math.hypot(p.x - l.x, p.z - l.z) })).sort((a, b) => a.d - b.d)[0];
      let r = Math.hypot(l.x, l.z);
      if (leaps) { r += dt * 9; if (r > 24) { over = true; w.remove(e); return; } }
      else {
        // It keeps to a ring round the middle, away from whoever is nearest; now and then it stops, out of breath, and laughs.
        if (rests > t) { e.isMoving = false; return; }
        if (rests && rests <= t && t - rests > 3800) { rests = t + 750; w.sound('chestSnore', e.position, 2.1, 30); return; }
        if (!rests) rests = t - 1;
        const pa = near ? Math.atan2(near.p.x, near.p.z) : 0, gap = Math.atan2(Math.sin(angle - pa), Math.cos(angle - pa));
        if (near && near.d < 6.5) way = gap >= 0 ? 1 : -1;
        const pace = near && near.d < 9 ? mps * (1 + hits * 0.05) : mps * 0.55;
        r += (Math.min(13, 9.5 + 3 * Math.sin(t / 900)) - r) * Math.min(1, dt * 1.6);
        angle += (way * pace * dt) / Math.max(4, r);
      }
      const to = w.spot({ x: Math.sin(angle) * r, z: Math.cos(angle) * r }), dx = to.x - e.position.x, dz = to.z - e.position.z, y = to.y + (e.position.y - w.spot({ x: l.x, z: l.z }).y);
      e.rotation = Math.atan2(dx, dz);
      e.position.set(to.x, leaps ? e.position.y + dt * (6 - ((t - leaps) / 1000) * 14) : y, to.z);
      e.isMoving = true;
    },
    view: () => ({ line: 'lanterns.thief', share: hits / blows }),
    stop() { const e = me(); if (e) w.remove(e); },
  };
}

/** The note of each stone; how near a blade meets one, and a hand, metres. */
export const RATES = [1, 1.26, 1.5, 2] as const;
export const STRUCK_M = 3.3, USED_M = 3.4;
/** So far from every stone one sees them all. */
const BACK_M = 4.6;
/** The stone nearest to `at` within `reach`, before one who faces `dir`; -1 for none. */
export function stoneNear(at: Local, reach: number, dir?: Local) {
  let best = -1, off = reach;
  for (let i = 0; i < SONG.stones; i++) { const p = singerAt(i, SONG.stones), dx = p.x - at.x, dz = p.z - at.z, d = Math.hypot(dx, dz); if (d < off && (!dir || (dx * dir.x + dz * dir.z) / ((d || 1) * (Math.hypot(dir.x, dir.z) || 1)) > 0.55)) { off = d; best = i; } }
  return best;
}
/** Who has just landed looks round before the stones begin: the first song played to two players' backs. */
const FIRST_SONG_MS = 3400;
/** So many wrong answers, and the stones sing slower and the one that is next glows: nobody is kept here by a bad ear. */
const HELPED = 2;

/** Four stones sing a short tune, and want it back in the same order. A wrong one only makes them sing it again, and so does a long silence. */
function song(w: IsleWorld): Going {
  const songs = songsOf(w.legs);
  let round = 0, notes = songOf(w.isle, 0, w.legs), got = 0, comes = w.now() + 9000, asks = 0, sings = w.now() + FIRST_SONG_MS, played = -1, won = false, wrong = 0, last = 0, count = 0, answered = 0;
  const lit = [-Infinity, -Infinity, -Infinity, -Infinity];
  const place = (i: number) => singerAt(i, SONG.stones), noteMs = () => (wrong >= HELPED ? 1.5 : 1) * SONG.noteMs;
  const ring = (i: number) => { lit[i] = w.now(); last = i; count += 1; w.sound('lanternNote', w.spot(place(i), 1.4), RATES[i]!, 60); };
  const listens = () => w.now() > sings + notes.length * noteMs() + 150;
  const strike = (i: number) => {
    if (won || !listens()) return true;
    ring(i); answered = w.now();
    if (notes[got] !== i) { got = 0; wrong += 1; w.sound('riftFall', w.spot(place(i)), 1.6, 40); sings = w.now() + 2100; played = -1; return true; }
    got += 1;
    if (got < notes.length) return true;
    round += 1; got = 0; played = -1;
    if (round >= songs.length) { won = true; for (let i2 = 0; i2 < 4; i2++) lit[i2] = w.now(); w.sound('powerTaken', w.spot({ x: 0, z: 0 }), 1.2); return true; }
    notes = songOf(w.isle, round, w.legs); sings = Infinity; asks = w.now();
    return true;
  };
  const glow = (i: number) => (wrong >= HELPED && !won && listens() && notes[got] === i ? 0.45 + 0.25 * Math.sin(w.now() / 160) : 0);
  return {
    tick() {
      const t = w.now();
      // The next song waits until they have stepped back and see all four: it began over the head of whoever still stood at the last stone.
      if (sings === Infinity && (t - asks > 4500 || (t - asks > 900 && w.players().every((p) => stoneNear(p, BACK_M) < 0)))) sings = t + 500;
      // From the second road on somebody comes while they listen.
      if (!won && w.legs && t > comes && w.up().length < Math.min(3, w.legs)) { comes = t + 5200; w.send(RAIDERS[w.isle.land], {}, 0.6); }
      if (won) for (const e of w.up()) { show('nova', 500, { x: e.position.x, y: e.position.y, z: e.position.z, r: 2.4 }); w.remove(e); }
      if (!won && listens() && t - Math.max(answered, sings + notes.length * noteMs()) > SONG.waitsMs) { sings = t + 400; got = 0; played = -1; }
      return won;
    },
    frame() { const i = Math.floor((w.now() - sings) / noteMs()); if (!won && i > played && i < notes.length && i >= 0) { played = i; ring(notes[i]!); } },
    view: () => ({ line: sings === Infinity ? 'lanterns.song.back' : listens() ? 'lanterns.song.answer' : 'lanterns.song.listen', n: won ? 0 : notes.length - got, share: round / songs.length }),
    singers: () => lit.map((at, i) => ({ ...w.spot(place(i)), i, lit: Math.max(glow(i), 1 - (w.now() - at) / 650, 0) })),
    rung: () => [last, count], ring: (i) => { if (i >= 0 && i < SONG.stones) strike(i); },
    struck: (at, dir) => { const i = stoneNear(at, STRUCK_M, dir); return i >= 0 && strike(i); },
    ahead: (at, dir) => stoneNear(at, STRUCK_M, dir) >= 0,
    used: (at) => { const i = stoneNear(at, USED_M); return i >= 0 && strike(i); },
    usable: (at) => (stoneNear(at, USED_M) >= 0 ? 'act.lanterns.stone' : null),
  };
}

export const TRIALS: Readonly<Record<Trial, (w: IsleWorld) => Going>> = { crowd, duel, light, thief, song, bells, volley, lord };
