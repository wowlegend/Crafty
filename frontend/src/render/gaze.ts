// gaze.ts: what eyes do. A face whose eyes never move is a mask, however well it is made. These go to what somebody looks at before the
// head has got there, rest on it with the small jumps a real eye never stops making, wander when there is nothing to see, and
// blink. For a body with the joints `eye_L`, `eye_R`, `lid_L` and `lid_R` (scripts/art/sculpt/human.py rig(gaze=True)).
import { Euler, Quaternion, type Object3D } from 'three';

/** How far an eye turns before the head has to, radians. */
const YAW = 0.46, UP = 0.3, DOWN = 0.36;
/** The turn that brings an upper lid down onto the lower. */
export const SHUT = 0.74;
const BLINK_S = 0.17;
const _e = new Euler(0, 0, 0, 'YXZ'), _q = new Quaternion();
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export interface Gaze {
  eyes: Object3D[]; lids: Object3D[]; jaw: Object3D | null;
  /** Where the eyes are, out of the head's own way; where the last jump took them; and seconds to the next. */
  yaw: number; pitch: number; toYaw: number; toPitch: number; next: number;
  /** Seconds into a blink, or how long until one (below 0). */
  blink: number;
  roll: () => number;
}

export function eyesOf(root: Object3D, roll: () => number = Math.random): Gaze | null {
  const get = (n: string) => ['L', 'R'].map((s) => root.getObjectByName(`${n}_${s}`)).filter((b) => b != null), eyes = get('eye'), lids = get('lid');
  return eyes.length && lids.length ? { eyes, lids, jaw: root.getObjectByName('jaw') ?? null, yaw: 0, pitch: 0, toYaw: 0, toPitch: 0, next: 0, blink: -1 - 3 * roll(), roll } : null;
}

/** The jaw of somebody who speaks, `t` seconds in: syllables, four or five a second, no two alike, with a breath between phrases. Null: shut. */
export function speak(g: Gaze, t: number | null) {
  if (!g.jaw) return;
  if (t === null) { g.jaw.quaternion.identity(); return; }
  const phrase = Math.min(1, Math.max(0, 1.6 * Math.sin(t * 2.3 + 0.5) + 0.9)), syllable = Math.max(0, Math.sin(t * 27 + 2 * Math.sin(t * 6.1))) * (0.55 + 0.45 * Math.sin(t * 11.7));
  g.jaw.quaternion.setFromEuler(_e.set(0.15 * phrase * syllable, 0, 0));
}

/** How shut a lid is, `t` seconds into a blink: down in a third of it, up in the rest. */
export const blinkAt = (t: number) => (t <= 0 || t >= BLINK_S ? 0 : t < BLINK_S / 3 ? (t * 3) / BLINK_S : 1 - (t - BLINK_S / 3) / (BLINK_S * (2 / 3)));

/**
 * After the head is posed: `yaw` and `pitch` are how far off the way it faces the thing looked at is (radians, pitch down), or null with nothing to look at. `shut`: 0 to 1, how far
 * they are closed whatever else they do.
 */
export function stepGaze(g: Gaze, dt: number, yaw: number | null, pitch: number, shut = 0) {
  g.next -= dt;
  if (g.next <= 0) {
    const { roll } = g, wide = yaw === null ? 1 : 0.13, y = (roll() * 2 - 1) * 0.34 * wide, p = (roll() * 2 - 1) * 0.15 * wide + (yaw === null ? 0.04 : 0);
    if (Math.abs(y - g.toYaw) > 0.3 && g.blink < -0.2) g.blink = 0; // a long jump is made behind a blink
    g.toYaw = y; g.toPitch = p;
    g.next = yaw === null ? 0.9 + 2.6 * roll() : 0.35 + 1.3 * roll();
  }
  const k = 1 - Math.exp(-dt * 38);
  g.yaw += (clamp((yaw ?? 0) + g.toYaw, -YAW, YAW) - g.yaw) * k;
  g.pitch += (clamp((yaw === null ? 0 : pitch) + g.toPitch, -UP, DOWN) - g.pitch) * k;
  if (dt > 0) g.blink += dt;
  if (g.blink > BLINK_S) g.blink = g.roll() < 0.14 ? -0.08 : -(1.4 + 4.2 * g.roll()); // now and then twice
  _q.setFromEuler(_e.set(g.pitch, g.yaw, 0));
  for (const eye of g.eyes) eye.quaternion.copy(_q);
  // A lid rides on its eye: it comes down as the look does.
  const down = Math.max(clamp(g.pitch * 0.75, -0.16, 0.3), SHUT * Math.max(shut, blinkAt(g.blink)));
  _q.setFromEuler(_e.set(down, 0, 0));
  for (const lid of g.lids) lid.quaternion.copy(_q);
}
