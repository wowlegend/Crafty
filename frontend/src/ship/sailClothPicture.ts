// sailClothPicture.ts: the ship's sails in other colours, and a ghost's. All are painted in memory from the one picture she loads
// (textures/sails-color.webp: cream cloth, red dye, a mark in ink), so a new suit of sails costs no download and no shader.
import * as THREE from 'three';
import { PaintedTexture } from '../render/paintedTexture.ts';
import { lendPicture } from '../render/letGo.ts';
import { clamp01, smoothstep } from '../utils/maths.ts';

type RGB = readonly [number, number, number];
/** Where each cloth lies on the picture, of 1024 (sailCloth.ts BOX), and how much of it a ghost has lost. */
const CLOTHS: readonly (readonly [number, number, number, number, number])[] = [[0, 0, 1024, 612, 1], [0, 612, 344, 1024, 1], [344, 612, 752, 1024, 0.45], [752, 612, 1024, 764, 0.8]];
const PX = 1024;

interface Dye { cloth: (t: number, u: number) => RGB; stripe: RGB; ink: RGB; more?: (g: CanvasRenderingContext2D) => void }
const hex = (h: string): RGB => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const flat = (h: string) => { const c = hex(h); return () => c; };

function star(g: CanvasRenderingContext2D, x: number, y: number, r: number, points = 5, waist = 0.42) {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) { const a = -Math.PI / 2 + i / points * Math.PI, q = i % 2 ? r * waist : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
  g.closePath(); g.fill();
}
/** Every suit of sails she can be given: `sails` in her look is a place in this list, and 0 is her own. Then night, sunset, lagoon, scarlet and storm, which the
 *  islands hide, and from the sixth on the pirate captains' own, in their order (foe/captains.ts). */
const DYES: readonly (Dye | null)[] = [
  null,
  { cloth: (t) => mix(hex('#1d2c62'), hex('#33559c'), t), stripe: hex('#24397a'), ink: hex('#ffd76e'), more: (g) => {
    g.fillStyle = '#ffd76e';
    for (let i = 0; i < 46; i++) { const x = (i * 0.61803 % 1) * 984 + 20, y = (i * 0.75488 % 1) * 560 + 20; star(g, x, y, 5 + (i * 7 % 5) * 3.2, i % 3 ? 5 : 4, i % 3 ? 0.42 : 0.24); }
    for (let i = 0; i < 12; i++) star(g, 24 + (i * 0.61803 % 1) * 296, 640 + (i * 0.75488 % 1) * 360, 5 + (i % 4) * 3, 4, 0.26);
    g.beginPath(); g.arc(520, 250, 112, 0.6, 5.1); g.arc(566, 226, 92, 4.75, 0.95, true); g.closePath(); g.fill();        // a great crescent
  } },
  { cloth: (t) => (t < 0.5 ? mix(hex('#ffd884'), hex('#ff9058'), t * 2) : mix(hex('#ff9058'), hex('#d3437f'), t * 2 - 1)), stripe: hex('#fff0c4'), ink: hex('#6a1c4c') },
  { cloth: flat('#f4fbf2'), stripe: hex('#1fa9a2'), ink: hex('#0d5870'), more: (g) => {
    g.lineWidth = 9; g.lineJoin = 'round';
    for (let r = 0; r < 3; r++) { g.strokeStyle = ['#1fa9a2', '#57cfc0', '#0d7d92'][r]; g.beginPath(); for (let i = 0; i <= 16; i++) { const x = i * 64 - (r % 2) * 32, y = 520 + r * 27; if (i) g.quadraticCurveTo(x - 32, y - 40, x, y); else g.moveTo(x, y); } g.stroke(); }
  } },
  { cloth: (t) => mix(hex('#c2202e'), hex('#98142a'), t), stripe: hex('#ffc648'), ink: hex('#ffe6a0') },
  { cloth: (t) => mix(hex('#3d2f73'), hex('#6a55b8'), t), stripe: hex('#503f94'), ink: hex('#a6fff0'), more: (g) => {
    const bolt = (x: number, y: number, s: number) => { g.beginPath(); for (const [a, b] of [[0.1, -1], [-0.42, 0.1], [-0.06, 0.06], [-0.3, 1], [0.46, -0.22], [0.08, -0.16], [0.42, -1]]) g.lineTo(x + a * s, y + b * s); g.closePath(); g.fill(); };
    g.shadowColor = '#7dfff0'; g.shadowBlur = 26; g.fillStyle = '#c9fff6'; bolt(520, 270, 190); bolt(170, 820, 100); g.shadowBlur = 0;
  } },
  // Captain Custard: custard, and biscuits in it.
  { cloth: (t) => mix(hex('#ffe79a'), hex('#ffc94a'), t), stripe: hex('#a5602c'), ink: hex('#5a2d12'), more: (g) => {
    const biscuit = (x: number, y: number, r: number) => {
      g.fillStyle = '#8d4f22'; g.beginPath(); for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, q = r * (i % 2 ? 1.08 : 0.96); g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); g.fill();
      g.fillStyle = '#c98a4b'; g.beginPath(); g.arc(x, y, r * 0.86, 0, 7); g.fill();
      g.fillStyle = '#7a4019'; for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.3; g.beginPath(); g.arc(x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, r * 0.09, 0, 7); g.fill(); }
    };
    biscuit(170, 150, 74); biscuit(850, 170, 86); biscuit(700, 430, 62); biscuit(290, 440, 82); biscuit(170, 800, 76);
  } },
  // Big Bertha Bash: wool, and a ram's two horns.
  { cloth: (t) => mix(hex('#fffdf6'), hex('#ece3d2'), t), stripe: hex('#37323c'), ink: hex('#1f1b24'), more: (g) => {
    g.lineCap = 'round'; g.strokeStyle = '#c8362c';
    for (const side of [-1, 1]) for (const [x, y, s] of [[512, 250, 1], [172, 820, 0.5]] as const) {
      g.beginPath();
      for (let i = 0; i <= 40; i++) { const u = i / 40, a = -2.5 + u * 7.4, r = (128 - 104 * u) * s, px = x + side * (150 * s + Math.cos(a) * r), py = y + Math.sin(a) * r; g.lineWidth = (40 - 26 * u) * s; if (i) { g.lineTo(px, py); g.stroke(); } g.beginPath(); g.moveTo(px, py); }
    }
  } },
  // Sizzling Sid: soot, and flames from the foot of it.
  { cloth: (t) => mix(hex('#2c2428'), hex('#4a2c26'), t), stripe: hex('#ff7a22'), ink: hex('#ffd25e'), more: (g) => {
    const flames = (x0: number, x1: number, y: number, high: number) => { for (const [k, c] of [[1, '#e2431b'], [0.72, '#ff8a22'], [0.42, '#ffd95a']] as const) { g.fillStyle = c; g.beginPath(); g.moveTo(x0, y); const n = Math.round((x1 - x0) / 84); for (let i = 0; i < n; i++) { const a = x0 + (i + 0.5) * (x1 - x0) / n, b = x0 + (i + 1) * (x1 - x0) / n, h = high * k * (0.7 + 0.5 * ((i * 0.618) % 1)); g.quadraticCurveTo(a - 30, y - h * 0.5, a + 8, y - h); g.quadraticCurveTo(a + 26, y - h * 0.4, b, y - 6); } g.lineTo(x1, y); g.closePath(); g.fill(); } };
    flames(0, 1024, 612, 300); flames(0, 344, 1024, 210);
  } },
  // Lady Rivet: plates of tin.
  { cloth: (t, u) => mix(hex('#c6d5dd'), hex('#8ea4b1'), ((Math.floor(t * 4) + Math.floor(u * 6)) % 2) * 0.7 + t * 0.3), stripe: hex('#4d6f86'), ink: hex('#1c3442'), more: (g) => {
    g.strokeStyle = '#5f7885'; g.fillStyle = '#eef6fa'; g.lineWidth = 5;
    for (const [x0, y0, w, h, nx, ny] of [[0, 0, 1024, 612, 6, 4], [0, 612, 344, 412, 3, 4]] as const) for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const x = x0 + i * w / nx, y = y0 + j * h / ny, a = w / nx, b = h / ny;
      g.strokeRect(x, y, a, b);
      for (const u of [14, a - 14]) for (const v of [14, b - 14]) { g.beginPath(); g.arc(x + u, y + v, 6, 0, 7); g.fill(); }
    }
  } },
  // Old Double Trouble: two of everything, in diamonds.
  { cloth: (t, u) => (Math.floor(u * 6 + t * 4) + Math.floor(u * 6 - t * 4 + 40)) % 2 ? hex('#14a3a0') : hex('#f2568c'), stripe: hex('#fff1c9'), ink: hex('#2b1540') },
  // Captain Nobody: the dark, and a grin in it.
  { cloth: (t) => mix(hex('#15121f'), hex('#2a2340'), t), stripe: hex('#3a2f5c'), ink: hex('#171325'), more: (g) => {
    g.shadowColor = '#8dffb0'; g.shadowBlur = 30; g.fillStyle = '#d6ffdf';
    for (const [x, y, s] of [[512, 240, 1], [172, 820, 0.46]] as const) {
      g.beginPath(); g.arc(x, y - 60 * s, 220 * s, 0.32, Math.PI - 0.32); g.arc(x, y - 150 * s, 250 * s, Math.PI - 0.62, 0.62, true); g.closePath(); g.fill();
      for (const side of [-1, 1]) { g.beginPath(); g.ellipse(x + side * 108 * s, y - 92 * s, 40 * s, 22 * s, side * 0.5, 0, 7); g.fill(); }
    }
    g.shadowBlur = 0;
  } },
];

/** Smooth noise, 0 to 1. */
function noise(x: number, y: number): number {
  const at = (i: number, j: number) => { let h = Math.imul(i, 0x27d4eb2d) ^ Math.imul(j, 0x165667b1); h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
  const i = Math.floor(x), j = Math.floor(y), fx = smoothstep(0, 1, x - i), fy = smoothstep(0, 1, y - j);
  return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
}

/** Pixels painted at a time: two to four milliseconds. */
const STROKE = 12 * PX;
/** Sails being painted: `more`, asked once a frame, paints a little and says whether they are done. Whole they stop the game for
 *  a third of a second. Until they are done `cloth` is clear. */
export interface Painting { cloth: THREE.Texture; more(): boolean }

/** Take the picture apart into cloth, dye and ink, and put it together from others. `keep` answers how much of a pixel is left. */
function repaint(picture: THREE.Texture, dye: Dye, keep: ((x: number, y: number, t: number, loss: number) => number) | null): Painting {
  const cloth = new PaintedTexture(PX, PX);
  cloth.anisotropy = 8; cloth.wrapS = THREE.RepeatWrapping;
  let work: Generator<void, true> | null = null, asked = false, done = false;
  const ask = () => {
    asked = true;
    lendPicture(picture, (lent) => { cloth.ctx?.drawImage(lent, 0, 0, PX, PX); work = strokes(cloth, dye, keep); }).catch(() => { asked = false; }); // and again next frame
  };
  return { cloth, more: () => { if (!asked) ask(); return done ||= work?.next().value === true; } };
}
function* strokes(out: PaintedTexture, dye: Dye, keep: ((x: number, y: number, t: number, loss: number) => number) | null): Generator<void, true> {
  const g = out.ctx;
  if (!g) return true;
  let wet = 0;
  const im = g.getImageData(0, 0, PX, PX), d = im.data;
  for (const [x0, y0, x1, y1, loss] of CLOTHS) for (let y = y0; y < y1; y++) {
    const t = (y - y0) / (y1 - y0);
    if ((wet += x1 - x0) > STROKE) { wet = 0; yield; }
    for (let x = x0; x < x1; x++) {
      const o = (y * PX + x) * 4, r = d[o], top = Math.max(r, d[o + 1], d[o + 2], 1), red = smoothstep(0.2, 0.55, (r - d[o + 1]) / top), dark = clamp01((165 - top) / 80) * (1 - red);
      const cloth = dye.cloth(t, (x - x0) / (x1 - x0)), shade = Math.min(1.08, top / 246), dyed = Math.min(1.15, r / 198);
      for (let k = 0; k < 3; k++) { const v = cloth[k] * shade * (1 - red) + dye.stripe[k] * dyed * red; d[o + k] = v * (1 - dark) + dye.ink[k] * dark; }
      if (keep) d[o + 3] = 255 * keep(x, y, t, loss);
    }
  }
  g.putImageData(im, 0, 0);
  dye.more?.(g);
  out.take(true);
  return true; // one that threw never says so, and she keeps the sails she has
}

const suits = new WeakMap<THREE.Texture, Map<number, Painting>>();
/** The suit of sails `n` (DYES), painted the first time it is worn: null while it is, so ask again each frame. */
export function sailSuit(picture: THREE.Texture, n: number): THREE.Texture | null {
  const dye = DYES[n];
  if (!dye) return picture;
  let mine = suits.get(picture);
  if (!mine) suits.set(picture, mine = new Map());
  let t = mine.get(n);
  if (!t) mine.set(n, t = repaint(picture, dye, null));
  return t.more() ? t.cloth : null;
}

/** A ghost's sails: the same cloth and the same mark, gone the green of deep water, holed, and torn away at the foot. */
export function ghostSails(picture: THREE.Texture): Painting {
  const pale = hex('#d6fff0'), low = hex('#6fe0c2');
  return repaint(picture, { cloth: (t) => mix(pale, low, t), stripe: hex('#5fcfb4'), ink: hex('#0e5a56') }, (x, y, t, loss) => {
    const foot = 0.98 - loss * (0.1 + 0.42 * noise(x / 58, 3) ** 1.4 + 0.12 * noise(x / 13, 7)), n = 0.65 * noise(x / 52, y / 52) + 0.35 * noise(x / 19, y / 19), rip = noise(x / 11, y / 190 + 40);
    const gone = Math.max(smoothstep(foot - 0.02, foot + 0.015, t), smoothstep(0.735, 0.76, n + 0.05 * loss), loss * smoothstep(0.83, 0.87, rip * smoothstep(0.15, 0.6, t) + 0.06));
    return (1 - gone) * (0.94 - 0.3 * t);
  });
}
