// track.ts: reading a Track or a Path at a time. Between two keys the way is a cubic that never swings past either, so a held pose
// is still and a cut goes straight from its wind-up to its end with no wobble.
import type { Path, Track } from './types.ts';

type Keys = Track | Path;

/** The slope at key `i` of value `v`: none at a turn or beside a hold, else between those of its two sides. */
function slope(keys: Keys, i: number, v: number) {
  if (i <= 0 || i >= keys.length - 1) return 0;
  const a = keys[i - 1], b = keys[i], c = keys[i + 1];
  const h0 = b[0] - a[0], h1 = c[0] - b[0];
  const s0 = (b[v] - a[v]) / h0, s1 = (c[v] - b[v]) / h1;
  if (s0 * s1 <= 0) return 0;
  const w0 = 2 * h1 + h0, w1 = h1 + 2 * h0;
  return (w0 + w1) / (w0 / s0 + w1 / s1);
}

/** Every value of `keys` at `ms`, into `out` from `at` on. */
export function readTrack(keys: Keys, ms: number, out: Float32Array | number[], at = 0) {
  const n = keys[0].length - 1;
  const last = keys.length - 1;
  if (ms <= keys[0][0]) { for (let v = 1; v <= n; v++) out[at + v - 1] = keys[0][v]; return; }
  if (ms >= keys[last][0]) { for (let v = 1; v <= n; v++) out[at + v - 1] = keys[last][v]; return; }
  let i = 0;
  while (keys[i + 1][0] < ms) i++;
  const a = keys[i], b = keys[i + 1], h = b[0] - a[0], u = (ms - a[0]) / h, u2 = u * u, u3 = u2 * u;
  for (let v = 1; v <= n; v++) {
    const ma = slope(keys, i, v) * h, mb = slope(keys, i + 1, v) * h;
    out[at + v - 1] = (2 * u3 - 3 * u2 + 1) * a[v] + (u3 - 2 * u2 + u) * ma + (3 * u2 - 2 * u3) * b[v] + (u3 - u2) * mb;
  }
}

const _one = [0];
/** A Track of one value. */
export function readOne(keys: Track, ms: number) { readTrack(keys, ms, _one); return _one[0]; }
