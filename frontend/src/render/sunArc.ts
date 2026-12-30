// sunArc.ts: the sun's path across the sky, and half a cycle later the moon's.

/** A direction, or a place on the sun's arc, written in place each frame. */
export type Dir = [x: number, y: number, z: number];

/**
 * The unit direction at cycle `fraction` of a body that stands at `noon` at 0.25: on the horizon at 0 and at 0.5, on opposite
 * sides, and below it between. Its height and its bearing are driven apart: a noon vector turned about a flat axis would set
 * less than a quarter of the way through the day.
 */
export function sunArcDirection(noon: Readonly<Dir>, fraction: number, out: Dir = [0, 0, 0]): Dir {
  const len = Math.sqrt(noon[0] * noon[0] + noon[1] * noon[1] + noon[2] * noon[2]); // Math.hypot allocates, and this runs three times a frame
  const theta = 2 * Math.PI * fraction;
  const e = (noon[1] / len) * Math.sin(theta);
  const a = Math.atan2(noon[0], noon[2]) + (Math.PI / 2) * Math.cos(theta);
  const horiz = Math.sqrt(1 - e * e);
  out[0] = horiz * Math.sin(a);
  out[1] = e;
  out[2] = horiz * Math.cos(a);
  return out;
}
