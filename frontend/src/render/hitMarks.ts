// hitMarks.ts: what a blow leaves in the air: its number, a word, a ring on the ground. Every one of them on the screen is one mesh with
// one picture, drawn once. Each used to be a React element with a canvas, a texture with nine smaller copies of itself, a
// material and a draw of its own, and in a fight with six monsters they cost as much as the fight.
import * as THREE from 'three';
import { UI } from '../theme/tokens.js';
import { t } from '../i18n/i18n.js';
import { PaintedTexture } from './paintedTexture.ts';
import type { Point, Triple } from '../types/place.ts';

/** What a number is written in, its top and its foot. */
const INK = {
  plain: ['#FFF8E9', '#E3D3B4'], crit: ['#FFE7A6', '#FF7A2E'], perfect: ['#FFFFFF', '#7FE3D2'], wall: ['#FFF0BF', '#F2A93B'], xp: ['#FFE9B5', '#F5A742'], coin: ['#FFF6CF', '#FFC23D'],
  fireball: ['#FFD98A', '#F2542C'], iceball: ['#FFFFFF', '#6CC8F2'], lightning: ['#FFFBDC', '#F5CE3E'], arcane: ['#F3D6FF', '#A95BE8'],
} as const;
type Ink = keyof typeof INK;
const RING: Readonly<Record<string, string>> = { fireball: '#ffaa00', iceball: '#00d2ff', lightning: '#ffff00', arcane: '#d900ff' };
// As they are written: the picture is laid on the scene untouched, and was picked so.
const inks = Object.fromEntries(Object.entries(INK).map(([k, pair]) => [k, pair.map((c) => new THREE.Color().setStyle(c, THREE.LinearSRGBColorSpace))])) as Record<Ink, [THREE.Color, THREE.Color]>;
const rings = Object.fromEntries(Object.entries({ ...RING, physical: '#ffffff' }).map(([k, c]) => [k, new THREE.Color().setStyle(c, THREE.LinearSRGBColorSpace)]));

// The picture: the figures in the first row, the ring after them, and the words under it as they are first said.
const W = 1024, H = 512, ROW = 96, EM = 64;
const FIGURES = '0123456789+!';
interface Cell { x: number; y: number; w: number }
const sheet: { map: PaintedTexture | null; cells: Map<string, Cell>; at: { x: number; y: number }; stale: boolean } = { map: null, cells: new Map(), at: { x: 0, y: ROW }, stale: false };
const picture = () => (sheet.map ??= Object.assign(new PaintedTexture(W, H), { colorSpace: THREE.NoColorSpace }));
const PAD = 8;

function paint(word: string, x: number, y: number): Cell {
  const ctx = picture().ctx!;
  const w = Math.min(W - x, Math.ceil(ctx.measureText(word).width) + PAD * 2), cell = { x, y, w };
  ctx.strokeText(word, x + w / 2, y + ROW / 2);
  ctx.fillText(word, x + w / 2, y + ROW / 2);
  sheet.cells.set(word, cell);
  sheet.stale = true;
  return cell;
}
/** Paints the figures and the ring: at the first mark, when the display face is in. */
function open() {
  const { ctx } = picture();
  if (!ctx) return;
  ctx.font = `700 ${EM}px ${UI.type.family.display}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // The night's own ink round it, not black: over snow and over the dark it stays legible without a comic's outline.
  ctx.lineJoin = 'round';
  ctx.lineWidth = 9;
  ctx.strokeStyle = 'rgb(7 13 18 / 0.9)';
  ctx.fillStyle = '#fff';
  let x = 0;
  for (const f of FIGURES) x += paint(f, x, 0).w;
  ctx.beginPath();
  ctx.arc(W - ROW / 2, ROW / 2, ROW / 2 - 4, 0, Math.PI * 2);
  ctx.save();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#fff';
  ctx.stroke();
  ctx.restore();
}
function cellOf(word: string): Cell {
  const known = sheet.cells.get(word), ctx = picture().ctx;
  if (known || !ctx) return known ?? { x: 0, y: 0, w: EM };
  const w = ctx.measureText(word).width + PAD * 2;
  if (sheet.at.x + w > W) sheet.at = { x: 0, y: sheet.at.y + ROW };
  if (sheet.at.y + ROW > H) { // full, after many languages: the words start again
    ctx.clearRect(0, ROW, W, H - ROW);
    for (const [k, c] of sheet.cells) if (c.y > 0) sheet.cells.delete(k);
    sheet.at = { x: 0, y: ROW };
  }
  const cell = paint(word, sheet.at.x, sheet.at.y);
  sheet.at.x += cell.w;
  return cell;
}
/** The figures one by one and the words whole. */
const split = (text: string) => text.match(/[0-9+!]|[^0-9+!]+/g) ?? [];

type Said = 'number' | 'xp' | 'coin' | 'wall' | 'perfect' | 'counter';
interface Mark {
  said: Said | 'ring'; ink: Ink; type: string; amount: number; big: boolean; at: Triple; of: unknown;
  /** What keeps hurting it, a burn or a storm's crackle: one small number that climbs beside the body. */
  slow: boolean;
  age: number; vx: number; vy: number; vz: number; cells: Cell[]; wide: number;
}
/** The most that hang in the air at once: past it the oldest goes. */
const MOST = 48, GLYPHS = 320, LIFE_S = 1, RING_S = 0.3;
/** Blows on one body this close together are one number: what a player did, and not its sum to work out. */
const SAME_S = 0.09;
/** And how long a slow hurt's number waits for the next of it. */
const SLOW_S = 0.95;
export const marks: Mark[] = [];

const words = (m: Mark) => (m.said === 'perfect' ? t('combat.perfectDodge') : m.said === 'counter' ? t('combat.counter') : m.said === 'wall' ? t('combat.wallHit') : m.said === 'xp' ? t('notice.xp', { n: m.amount })
  : m.said === 'coin' ? `+${m.amount}` : m.big ? `${m.amount}!` : `${m.amount}`);
const inkOf = (said: Said, type: string, big: boolean): Ink => (said === 'number' ? (type in INK ? type as Ink : big ? 'crit' : 'plain') : said === 'counter' ? 'crit' : said);
function write(m: Mark) {
  if (m.said === 'ring') { if (!sheet.cells.size) open(); return; }
  if (!sheet.cells.size) open();
  m.cells = split(words(m)).map(cellOf);
  m.wide = m.cells.reduce((n, c) => n + c.w - PAD * 2, 0);
}

function put(m: Pick<Mark, 'said' | 'at'> & Partial<Mark>) {
  if (marks.length >= MOST) marks.shift();
  const a = (Math.random() - 0.5) * 2, speed = 1 + Math.random() * 2;
  const mark: Mark = { ink: 'plain', type: 'physical', amount: 0, big: false, of: null, slow: false, age: 0, cells: [], wide: 0, vx: Math.sin(a) * speed, vy: 4.5 + Math.random() * 2, vz: Math.cos(a) * speed, ...m };
  write(mark);
  marks.push(mark);
}
/** `amount` off `of`, which stands at `at`. */
export function showNumber(amount: number, at: Triple, { type = 'physical', big = false, slow = false, of = null as unknown } = {}) {
  const last = of === null ? undefined : marks.findLast((m) => m.said === 'number' && m.of === of && m.slow === slow);
  if (last && last.age < (slow ? SLOW_S : SAME_S)) {
    if (slow) { last.age = 0; last.at = at; }
    // The bigger part gives the colour.
    if (amount > last.amount / 2) last.type = type;
    last.amount += amount; last.big ||= big; last.ink = inkOf('number', last.type, last.big);
    write(last);
    return;
  }
  put({ said: 'number', amount, at, type, big, slow, of, ink: inkOf('number', type, big) });
}
export const showWord = (said: Exclude<Said, 'number'>, at: Triple, amount = 0) => put({ said, at, amount, ink: inkOf(said, '', false) });
/** The ring a direct blow leaves at a body's feet. */
export const showRing = (at: Triple, type: string, big: boolean) => put({ said: 'ring', at, type, big });

/** How tall a letter is, metres. */
const emOf = (m: Mark) => (m.said === 'number' || m.said === 'coin' ? (m.big ? 0.85 : m.slow ? 0.36 : 0.5) : m.said === 'xp' ? 0.41 : 0.54);

const _right = new THREE.Vector3(), _up = new THREE.Vector3(), _eye = new THREE.Vector3();
export function makeHitMarks() {
  const geometry = new THREE.BufferGeometry();
  const place = new THREE.BufferAttribute(new Float32Array(GLYPHS * 12), 3), uv = new THREE.BufferAttribute(new Float32Array(GLYPHS * 8), 2), tone = new THREE.BufferAttribute(new Float32Array(GLYPHS * 16), 4);
  geometry.setAttribute('position', place); geometry.setAttribute('uv', uv); geometry.setAttribute('color', tone);
  const index = new Uint16Array(GLYPHS * 6);
  for (let i = 0; i < GLYPHS; i++) index.set([0, 1, 2, 2, 1, 3].map((v) => v + i * 4), i * 6);
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.setDrawRange(0, 0);
  const map = picture();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  mesh.name = 'hit-marks';
  mesh.frustumCulled = false;
  mesh.visible = false;
  let n = 0;
  const quad = (c: Cell, x: number, y: number, z: number, ax: Point, ay: Point, w: number, h: number, top: THREE.Color, foot: THREE.Color, alpha: number) => {
    if (n >= GLYPHS) return;
    for (let k = 0; k < 4; k++) {
      const s = (k & 1) - 0.5, r = k < 2 ? 0.5 : -0.5, i = n * 4 + k, ink = k < 2 ? top : foot;
      place.setXYZ(i, x + ax.x * w * s + ay.x * h * r, y + ax.y * w * s + ay.y * h * r, z + ax.z * w * s + ay.z * h * r);
      uv.setXY(i, (c.x + (k & 1 ? c.w : 0)) / W, 1 - (c.y + (k < 2 ? 0 : ROW)) / H);
      tone.setXYZW(i, ink.r, ink.g, ink.b, alpha);
    }
    n += 1;
  };
  const east = { x: 1, y: 0, z: 0 }, north = { x: 0, y: 0, z: -1 }, ringCell = { x: W - ROW, y: 0, w: ROW };
  return {
    mesh,
    /** One frame of them, `dt` seconds on, turned to `camera`. */
    step(dt: number, camera: THREE.Camera) {
      if (!marks.length) { mesh.visible = false; return; }
      _right.setFromMatrixColumn(camera.matrixWorld, 0); _up.setFromMatrixColumn(camera.matrixWorld, 1); _eye.setFromMatrixPosition(camera.matrixWorld);
      n = 0;
      let kept = 0;
      for (const m of marks) {
        m.age += dt;
        const s = m.age;
        if (s >= (m.said === 'ring' ? RING_S : LIFE_S)) continue;
        marks[kept++] = m;
        const [x0, y0, z0] = m.at;
        if (m.said === 'ring') {
          const k = s / RING_S, d = (0.2 + ((m.big ? 2.5 : 1.2) - 0.2) * k) * 2, c = rings[m.type] ?? rings.physical;
          quad(ringCell, x0, y0, z0, east, north, d, d, c, c, (m.big ? 0.8 : 0.45) * (1 - k));
          continue;
        }
        let x = x0 + m.vx * s, y = y0 + 1.8 + m.vy * s - 6 * s * s, em = emOf(m);
        const z = m.slow ? z0 : z0 + m.vz * s;
        if (m.slow) { x = x0; y = y0 + 2.1 + 0.25 * s; em *= 1 + 0.3 * Math.exp(-s * 14); }
        if (m.big) {
          const shake = 0.09 * Math.exp(-s * 3.8);
          x += Math.sin(s * 75) * shake; y += Math.cos(s * 90) * shake;
          em *= 1 + Math.cos(s * 24) * 0.16 * Math.exp(-s * 2.2);
        }
        // Close up a number would fill the view: it is the same size to the eye from 7 m in.
        em *= Math.max(0.3, Math.min(1, Math.hypot(x - _eye.x, y - _eye.y, z - _eye.z) / 7));
        const px = em / EM, [top, foot] = inks[m.ink];
        let along = -m.wide / 2;
        for (const c of m.cells) {
          const mid = (along + (c.w - PAD * 2) / 2) * px;
          quad(c, x + _right.x * mid, y + _right.y * mid, z + _right.z * mid, _right, _up, c.w * px, ROW * px, top, foot, 1 - s);
          along += c.w - PAD * 2;
        }
      }
      marks.length = kept;
      if (sheet.stale) { sheet.stale = false; map.take(); }
      geometry.setDrawRange(0, n * 6);
      mesh.visible = n > 0;
      for (const [a, size] of [[place, 12], [uv, 8], [tone, 16]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, n * size); a.needsUpdate = true; }
    },
    /** The picture stays: the next world says the same words. */
    dispose() { geometry.dispose(); mesh.material.dispose(); marks.length = 0; },
  };
}
