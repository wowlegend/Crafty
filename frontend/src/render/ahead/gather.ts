// gather.ts: which dots of a sky each dot of a blurred mirror gathers (render/mirrors.ts).
/** The panes, from roughness 0 to 1 in even steps: how many dots wide each is, the whole of what can be seen folded into a square (an octahedron laid flat). */
export const PANES = [64, 40, 32, 24, 20, 16] as const;
export const STEPS = PANES.length - 1;

type Way = [x: number, y: number, z: number];
/** Where in the world a dot of the square looks, from -1 to 1 each way; past its rim, over the edge. */
export function wayOf(u: number, v: number): Way {
  let x = u, z = v;
  if (Math.abs(x) > 1) { x = 2 * Math.sign(x) - x; z = -z; }
  if (Math.abs(z) > 1) { z = 2 * Math.sign(z) - z; x = -x; }
  const y = 1 - Math.abs(x) - Math.abs(z);
  if (y < 0) { const a = x; x = (1 - Math.abs(z)) * (a < 0 ? -1 : 1); z = (1 - Math.abs(a)) * (z < 0 ? -1 : 1); }
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
}
/** The way a dot of an equirect picture looks. */
function wayInSky(x: number, y: number, w: number, h: number): Way {
  const up = (y + 0.5) / h * Math.PI - Math.PI / 2, round = ((x + 0.5) / w - 0.5) * 2 * Math.PI, flat = Math.cos(up);
  return [Math.cos(round) * flat, Math.sin(up), Math.sin(round) * flat];
}

/** For each dot of a pane, which dots of a sky so wide it gathers, and how much of each. */
export interface Gather { from: Uint32Array; dots: Uint16Array; share: Float32Array; wide: number }
/** The sky each pane is gathered from: a rough one asks for no fine one. */
const SKY = [0, 64, 32, 16, 16, 16];
const LEAST = 0.004;
function gatherOf(pane: number): Gather {
  const n = PANES[pane]!, w = SKY[pane]!, h = w / 2, all = w * h, a2 = (pane / STEPS) ** 4, X = new Float32Array(all), Y = new Float32Array(all), Z = new Float32Array(all), size = new Float32Array(all);
  for (let k = 0; k < all; k++) { const [x, y, z] = wayInSky(k % w, Math.floor(k / w), w, h); X[k] = x; Y[k] = y; Z[k] = z; size[k] = Math.hypot(x, z); }
  // GGX as three's own blur has it, seen from straight above: the half way between. What would add less than LEAST of the brightest is left out.
  const near = Math.max(0, a2 < 1 ? 2 * (1 - a2 / Math.sqrt(LEAST)) / (1 - a2) - 1 : 0);
  const from = new Uint32Array((n + 2) ** 2 + 1), dots = new Uint16Array((n + 2) ** 2 * all), share = new Float32Array(dots.length);
  let o = 0;
  for (let d = 0; d < from.length - 1; d++) {
    const [x, y, z] = wayOf((d % (n + 2) - 0.5) / n * 2 - 1, (Math.floor(d / (n + 2)) - 0.5) / n * 2 - 1), began = o;
    let sum = 0;
    for (let k = 0; k < all; k++) {
      const cos = x * X[k]! + y * Y[k]! + z * Z[k]!;
      if (cos <= near) continue;
      const m = (1 + cos) / 2 * (a2 - 1) + 1, much = cos * size[k]! / (m * m);
      dots[o] = k; share[o++] = much; sum += much;
    }
    for (let k = began; k < o; k++) share[k]! /= sum;
    from[d + 1] = o;
  }
  return { from, dots: dots.slice(0, o), share: share.slice(0, o), wide: w };
}
/** Of every pane but the first, which is the sky itself. */
export const gathers = (): Gather[] => PANES.slice(1).map((_, i) => gatherOf(i + 1));
