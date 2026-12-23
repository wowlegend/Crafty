import { describe, expect, it } from 'vitest';
import { AHEAD_MS, BEHIND_MS, poseTrack } from './poseTrack.ts';

/** A ship told every 66 ms by a clock 5000 ms behind this one, over a wire that is `late` for each packet, or loses it (null). */
const EVERY = 66, APART = 5000;
type Pose = readonly number[];
function play(where: (ms: number) => Pose, late: (i: number) => number | null, ms: number, fps = 60) {
  const track = poseTrack(), wire: { at: number; time: number; pose: Pose }[] = [];
  const out: { now: number; pose: Pose; age: number }[] = [];
  let next = 0, i = 0;
  for (let now = 0; now < ms; now += 1000 / fps) {
    while (next <= now) { const l = late(i++); if (l !== null) wire.push({ at: next + l, time: next + APART, pose: where(next) }); next += EVERY; }
    for (let k = 0; k < wire.length;) if (wire[k].at <= now) { const [p] = wire.splice(k, 1); track.push(p.time, p.pose, now); } else k++;
    const is = track.read(now, 40);
    if (is?.pose) out.push({ now, pose: is.pose, age: is.age });
  }
  return out;
}
/** At full sail, in a steady turn. */
const sails = (ms: number): Pose => { const t = ms / 1000, w = 0.5, v = 20; return [(v / w) * (1 - Math.cos(w * t)), (v / w) * Math.sin(w * t), w * t, 7]; };
const wobble = (i: number) => (Math.sin(i * 12.9898) * 43758.5453) % 1;
/** The worst step between two frames beside the one she truly takes, m. */
const worst = (out: { pose: Pose }[], from = 60) => { let w = 0; for (let i = from; i < out.length; i++) w = Math.max(w, Math.abs(Math.hypot(out[i].pose[0] - out[i - 1].pose[0], out[i].pose[1] - out[i - 1].pose[1]) - 20 / 60)); return w; };

describe('a ship as another browser tells her', () => {
  it('goes along her true way, a little behind, and says how far', () => {
    const out = play(sails, () => 40, 6000);
    for (const { now, pose, age } of out.slice(150)) {
      const then = sails(now - age * 1000);
      expect(Math.hypot(pose[0] - then[0], pose[1] - then[1])).toBeLessThan(0.05);
      expect(age * 1000).toBeGreaterThan(BEHIND_MS - 5);
      expect(age * 1000).toBeLessThan(BEHIND_MS + 90);
    }
    expect(worst(out)).toBeLessThan(0.03);
  });

  it('runs as evenly over a wire that is late by turns, shuffles and loses one in eight', () => {
    const out = play(sails, (i) => (i % 8 === 5 ? null : 40 + Math.abs(wobble(i)) * 90), 12000);
    expect(worst(out)).toBeLessThan(0.1);
    for (let i = 60; i < out.length; i++) expect(out[i].pose[2] - out[i - 1].pose[2], 'she never turns back').toBeGreaterThan(0);
  });

  it('when nothing comes she runs on a little and stops, and picks the way up again with no leap', () => {
    const gone = (i: number) => (i >= 45 && i < 60 ? null : 40), out = play(sails, gone, 8000);
    const during = out.filter((o) => o.now > 45 * EVERY + 700 && o.now < 60 * EVERY);
    const last = sails(44 * EVERY), stopped = during[during.length - 1];
    expect(Math.hypot(stopped.pose[0] - last[0], stopped.pose[1] - last[1])).toBeLessThan((20 * AHEAD_MS) / 1000 + 0.3);
    expect(stopped.age, 'and her place is known to be old').toBeGreaterThan(0.7);
    expect(worst(out.filter((o) => o.now > 60 * EVERY + 900), 1)).toBeLessThan(0.02);
  });

  it('put somewhere else she is there, and is never drawn between the two', () => {
    const at = (ms: number): Pose => (ms < 3000 ? [ms * 0.004, 0, 0, 1] : [900, 300, 1, 2]);
    const between = play(at, () => 40, 5000).filter(({ pose }) => pose[0] > 13 && pose[0] < 899);
    expect(between).toHaveLength(0);
  });

  it('a count steps and is never carried past what was told; an angle that wraps goes the short way', () => {
    const at = (ms: number): Pose => { const a = ms / 1000; return [Math.atan2(Math.sin(a), Math.cos(a)), Math.floor(ms / 500), ms * 0.0011]; };
    const out = play(at, (i) => (i % 6 === 2 ? null : 40), 9000);
    let turned = 0;
    for (let i = 1; i < out.length; i++) {
      expect(Number.isInteger(out[i].pose[1])).toBe(true);
      expect(out[i].pose[1] - out[i - 1].pose[1]).toBeGreaterThanOrEqual(0);
      expect(out[i].pose[1]).toBeLessThanOrEqual(Math.floor(out[i].now / 500));
      const d = out[i].pose[0] - out[i - 1].pose[0];
      if (Math.abs(d) > 1) turned++;
    }
    expect(turned, 'frames that spun her round').toBeLessThanOrEqual(2);
  });

  it('gone and come again is told as it is', () => {
    const track = poseTrack();
    track.push(100, [1.5, 2.5], 0);
    track.push(166, null, 66);
    track.push(232, [4.5, 2.5], 132);
    expect(track.read(100)?.pose).toEqual([1.5, 2.5]);
    expect(track.read(190)?.pose).toBeNull();
    expect(track.read(300)?.pose).toEqual([4.5, 2.5]);
  });
});
