// poseTrack.ts — one moving thing as another browser told it, played back a little late, so that a packet lost, late or out
// of turn leaves no gap and no jump. Pure: every time is handed in, `time` on the sender's clock and `now` on this one, ms.
import type { VesselPose } from './vessels.ts';

/** How far behind the quickest packet it is played: about two packets at a vessel's rate. */
export const BEHIND_MS = 120;
/** Past the newest packet it runs on the way it was going for `ON_MS`, then ever slower, and never further than this. */
export const AHEAD_MS = 180;
const ON_MS = 100;
const runsOn = (ms: number) => (ms <= ON_MS ? ms : ON_MS + (AHEAD_MS - ON_MS) * (1 - Math.exp(-(ms - ON_MS) / (AHEAD_MS - ON_MS))));
/** Further than this at once, and faster than anything sails: it was put there. */
const JUMP = 12, FASTEST = 60 / 1000, LONG_MS = 400;
const TURN = Math.PI * 2;
const KEEP = 14, RECENT = 30;
/** How much quicker or slower than the clock it may be played while the delay changes. */
const SLEW = 0.08;
/** A correction is spread over about this long. */
const EASE_MS = 110;

interface Told { at: number; pose: VesselPose }
export interface Played {
  pose: VesselPose;
  /** How long ago the sender had her there, seconds. */
  age: number;
}

/** From `a` to `b`: an angle that was wrapped between two packets goes the short way. */
const between = (a: number, b: number, ms: number) => {
  const d = b - a;
  return Math.abs(Math.abs(d) - TURN) < 0.6 && Math.abs(d) > ms * FASTEST ? d - Math.sign(d) * TURN : d;
};
/** Counts, flags and names of things step; only what is measured is drawn between two packets. */
const steps = (a: number, b: number) => Number.isInteger(a) && Number.isInteger(b);

function apart(a: Told, b: Told) {
  if (!a.pose || !b.pose || a.pose.length !== b.pose.length) return true;
  const ms = Math.max(1, b.at - a.at);
  return a.pose.some((v, i) => { const d = Math.abs(between(v, b.pose![i], ms)); return !steps(v, b.pose![i]) && d > JUMP && d > Math.min(ms, LONG_MS) * FASTEST; });
}

export function poseTrack() {
  const told: Told[] = [];
  const delays: number[] = [];
  let lag: number | null = null; // from a moment on the sender's clock to when it is played on this one
  let readAt = 0;
  let off: number[] | null = null; // what is left of the last correction

  const quickest = () => Math.min(...delays);
  /** Her pose at `t` on the sender's clock, as the packets have it. */
  function sample(t: number): VesselPose {
    const n = told.length;
    let i = n - 1;
    while (i > 0 && told[i].at > t) i--;
    const a = told[i], b = told[i + 1];
    if (t <= a.at) return a.pose;
    if (b) {
      if (apart(a, b)) return a.pose;
      const k = (t - a.at) / (b.at - a.at);
      return a.pose!.map((v, j) => (steps(v, b.pose![j]) ? v : v + between(v, b.pose![j], b.at - a.at) * k));
    }
    const was = told[i - 1];
    if (!was || a.at - was.at > LONG_MS || apart(was, a)) return a.pose;
    const k = runsOn(t - a.at) / (a.at - was.at);
    return a.pose!.map((v, j) => (steps(was.pose![j], v) ? v : v + between(was.pose![j], v, a.at - was.at) * k));
  }

  return {
    /** She was at `pose` at `time`, heard `now`. */
    push(time: number, pose: VesselPose, now: number) {
      if (told.length && (time <= told[0].at || told.some((p) => p.at === time))) return;
      const t = lag === null ? null : now - lag;
      const before = t === null ? null : sample(t);
      delays.push(now - time);
      if (delays.length > RECENT) delays.shift();
      let i = told.length;
      while (i > 0 && told[i - 1].at > time) i--;
      told.splice(i, 0, { at: time, pose });
      if (told.length > KEEP) told.shift();
      if (t === null || !before) return;
      const after = sample(t);
      if (!after || after.length !== before.length) { off = null; return; }
      // What this packet changes about where she is drawn now is let in gently, unless she was put somewhere else.
      const d = before.map((v, j) => (steps(v, after[j]) ? 0 : -between(v, after[j], 1) + (off?.[j] ?? 0)));
      off = d.some((v) => Math.abs(v) > JUMP) ? null : d;
    },
    /** Where to draw her `now`, or null before the first packet. `way`: ms a packet takes at its quickest. */
    read(now: number, way = 0): Played | null {
      if (!told.length) return null;
      const due = quickest() + BEHIND_MS, passed = Math.max(0, now - readAt);
      if (lag === null || Math.abs(due - lag) > LONG_MS) lag = due;
      else lag += Math.min(SLEW * passed, Math.max(-SLEW * passed, due - lag));
      readAt = now;
      const t = now - lag;
      while (told.length > 2 && told[1].at <= t - LONG_MS) told.shift();
      const pose = sample(t), k = Math.exp(-passed / EASE_MS);
      if (off) { off = off.map((v) => v * k); if (off.every((v) => Math.abs(v) < 1e-4)) off = null; }
      const last = told[told.length - 1].at;
      const age = (now - quickest() + way - (t > last ? last + runsOn(t - last) : t)) / 1000;
      return { pose: pose && off && off.length === pose.length ? pose.map((v, j) => (off![j] ? v + off![j] : v)) : pose, age };
    },
  };
}
export type PoseTrack = ReturnType<typeof poseTrack>;
