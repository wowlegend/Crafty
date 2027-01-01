// paint.ts: a picture out of the game, painted by hand: which strokes of the brush make it, in the order a painter lays them, broad ones first and small ones only where
// something is to be seen. PURE, on plain numbers, so a helper off the page works them out and a test reads them; `lay` puts them on a canvas, all at once or a few at
// a time, which is how a page of the book paints itself as it is opened (Book.tsx).
//
// After Hertzmann's layers (1998): each layer looks at the picture through a blur as wide as its brush, and strokes where what stands on the canvas is still wrong,
// along the forms and not across them.

import { dice } from '../utils/dice.ts';

/** The brushes, as parts of the picture's width, how wrong a place has to be for each, and how far a stroke may go, in its own widths. */
const BRUSHES = [
  { r: 1 / 46, wrong: 0, long: 7 },
  { r: 1 / 100, wrong: 16, long: 7 },
  { r: 1 / 230, wrong: 21, long: 6 },
  { r: 1 / 420, wrong: 30, long: 5 },
  { r: 1 / 640, wrong: 60, long: 4 },
] as const;
/** Where the hero stands in a picture from behind them, and how far about them a painter takes more care. */
const EYE = { x: 0.5, y: 0.6, wide: 0.11, tall: 0.3, care: 0.82 };
/** The most points one stroke turns at. */
const TURNS = 6;
/** One stroke, flat: its brush's radius, its colour, how many points, and the points. */
const ROOM = 5 + TURNS * 2;

export interface Painting { w: number; h: number; n: number; strokes: Float32Array }

/** `from` (RGBA) through a box `r` wide either side, twice: three planes of numbers. */
function blurred(from: Float32Array, w: number, h: number, r: number): Float32Array {
  let a = from;
  const b = new Float32Array(from.length);
  const pass = (src: Float32Array, out: Float32Array, n: number, m: number, step: number, next: number) => {
    const wide = 2 * r + 1;
    for (let j = 0; j < m; j++) for (let c = 0; c < 3; c++) {
      const at = j * next + c;
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += src[at + Math.min(n - 1, Math.max(0, i)) * step];
      for (let i = 0; i < n; i++) {
        out[at + i * step] = sum / wide;
        sum += src[at + Math.min(n - 1, i + r + 1) * step] - src[at + Math.max(0, i - r) * step];
      }
    }
  };
  for (let k = 0; k < 2; k++) {
    pass(a, b, w, h, 3, w * 3);
    const c = a === from ? new Float32Array(from.length) : a;
    pass(b, c, h, w, w * 3, 3);
    a = c;
  }
  return a;
}

/** The strokes that paint `rgba`, `w` by `h`. */
export function painted(rgba: Uint8ClampedArray, w: number, h: number, seed = 1): Painting {
  const roll = dice(seed), src = new Float32Array(w * h * 3), on = new Float32Array(w * h * 3).fill(-400); // nothing is on it yet, so everything is wrong
  for (let i = 0, j = 0; j < src.length; i += 4, j += 3) {
    // A painter's colours are a little cleaner than a lens's.
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2], l = r * 0.3 + g * 0.59 + b * 0.11;
    src[j] = l + (r - l) * 1.14; src[j + 1] = l + (g - l) * 1.14; src[j + 2] = l + (b - l) * 1.14;
  }
  let out = new Float32Array(ROOM * 4096), n = 0;
  const lum = (p: Float32Array, x: number, y: number) => { const i = (Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 3; return p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11; };
  for (const { r: part, wrong, long } of BRUSHES) {
    const r = Math.max(1, part * w), ref = blurred(src, w, h, Math.max(1, Math.round(r * 0.5))), step = Math.max(2, Math.round(r * 1.05)), places: number[] = [];
    for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
      // The place in this square that is most wrong, and how wrong the square is.
      let most = -1, at = 0, sum = 0, k = 0;
      for (let v = y; v < Math.min(h, y + step); v++) for (let u = x; u < Math.min(w, x + step); u++) {
        const i = (v * w + u) * 3, d = Math.abs(ref[i] - on[i]) + Math.abs(ref[i + 1] - on[i + 1]) + Math.abs(ref[i + 2] - on[i + 2]);
        sum += d; k += 1;
        if (d > most) { most = d; at = v * w + u; }
      }
      const near = Math.exp(-(((x / w - EYE.x) / EYE.wide) ** 2) - ((y / h - EYE.y) / EYE.tall) ** 2);
      if (sum / k > wrong * 3 * (1 - EYE.care * near) || wrong === 0) places.push(at);
    }
    // In no order, or one sees the squares.
    for (let i = places.length - 1; i > 0; i--) { const j = Math.floor(roll() * (i + 1)); [places[i], places[j]] = [places[j], places[i]]; }
    const reach = Math.max(1, Math.round(r));
    for (const at of places) {
      let x = at % w, y = Math.floor(at / w), dx = 0, dy = 0;
      const c = at * 3, red = ref[c], green = ref[c + 1], blue = ref[c + 2];
      if (n * ROOM >= out.length) { const more = new Float32Array(out.length * 2); more.set(out); out = more; }
      const o = n * ROOM, warm = (roll() - 0.5) * 9, light = (roll() - 0.5) * 11;
      out[o] = r * (0.82 + roll() * 0.4); out[o + 1] = red + light + warm; out[o + 2] = green + light; out[o + 3] = blue + light - warm;
      out[o + 5] = x; out[o + 6] = y;
      let turns = 1;
      const stride = Math.max(1.5, r * long / (TURNS - 1));
      for (; turns < TURNS; turns++) {
        const gx = lum(ref, Math.round(x) + reach, Math.round(y)) - lum(ref, Math.round(x) - reach, Math.round(y)), gy = lum(ref, Math.round(x), Math.round(y) + reach) - lum(ref, Math.round(x), Math.round(y) - reach), g = Math.hypot(gx, gy);
        let nx = -gy, ny = gx;
        if (g < 1.2) { if (dx || dy) { nx = dx; ny = dy; } else { const a = -0.35 + roll() * 0.7; nx = Math.cos(a); ny = Math.sin(a); } } else { nx /= g; ny /= g; }
        if (nx * dx + ny * dy < 0) { nx = -nx; ny = -ny; }
        nx = nx * 0.7 + dx * 0.3; ny = ny * 0.7 + dy * 0.3;
        const len = Math.hypot(nx, ny) || 1;
        dx = nx / len; dy = ny / len;
        x += dx * stride; y += dy * stride;
        if (x < 0 || y < 0 || x >= w || y >= h) break;
        // It stops where its colour is no longer what is there.
        const i = (Math.round(Math.min(h - 1, y)) * w + Math.round(Math.min(w - 1, x))) * 3, off = Math.abs(ref[i] - red) + Math.abs(ref[i + 1] - green) + Math.abs(ref[i + 2] - blue), stands = Math.abs(ref[i] - on[i]) + Math.abs(ref[i + 1] - on[i + 1]) + Math.abs(ref[i + 2] - on[i + 2]);
        if (turns > 1 && off > stands) break;
        out[o + 5 + turns * 2] = x; out[o + 6 + turns * 2] = y;
      }
      out[o + 4] = turns;
      n += 1;
      // And what it covers is right, as far as the next brush is told.
      for (let t = 0; t < turns; t++) {
        const px = Math.round(out[o + 5 + t * 2]), py = Math.round(out[o + 6 + t * 2]);
        for (let v = Math.max(0, py - reach); v <= Math.min(h - 1, py + reach); v++) for (let u = Math.max(0, px - reach); u <= Math.min(w - 1, px + reach); u++) {
          if ((u - px) ** 2 + (v - py) ** 2 > reach * reach) continue;
          const i = (v * w + u) * 3;
          on[i] = red; on[i + 1] = green; on[i + 2] = blue;
        }
      }
    }
  }
  return { w, h, n, strokes: out.slice(0, n * ROOM) };
}

type Brush = Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'quadraticCurveTo' | 'stroke' | 'strokeStyle' | 'lineWidth' | 'lineCap' | 'lineJoin' | 'globalAlpha'>;
/** Lay strokes `from` to `to` on `ctx`, whose units are the painting's own. Each is a body of colour with a lighter and a darker hair of the brush in it. */
export function lay(ctx: Brush, { strokes, n }: Painting, from = 0, to = n) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const line = (o: number, turns: number, dx: number, dy: number) => {
    ctx.beginPath();
    ctx.moveTo(strokes[o + 5] + dx, strokes[o + 6] + dy);
    if (turns === 1) ctx.lineTo(strokes[o + 5] + dx + 0.1, strokes[o + 6] + dy);
    for (let t = 1; t < turns; t++) {
      const x = strokes[o + 5 + t * 2] + dx, y = strokes[o + 6 + t * 2] + dy;
      if (t === turns - 1) ctx.lineTo(x, y);
      else ctx.quadraticCurveTo(x, y, (x + strokes[o + 7 + t * 2] + dx) / 2, (y + strokes[o + 8 + t * 2] + dy) / 2);
    }
    ctx.stroke();
  };
  for (let i = from; i < Math.min(to, n); i++) {
    const o = i * ROOM, r = strokes[o], turns = strokes[o + 4], colour = (k: number) => `rgb(${Math.round(strokes[o + 1] + k)} ${Math.round(strokes[o + 2] + k)} ${Math.round(strokes[o + 3] + k)})`;
    ctx.globalAlpha = 0.94; ctx.lineWidth = r * 2; ctx.strokeStyle = colour(0);
    line(o, turns, 0, 0);
    if (r < 2.2) continue;
    // Across the way it went, which is known well enough from its ends.
    const ex = strokes[o + 3 + turns * 2] - strokes[o + 5], ey = strokes[o + 4 + turns * 2] - strokes[o + 6], len = Math.hypot(ex, ey) || 1, ax = -ey / len * r, ay = ex / len * r;
    ctx.globalAlpha = 0.4; ctx.lineWidth = Math.max(0.6, r * 0.3);
    ctx.strokeStyle = colour(13); line(o, turns, ax * 0.55, ay * 0.55);
    ctx.strokeStyle = colour(-14); line(o, turns, -ax * 0.6, -ay * 0.6);
  }
  ctx.globalAlpha = 1;
}
