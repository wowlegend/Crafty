// chart.ts — the parchment: this world's own coast, inked. The sea is read once, a few columns at a time (survey), into a coarse
// grid in the sea's frame (home at the foot of the sheet); what is drawn from it is a coast line, the old engravers' water
// lines round it, and a small picture for each place. The sheet is torn in three, and a piece not won yet is only the
// captain's own scrawl on a paper bag. Drawing takes a 2D context and nothing else.
import { surfaceBlockAt } from '../../world/climate.js';
import { SEA_LEVEL } from '../../world/oceanProfile.js';
import { toLocal, toWorld } from '../sites.js';
import { BLOWS, HOARDS, joined, type MapsStory } from './rules.ts';
import type { Flat, MapsSite } from './places.ts';

/** Metres from the sea's middle to the sheet's edge, and between two soundings. */
const HALF_M = 560, CELL_M = 10;
const N = (2 * HALF_M) / CELL_M + 1;
/** The sheet's side in its own units, whatever size it is shown. */
export const SHEET = 1000;
const INK = '#4a2f1c', FAINT = 'rgba(74,47,28,0.42)', RED = '#b3261e';

export interface Survey { up: Float32Array; done: number; site: MapsSite }
let last: Survey | null = null;
/** This world's soundings, begun if they are not. */
export function surveyOf(site: MapsSite): Survey {
  if (last?.site !== site) last = { up: new Float32Array(N * N), done: 0, site };
  return last;
}
/** Sound the sea for `ms` more milliseconds, or to the end. Whether it is all known. */
export function survey(s: Survey, ms = Infinity): boolean {
  const until = performance.now() + ms;
  while (s.done < N * N) {
    for (let i = 0; i < 24 && s.done < N * N; i++, s.done++) {
      const p = toWorld(s.site, -HALF_M + (s.done % N) * CELL_M, -HALF_M + Math.floor(s.done / N) * CELL_M);
      s.up[s.done] = (surfaceBlockAt(p.x, p.z).groundY as number) + 0.5 - SEA_LEVEL;
    }
    if (performance.now() > until) break;
  }
  return s.done >= N * N;
}

type P = readonly [number, number];
/** A place in the sea's frame on the sheet. */
const px = (x: number) => ((x + HALF_M) / (2 * HALF_M)) * SHEET;
/** A steady hand's small mistakes. */
const slip = (i: number, k: number) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v) - 0.5; };

/** The lines where a field of the grid is `at`, as strokes on the sheet. */
function contour(f: Float32Array, at: number, wobble = 0): number[] {
  const out: number[] = [], u = SHEET / (N - 1);
  const cross = (a: number, b: number) => (at - a) / (b - a);
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
    const a = f[j * N + i], b = f[j * N + i + 1], c = f[(j + 1) * N + i + 1], d = f[(j + 1) * N + i];
    const k = (a > at ? 1 : 0) | (b > at ? 2 : 0) | (c > at ? 4 : 0) | (d > at ? 8 : 0);
    if (k === 0 || k === 15) continue;
    const top: P = [i + cross(a, b), j], right: P = [i + 1, j + cross(b, c)], foot: P = [i + cross(d, c), j + 1], left: P = [i, j + cross(a, d)];
    const put = (p: P, q: P) => { for (const [x, y] of [p, q]) out.push((x + wobble * slip(Math.round(x * 9), Math.round(y * 9))) * u, (y + wobble * slip(Math.round(y * 9), Math.round(x * 9))) * u); };
    switch (k) {
      case 1: case 14: put(left, top); break;
      case 2: case 13: put(top, right); break;
      case 3: case 12: put(left, right); break;
      case 4: case 11: put(right, foot); break;
      case 6: case 9: put(top, foot); break;
      case 7: case 8: put(left, foot); break;
      case 5: put(left, top); put(right, foot); break;
      default: put(top, right); put(left, foot);
    }
  }
  return out;
}

/** Cells from the nearest land, over the water. */
function offshore(up: Float32Array): Float32Array {
  const d = new Float32Array(N * N);
  for (let i = 0; i < d.length; i++) d[i] = up[i] > 0 ? 0 : 99;
  const relax = (i: number, j: number, steps: readonly (readonly [number, number, number])[]) => {
    const at = j * N + i;
    for (const [dx, dy, w] of steps) { const x = i + dx, y = j + dy; if (x >= 0 && y >= 0 && x < N && y < N) d[at] = Math.min(d[at], d[y * N + x] + w); }
  };
  const back = [[-1, 0, 1], [0, -1, 1], [-1, -1, 1.414], [1, -1, 1.414]] as const, on = [[1, 0, 1], [0, 1, 1], [1, 1, 1.414], [-1, 1, 1.414]] as const;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) relax(i, j, back);
  for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) relax(i, j, on);
  return d;
}

type Ctx = CanvasRenderingContext2D;
const strokes = (c: Ctx, list: number[]) => { c.beginPath(); for (let i = 0; i < list.length; i += 4) { c.moveTo(list[i], list[i + 1]); c.lineTo(list[i + 2], list[i + 3]); } c.stroke(); };
const path = (c: Ctx, points: readonly P[], close = false) => { c.beginPath(); points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); if (close) c.closePath(); };

// ---- The small pictures, each about its own middle, some fifty across -------------------------------------------------------

const PICTURES: Record<string, (c: Ctx) => void> = {
  wreck(c) {
    path(c, [[-30, 6], [-20, 20], [16, 22], [30, 2], [18, 6], [-22, 0]], true); c.fill(); c.stroke();
    path(c, [[-14, 3], [-26, -26]]); c.stroke(); path(c, [[6, 5], [14, -30], [24, -12]]); c.stroke();
    path(c, [[14, -28], [30, -20], [20, -8], [10, -12]], true); c.stroke();
    for (const x of [-12, -2, 8]) { path(c, [[x, 9], [x + 3, 17]]); c.stroke(); }
  },
  skull(c) {
    c.beginPath(); c.arc(0, -6, 24, Math.PI * 0.86, Math.PI * 2.14); c.lineTo(13, 14); c.lineTo(12, 25); c.lineTo(-12, 25); c.lineTo(-13, 14); c.closePath(); c.fill(); c.stroke();
    c.save(); c.fillStyle = INK;
    for (const x of [-10, 10]) { c.beginPath(); c.ellipse(x, -3, 7, 8, x * 0.02, 0, 7); c.fill(); }
    path(c, [[0, 4], [-4, 12], [4, 12]], true); c.fill(); c.restore();
    for (const x of [-6, 0, 6]) { path(c, [[x, 17], [x, 25]]); c.stroke(); }
  },
  reef(c) {
    path(c, [[-28, 10], [-20, 22], [18, 22], [30, 8], [16, 10], [-18, 10]], true); c.fill(); c.stroke();
    path(c, [[0, 10], [0, -30]]); c.stroke();
    c.beginPath(); c.moveTo(3, -27); c.quadraticCurveTo(26, -14, 4, 5); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(-3, -22); c.quadraticCurveTo(-20, -8, -4, 5); c.closePath(); c.fill(); c.stroke();
    for (const [x, y] of [[-36, -6], [34, -20], [-30, -26]]) { c.beginPath(); c.arc(x, y, 5, 0.4, 5); c.stroke(); }
  },
  sleeper(c) {
    c.beginPath(); c.moveTo(-36, 16); c.bezierCurveTo(-26, -22, 24, -24, 36, 16); c.closePath(); c.fill(); c.stroke();
    for (const x of [-20, -7, 7, 20]) { c.beginPath(); c.moveTo(x * 0.5, -11); c.quadraticCurveTo(x, 0, x * 1.25, 15); c.stroke(); }
    c.save(); c.fillStyle = INK; c.font = 'italic 700 20px Georgia, serif'; c.fillText('z', 32, -10); c.font = 'italic 700 27px Georgia, serif'; c.fillText('Z', 43, -24); c.restore();
  },
  cove(c) {
    path(c, [[-20, 14], [-20, -4], [20, -4], [20, 14]], true); c.fill(); c.stroke();
    path(c, [[-26, -3], [0, -26], [26, -3]], true); c.fill(); c.stroke();
    path(c, [[-5, 14], [-5, 3], [5, 3], [5, 14]]); c.stroke();
    path(c, [[12, -15], [12, -27], [18, -27], [18, -9]]); c.stroke();
  },
};
/** A palm, a little sea and a beast, for the empty places. */
const palm = (c: Ctx, x: number, y: number, k: number) => {
  c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 5 * k, y - 10 * k, x + 2 * k, y - 20 * k); c.stroke();
  for (const [dx, dy] of [[-12, 2], [-8, -6], [3, -9], [12, -4], [12, 4]]) { c.beginPath(); c.moveTo(x + 2 * k, y - 20 * k); c.quadraticCurveTo(x + (2 + dx * 0.6) * k, y - (22 - dy * 0.2) * k, x + (2 + dx) * k, y + (-18 + dy) * k); c.stroke(); }
};
const beast = (c: Ctx, x: number, y: number) => {
  c.save(); c.translate(x, y);
  for (const [at, r] of [[0, 17], [36, 14], [66, 10]]) { c.beginPath(); c.arc(at, 0, r, Math.PI, 0); c.stroke(); c.beginPath(); c.arc(at, 0, r - 7, Math.PI, 0); c.stroke(); }
  path(c, [[-17, 0], [-26, -26], [-46, -34], [-50, -26], [-36, -20], [-34, 0]]); c.stroke();
  c.beginPath(); c.arc(-38, -28, 1.8, 0, 7); c.stroke(); path(c, [[76, 0], [92, -16], [90, 0]]); c.stroke();
  for (const dx of [-52, -24, 20, 52, 84]) { c.beginPath(); c.arc(dx, 6, 7, 0.2, Math.PI - 0.2); c.stroke(); }
  c.restore();
};

/** A compass rose, its north where the world's is. */
function rose(c: Ctx, x: number, y: number, r: number, north: number) {
  c.save(); c.translate(x, y);
  for (const k of [r, r * 0.92]) { c.beginPath(); c.arc(0, 0, k, 0, 7); c.stroke(); }
  c.rotate(north);
  for (let i = 0; i < 8; i++) {
    const long = i % 2 ? r * 0.62 : r * 1.12;
    c.save(); c.rotate((i * Math.PI) / 4);
    path(c, [[0, -long], [r * 0.14, -r * 0.14], [0, 0]], true); c.fillStyle = i === 0 ? RED : INK; c.fill(); c.stroke();
    path(c, [[0, -long], [-r * 0.14, -r * 0.14], [0, 0]], true); c.fillStyle = '#f0dcae'; c.fill(); c.stroke();
    c.restore();
  }
  c.fillStyle = INK; c.font = `700 ${r * 0.42}px Georgia, serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.translate(0, -r * 1.36); c.rotate(-north); c.fillText('N', 0, 0);
  c.restore();
}

// ---- The tears ---------------------------------------------------------------------------------------------------------------

/** Where the three pieces meet, and the bearing of each tear from there: between the reef and the wreck, the wreck and the skull, the
 *  skull and the reef. */
const HEART: P = [486, 508];
const TEARS = [Math.PI * 1.02, Math.PI * 0.47, -Math.PI * 0.5 + 0.1];
/** A tear from the heart to past the sheet's edge, the same from both sides. */
function tear(k: number): P[] {
  const a = TEARS[k], c = Math.cos(a), s = Math.sin(a), out: P[] = [HEART];
  for (let i = 1; i <= 30; i++) { const d = i * 25, w = 13 * slip(i, k + 1) + 7 * slip(i * 3, k + 4) + 22 * Math.sin(i * 0.31 + k * 2); out.push([HEART[0] + c * d - s * w, HEART[1] + s * d + c * w]); }
  return out;
}
/** A piece's outline: 0 the wreck's (home and the west), 1 the skull's (the east), 2 the ghost ship's (the north-west). */
function piece(k: 0 | 1 | 2): P[] {
  const from = k === 0 ? 1 : k === 1 ? 2 : 0, to = k === 0 ? 0 : k === 1 ? 1 : 2, F = 1400;
  // Round the outside, corner by corner, from the end of one tear to the end of the other.
  const round: Record<number, P[]> = { 0: [[SHEET / 2, F], [-F + SHEET, F], [-F + SHEET, SHEET / 2]], 1: [[SHEET / 2, SHEET - F], [F, SHEET - F], [F, F], [SHEET / 2, F]], 2: [[-F + SHEET, SHEET / 2], [SHEET - F, SHEET - F], [SHEET / 2, SHEET - F]] };
  return [...tear(from), ...round[k], ...tear(to).reverse()];
}
/** The sheet's own worn edge. */
const deckle = (() => {
  const out: P[] = [], m = 16, at = (i: number, k: number) => m + 9 * slip(i, k) + 5 * Math.sin(i * 0.7 + k);
  for (let i = 0; i <= 40; i++) out.push([m + (i / 40) * (SHEET - 2 * m), at(i, 1)]);
  for (let i = 0; i <= 40; i++) out.push([SHEET - at(i, 2), m + (i / 40) * (SHEET - 2 * m)]);
  for (let i = 40; i >= 0; i--) out.push([m + (i / 40) * (SHEET - 2 * m), SHEET - at(i, 3)]);
  for (let i = 40; i >= 0; i--) out.push([at(i, 4), m + (i / 40) * (SHEET - 2 * m)]);
  return out;
})();

export interface Labels { cove: string; wreck: string; skull: string; reef: string; sleeper: string; you: string }
export interface Shown { story: MapsStory; labels: Labels; ship: (Flat & { yaw: number }) | null; me: Flat | null; /** The friends to draw on it, each by its own hand (ui/friendMarks.ts), and which of them are off the paper. */ mates?: readonly { at: Flat; draw(x: number, y: number, off: number | null): void }[] }

const MARKS = ['wreck', 'skull', 'reef', 'sleeper'] as const;
const LIFT: Record<string, number> = { wreck: 4, skull: -6, reef: 0, sleeper: -2 };

/** The whole parchment, as if it had never been torn, drawn once for a world and a tongue. */
export function drawSheet(c: Ctx, s: Survey, labels: Labels) {
  const paper = c.createRadialGradient(SHEET * 0.46, SHEET * 0.42, 120, SHEET / 2, SHEET / 2, SHEET * 0.76);
  paper.addColorStop(0, '#f7e8c0'); paper.addColorStop(0.62, '#edd6a0'); paper.addColorStop(1, '#cfa765');
  c.fillStyle = paper; c.fillRect(0, 0, SHEET, SHEET);
  // Years of tea, thumbs and sea water.
  for (let i = 0; i < 26; i++) {
    const x = (slip(i, 1) + 0.5) * SHEET, y = (slip(i, 2) + 0.5) * SHEET, r = 30 + (slip(i, 3) + 0.5) * 120, g = c.createRadialGradient(x, y, r * 0.2, x, y, r);
    g.addColorStop(0, `rgba(150,98,40,${0.05 + 0.05 * (slip(i, 4) + 0.5)})`); g.addColorStop(1, 'rgba(150,98,40,0)');
    c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  c.strokeStyle = 'rgba(120,78,34,0.16)'; c.lineWidth = 2;
  for (const v of [SHEET / 3, (2 * SHEET) / 3]) { path(c, [[v, 0], [v + 3, SHEET]]); c.stroke(); path(c, [[0, v], [SHEET, v - 4]]); c.stroke(); }

  // Rhumb lines from the rose, as a pilot's chart has.
  const R: P = [858, 846];
  c.strokeStyle = 'rgba(74,47,28,0.13)'; c.lineWidth = 1.2;
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; path(c, [R, [R[0] + Math.cos(a) * 1500, R[1] + Math.sin(a) * 1500]]); c.stroke(); }

  const d = offshore(s.up), u = SHEET / (N - 1);
  // The land, a wash of ochre, darker where it climbs: a dot to a sounding, spread smooth.
  const wash = document.createElement('canvas');
  wash.width = wash.height = N;
  const w = wash.getContext('2d')!, dots = w.createImageData(N, N);
  for (let i = 0; i < N * N; i++) {
    const h = s.up[i], k = Math.max(0, Math.min(1, h / 34));
    dots.data.set([198 - 40 * k, 154 - 46 * k, 86 - 36 * k, h > 0 ? 92 + 62 * k : 0], i * 4);
  }
  w.putImageData(dots, 0, 0);
  c.imageSmoothingEnabled = true;
  c.drawImage(wash, -u / 2, -u / 2, N * u, N * u);
  c.lineCap = c.lineJoin = 'round';
  for (const [at, alpha, wide] of [[0.9, 0.5, 1.5], [1.9, 0.34, 1.3], [3.1, 0.22, 1.2], [4.6, 0.13, 1.1]]) { c.strokeStyle = `rgba(58,86,92,${alpha})`; c.lineWidth = wide; strokes(c, contour(d, at, 0.12)); }
  c.strokeStyle = INK; c.lineWidth = 3; strokes(c, contour(s.up, 0, 0.16));
  // Hills behind the shore: little humps where the ground is high.
  c.lineWidth = 1.8;
  for (let j = 3; j < N - 3; j += 5) for (let i = 3; i < N - 3; i += 5) {
    const h = s.up[j * N + i], x = (i + 2 * slip(i, j)) * u, y = (j + 2 * slip(j, i)) * u;
    if (d[j * N + i] > 0 || h < 9 || s.site.islands.some((w) => { const p = toLocal(s.site, w.x, w.z); return Math.hypot(px(p.x) - x, px(p.z) - y) < 90; })) continue;
    if (h > 26) { c.strokeStyle = 'rgba(74,47,28,0.6)'; path(c, [[x - 13, y + 7], [x - 2, y - 13], [x + 12, y + 7]]); c.stroke(); path(c, [[x + 1, y - 7], [x + 4, y + 5]]); c.stroke(); } else { c.strokeStyle = 'rgba(74,47,28,0.45)'; palm(c, x, y + 8, 0.75); }
  }
  c.strokeStyle = FAINT; c.lineWidth = 2; beast(c, 640, 420); beast(c, 300, 800);
  c.strokeStyle = INK; c.lineWidth = 2; rose(c, R[0], R[1], 54, s.site.turn * (Math.PI / 2));

  const write = (text: string, x: number, y: number, size = 27) => {
    c.font = `italic 700 ${size}px Georgia, "Songti SC", "Noto Serif CJK SC", serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 6; c.strokeStyle = 'rgba(243,225,180,0.85)'; c.strokeText(text, x, y); c.fillStyle = INK; c.fillText(text, x, y);
  };
  for (const id of MARKS) {
    const isle = s.site.islands.find((i) => i.id === id)!, p = toLocal(s.site, isle.x, isle.z), x = px(p.x), y = px(p.z) + LIFT[id];
    c.save(); c.translate(x, y); c.scale(1.12, 1.12); c.fillStyle = '#f4e2b4'; c.strokeStyle = INK; c.lineWidth = 2.6; PICTURES[id](c); c.restore();
    write(labels[id], x, y + (id === 'reef' ? -76 : id === 'sleeper' ? 62 : 58));
  }
  const home = toLocal(s.site, s.site.cove.x, s.site.cove.z);
  c.save(); c.translate(px(home.x) - 46, px(home.z) + 12); c.fillStyle = '#f4e2b4'; c.strokeStyle = INK; c.lineWidth = 2.6; PICTURES.cove(c); c.restore();
  write(labels.cove, px(home.x) + 26, px(home.z) + 28, 25);
}

/** What the captain drew on a paper bag: the three marks, and his ship going to them. */
function scrawl(c: Ctx, s: Survey, story: MapsStory) {
  c.fillStyle = '#d9cbb0'; c.fillRect(0, 0, SHEET, SHEET);
  c.strokeStyle = 'rgba(90,80,64,0.13)'; c.lineWidth = 2;
  for (let i = 0; i < 40; i++) { path(c, [[0, i * 26 + 8 * slip(i, 9)], [SHEET, i * 26 + 8 * slip(i, 10)]]); c.stroke(); }
  c.lineCap = 'round'; c.strokeStyle = '#5a5148'; c.fillStyle = '#5a5148'; c.lineWidth = 6;
  const home = toLocal(s.site, s.site.cove.x, s.site.cove.z), hx = px(home.x), hy = px(home.z) - 24;
  (['wreck', 'skull', 'reef'] as const).forEach((id, i) => {
    const isle = s.site.islands.find((w) => w.id === id)!, p = toLocal(s.site, isle.x, isle.z), x = px(p.x), y = px(p.z);
    c.save(); c.setLineDash([16, 18]); c.lineWidth = 5; c.beginPath(); c.moveTo(hx, hy); c.quadraticCurveTo(hx + (x - hx) * 0.2, y + 40, x, y); c.stroke(); c.restore();
    c.fillStyle = '#d9cbb0'; c.beginPath(); for (let k = 0; k <= 26; k++) { const a = (k / 24) * Math.PI * 2, r = 47 + 9 * slip(k, i + 20); if (k) c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); else c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } c.fill(); c.stroke();
    c.save(); c.translate(x, y); c.fillStyle = '#d9cbb0'; c.lineWidth = 4; PICTURES[id](c); c.restore();
  });
  c.font = 'italic 700 74px Georgia, serif'; c.textAlign = 'center'; c.fillStyle = 'rgba(90,81,72,0.5)';
  if (!joined(story)) { const p = toLocal(s.site, s.site.islands[3].x, s.site.islands[3].z); c.fillText('? ? ?', px(p.x), px(p.z) + 20); }
}

/** The paper, from a whole `sheet` (drawSheet): the pieces won, each moved `apart` units out from the others as they come together, over
 *  the captain's scrawl. Together they lie still, and one painting of them lasts. */
export function drawPaper(c: Ctx, sheet: CanvasImageSource, s: Survey, story: MapsStory, apart = 0) {
  c.clearRect(0, 0, SHEET, SHEET);
  const won = [story.m1, story.m2, story.m3], whole = joined(story);
  c.save();
  if (!whole) { c.save(); path(c, deckle, true); c.clip(); scrawl(c, s, story); c.restore(); }
  ([0, 1, 2] as const).forEach((k) => {
    if (!won[k]) return;
    const a = k === 0 ? 2.4 : k === 1 ? 0.15 : -2.3;
    c.save(); c.translate(Math.cos(a) * apart, Math.sin(a) * apart);
    // Its shadow, then the piece, then the pale fibres of the torn edge.
    const edge = new Path2D(), rim = new Path2D();
    piece(k).forEach(([x, y], i) => (i ? edge.lineTo(x, y) : edge.moveTo(x, y))); edge.closePath();
    deckle.forEach(([x, y], i) => (i ? rim.lineTo(x, y) : rim.moveTo(x, y))); rim.closePath();
    c.clip(rim);
    if (!whole || apart > 1) { c.save(); c.shadowColor = 'rgba(40,20,5,0.75)'; c.shadowBlur = 26; c.shadowOffsetY = 7; c.fillStyle = '#e8cf98'; c.fill(edge); c.restore(); }
    c.save(); c.clip(edge); c.drawImage(sheet, 0, 0, SHEET, SHEET); c.restore();
    c.strokeStyle = whole && apart < 1 ? 'rgba(255,248,224,0.6)' : '#fff3d2'; c.lineWidth = whole && apart < 1 ? 3 : 8; c.stroke(edge);
    if (whole && apart < 1) { c.strokeStyle = 'rgba(94,58,26,0.5)'; c.lineWidth = 1.4; c.stroke(edge); }
    c.restore();
  });
  c.restore();
}

/** What is on it today, `t` seconds after it was opened. */
export function drawMarks(c: Ctx, s: Survey, { story, ship, me, labels, mates = [] }: Shown, t = 0) {
  const whole = joined(story);
  const spot = (p: Flat): P => { const l = toLocal(s.site, p.x, p.z); return [px(l.x), px(l.z)]; };
  c.lineCap = 'round';
  // What is behind the player is crossed off.
  if (story.ghost >= BLOWS && story.m3) { const [x, y] = spot(s.site.islands.find((i) => i.id === 'reef')!); c.strokeStyle = 'rgba(179,38,30,0.75)'; c.lineWidth = 5; path(c, [[x - 34, y + 18], [x + 34, y - 26]]); c.stroke(); }
  if (whole && !story.done) {
    const [x, y] = spot(s.site.islands.find((i) => i.id === 'sleeper')!.spots.treasure), k = 1 + 0.07 * Math.sin(t * 4);
    const home = spot(s.site.cove.berth);
    c.strokeStyle = RED; c.save(); c.setLineDash([12, 14]); c.lineDashOffset = -t * 16; c.lineWidth = 5; c.beginPath(); c.moveTo(home[0], home[1] - 14); c.bezierCurveTo(home[0] + 70, 660, x - 120, 420, x, y + 46); c.stroke(); c.restore();
    c.save(); c.translate(x, y - 4); c.scale(k, k); c.lineWidth = 13; path(c, [[-23, -23], [23, 23]]); c.stroke(); path(c, [[23, -23], [-23, 23]]); c.stroke(); c.restore();
  }
  if (story.done) for (let i = 0; i < HOARDS; i++) {
    const [x, y] = spot(s.site.islands.find((w) => w.id === `secret${i + 1}`)!.spots.hoard), found = story.hoards & (1 << i);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 50px Georgia, serif'; c.lineWidth = 9; c.strokeStyle = '#f7e8c0';
    c.strokeText(found ? '\u2713' : '?', x, y - 34); c.fillStyle = found ? '#3f7a4a' : RED; c.fillText(found ? '\u2713' : '?', x, y - 34);
  }
  if (ship) {
    const [x, y] = spot(ship);
    c.save(); c.translate(x, y); c.rotate(-(ship.yaw - (s.site.turn * Math.PI) / 2));
    c.fillStyle = '#c8452f'; c.strokeStyle = '#fff3d2'; c.lineWidth = 5; c.beginPath(); c.moveTo(0, -23); c.bezierCurveTo(15, -8, 12, 12, 8, 18); c.lineTo(-8, 18); c.bezierCurveTo(-12, 12, -15, -8, 0, -23); c.closePath(); c.stroke(); c.fill();
    c.fillStyle = '#fff3d2'; c.beginPath(); c.ellipse(0, 0, 9, 4, 0, 0, 7); c.fill(); c.restore();
  }
  // Friends too, whoever is past the paper's edge held there.
  for (const { at, draw } of mates) {
    const [x, y] = spot(at), edge = 46, on = x > edge && y > edge && x < SHEET - edge && y < SHEET - edge;
    draw(Math.max(edge, Math.min(SHEET - edge, x)), Math.max(edge, Math.min(SHEET - edge, y)), on ? null : Math.atan2(y - SHEET / 2, x - SHEET / 2));
  }
  if (me && (!ship || Math.hypot(me.x - ship.x, me.z - ship.z) > 26)) {
    const [x, y] = spot(me);
    if (x > 20 && y > 20 && x < SHEET - 20 && y < SHEET - 20) {
      c.fillStyle = '#1f6fb2'; c.strokeStyle = '#fff3d2'; c.lineWidth = 4; c.beginPath(); c.arc(x, y, 9, 0, 7); c.stroke(); c.fill();
      c.font = 'italic 700 22px Georgia, "Songti SC", serif'; c.textAlign = 'center'; c.lineWidth = 5; c.strokeText(labels.you, x, y - 24); c.fillText(labels.you, x, y - 24);
    }
  }
}
