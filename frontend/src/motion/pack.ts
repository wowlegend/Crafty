// pack.ts: a body's recorded moves, as scripts/art/motion/pack.py writes them: for each clip, every joint's turn and the hips'
// place at a steady rate. They come beside the models, a second of motion in about two kilobytes, when a fighter first needs them.
import { askAgain } from '../utils/askAgain.ts';
export interface Clip {
  readonly name: string;
  readonly frames: number;
  readonly fps: number;
  /** How long it lasts at its own pace. */
  readonly ms: number;
  readonly loop: boolean;
  /** A loop for a weapon in two hands: it begins with both fists on it, and has them there all through unless `both` says when. */
  readonly two: boolean;
  /** From when to when both fists are on the weapon, ms. */
  readonly both: readonly (readonly [number, number])[] | null;
  /** The ground speed a gait's feet mean, m/s; 0 for a clip that is no gait. */
  readonly mps: number;
  /** For a blow, when its edge is live: from the end of its wind-up, ms. */
  readonly live: readonly [number, number] | null;
  /** From when the next blow may take over, and from when a dodge or a guard may, ms; 0 where the recording does not say. */
  readonly next: number;
  readonly out: number;
  /** How far ahead its feet have carried the body by then, [ms, metres]; the clip itself stays in place. */
  readonly step: readonly (readonly [number, number])[] | null;
  /** For one that turns the body round: how far it has turned by then, [ms, radians, to its left]. The clip itself faces ahead. */
  readonly yaw: readonly (readonly [number, number])[] | null;
  /** x y z w for each joint of each frame. */
  readonly turns: Float32Array;
  /** The hips' place in the model, for each frame. */
  readonly place: Float32Array;
}
export interface Motion { readonly joints: readonly string[]; readonly clips: ReadonlyMap<string, Clip> }

interface Head { joints: string[]; place: number; clips: Record<string, { at: number; n: number; fps: number; still: number[]; loop?: 1; two?: 1; both?: [number, number][]; mps?: number; live?: [number, number][]; next?: number; out?: number; step?: [number, number][]; yaw?: [number, number][] }> }
const STEP = 1 / (2047 * Math.SQRT2);

type Numbers = Pick<Clip, 'turns' | 'place'>;
/** `about` a clip, with its numbers read as it is first played: of a weapon's hundred moves most wait for a fight that calls for them, and all of them
 *  together held the page still at the press on Start. */
export function whenPlayed(about: Omit<Clip, 'turns' | 'place'>, read: () => Numbers): Clip {
  let made: Numbers | null = null;
  const of = (k: keyof Numbers) => ({ enumerable: true, get: () => (made ??= read())[k] });
  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(about), turns: of('turns'), place: of('place') }) as Clip;
}

/** Read an unzipped pack. */
export function readMotion(raw: ArrayBuffer): Motion {
  const size = new DataView(raw).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size))) as Head;
  const bytes = new Uint8Array(raw, 4 + size);
  const J = head.joints.length, clips = new Map<string, Clip>();
  for (const [name, c] of Object.entries(head.clips)) {
    const { n } = c;
    clips.set(name, whenPlayed({ name, frames: n, fps: c.fps, ms: ((n - 1) / c.fps) * 1000, loop: !!c.loop, two: !!c.two, both: c.both ?? null, mps: c.mps ?? 0, live: c.live ? [c.live[0][0], c.live[c.live.length - 1][1]] : null, next: c.next ?? 0, out: c.out ?? 0, step: c.step ?? null, yaw: c.yaw ?? null }, () => {
      const still = new Set(c.still);
      const rows = head.joints.map((_, j) => (still.has(j) ? 1 : n));
      const tops = rows.reduce((a, b) => a + b, 0), count = tops * 3 + n * 3;
      let top = c.at, low = c.at + tops;
      // Each number is its change since the last frame, folded so that small changes either way are small, low bytes first.
      const next = () => { const z = bytes[low] | (bytes[low + count] << 8); low++; return (z >>> 1) ^ -(z & 1); };
      const turns = new Float32Array(n * J * 4), place = new Float32Array(n * 3), three = [0, 0, 0].map(() => new Float32Array(n));
      for (let j = 0; j < J; j++) {
        for (const t of three) { let v = 0; for (let i = 0; i < rows[j]; i++) { v += next(); t[i] = v * STEP; } }
        for (let i = 0; i < n; i++) {
          const r = i < rows[j] ? i : 0, k = bytes[top + r], a = three[0][r], b = three[1][r], d = three[2][r], at = (i * J + j) * 4;
          // The largest of the four is left out and always positive.
          for (let q = 0, s = 0; q < 4; q++) turns[at + q] = q === k ? Math.sqrt(Math.max(0, 1 - a * a - b * b - d * d)) : three[s++][r];
        }
        top += rows[j];
      }
      for (let q = 0; q < 3; q++) for (let i = 0, v = 0; i < n; i++) { v += next(); place[i * 3 + q] = v * head.place; }
      return { turns, place };
    }));
  }
  return { joints: head.joints, clips };
}

/** Are both fists on the weapon at `ms`? */
export function clasps(clip: Clip, ms: number): boolean {
  if (!clip.both) return clip.two;
  for (const [a, b] of clip.both) if (ms >= a && ms <= b) return true;
  return false;
}

/** How far ahead `clip` has carried the body by `ms`. */
export const stepAt = (clip: Clip, ms: number): number => along(clip.step, ms);
/** How far `clip` has turned the body by `ms`, radians to its left. */
export const yawAt = (clip: Clip, ms: number): number => along(clip.yaw, ms);

function along(s: Clip['step'], ms: number): number {
  if (!s) return 0;
  let i = 0;
  while (i < s.length - 2 && s[i + 1][0] <= ms) i++;
  const [t0, a] = s[i], [t1, b] = s[i + 1];
  return a + (b - a) * Math.max(0, Math.min(1, (ms - t0) / (t1 - t0)));
}

const packs = new Map<string, Promise<Motion>>();
/** The moves at `url`, fetched and read once for the session. */
export function loadMotion(url: string): Promise<Motion> {
  let p = packs.get(url);
  if (!p) {
    p = askAgain(async () => {
      const r = await fetch(url);
      if (!r.ok || !r.body) throw new Error(`no moves at ${url}`);
      return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    }).then(readMotion);
    packs.set(url, p);
    p.catch(() => packs.delete(url));
  }
  return p;
}

/** Several packs of one body as one: a weapon's own moves over what every weapon shares. A later pack's clip wins. */
export function joinMotion(...parts: readonly Motion[]): Motion {
  const all: Motion = { joints: [...new Set(parts.flatMap((p) => p.joints))], clips: new Map() };
  for (const p of parts) addMotion(all, p);
  return all;
}

/** The moves of `p`, for all who move by `to` already: a joint they have not, they are not moved by. */
export function addMotion({ joints, clips: known }: Motion, p: Motion) {
  const clips = known as Map<string, Clip>;
  const same = p.joints.length === joints.length && p.joints.every((j, i) => j === joints[i]);
  const from = joints.map((j) => p.joints.indexOf(j)), J = joints.length, W = p.joints.length;
  for (const [name, c] of p.clips) {
    if (same) { clips.set(name, c); continue; }
    clips.set(name, whenPlayed(c, () => {
      const turns = new Float32Array(c.frames * J * 4), own = c.turns;
      for (let i = 0; i < c.frames; i++) for (let j = 0; j < J; j++) {
        const to = (i * J + j) * 4, at = (i * W + from[j]) * 4;
        if (from[j] < 0) turns[to + 3] = 1; else turns.set(own.subarray(at, at + 4), to);
      }
      return { turns, place: c.place };
    }));
  }
}
