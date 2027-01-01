// numbers.ts: what a blow took, beside the body it was taken from. One number stands for one body: quick blows run it up, a great one takes its
// place, and it stands at the body's side, where it covers no face, no name and no other number. It is laid out on the screen, in pixels, so it is
// as large to read on a phone as on a desk. All of them are one draw with one picture.
import * as THREE from 'three';
import { UI } from '../theme/tokens.js';
import { t } from '../i18n/i18n.js';
import { mobsQuery } from '../ecs/world.ts';
import { playerPoint } from '../game/playerPoint.ts';
import { PaintedTexture } from '../render/paintedTexture.ts';
import type { Point } from '../types/place.ts';
import { fightLook } from './fightView.ts';

/** What a number is written in, its top and its foot. */
const INK = {
  plain: ['#FFF8E9', '#DCCBA9'], big: ['#FFF0B8', '#FF7A2E'], perfect: ['#FFFFFF', '#7FE3D2'], counter: ['#FFE7A6', '#FFB04A'], cracked: ['#FFF6E2', '#CDB48A'], down: ['#FFF0B8', '#FF9A3E'], soon: ['#FFE3D0', '#FF8A6A'], late: ['#FFE3D0', '#FF8A6A'],
  fireball: ['#FFD98A', '#F2542C'], iceball: ['#FFFFFF', '#6CC8F2'], lightning: ['#FFFFFF', '#A9C0FF'], arcane: ['#F3D6FF', '#A95BE8'],
} as const;
type Ink = keyof typeof INK;
// As they are written: the picture is laid on the scene untouched, and was picked so.
const inks = Object.fromEntries(Object.entries(INK).map(([k, pair]) => [k, pair.map((c) => new THREE.Color().setStyle(c, THREE.LinearSRGBColorSpace))])) as unknown as Record<Ink, readonly [THREE.Color, THREE.Color]>;

// The picture: the figures in its first row, and under them the words as they are first said.
const W = 1024, H = 512, ROW = 168, EM = 124, PAD = 12;
interface Cell { x: number; y: number; w: number }
const FIGURES = Array.from('0123456789');
const sheet = { map: null as PaintedTexture | null, figures: [] as Cell[], words: new Map<string, Cell>(), at: { x: 0, y: ROW }, stale: false };
const picture = () => (sheet.map ??= Object.assign(new PaintedTexture(W, H), { colorSpace: THREE.NoColorSpace }));
function paint(word: string, x: number, y: number): Cell {
  const ctx = picture().ctx!, w = Math.min(W - x, Math.ceil(ctx.measureText(word).width) + PAD * 2);
  ctx.strokeText(word, x + w / 2, y + ROW / 2, w - PAD);
  ctx.fillText(word, x + w / 2, y + ROW / 2, w - PAD);
  sheet.stale = true;
  return { x, y, w };
}
/** Paints the figures: at the first blow, when the display face is in. */
function open() {
  const { ctx } = picture();
  if (!ctx || sheet.figures.length) return;
  ctx.font = `700 ${EM}px ${UI.type.family.display}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // The night's own ink round it, not black: over snow and over the dark it stays legible without a comic's outline.
  ctx.lineJoin = 'round';
  ctx.lineWidth = 15;
  ctx.strokeStyle = 'rgb(7 13 18 / 0.88)';
  ctx.fillStyle = '#fff';
  let x = 0;
  for (const f of FIGURES) { const c = paint(f, x, 0); sheet.figures.push(c); x += c.w; }
}
function cellOf(word: string): Cell | null {
  const known = sheet.words.get(word), { ctx } = picture();
  if (known || !ctx) return known ?? null;
  const w = Math.min(W, ctx.measureText(word).width + PAD * 2);
  if (sheet.at.x + w > W) sheet.at = { x: 0, y: sheet.at.y + ROW };
  if (sheet.at.y + ROW > H) { ctx.clearRect(0, ROW, W, H - ROW); sheet.words.clear(); sheet.at = { x: 0, y: ROW }; } // full, after two languages: the words start again
  const cell = paint(word, sheet.at.x, sheet.at.y);
  sheet.at.x += cell.w;
  sheet.words.set(word, cell);
  return cell;
}

/** Whoever it is taken from: a monster, or a place where nobody stands any more. */
interface Body { position: Point; bodyTop?: number }
export type Said = 'counter' | 'perfect' | 'cracked' | 'down' | 'soon' | 'late';
interface Mark {
  of: Body; type: string; amount: number; /** What it reads now, on its way up to `amount`. */ shown: number;
  big: boolean; /** What goes on hurting, and what others do: small, and by itself. */ small: boolean; /** A word, by itself or over its number. */ said: Said | null;
  age: number; /** Since the last blow in it. */ since: number; /** How hard that one was struck, 1 and dying. */ heat: number;
  /** Which of PLACES it stands in, or -1 before it has one, where that is now in pixels off the body, and when it last looked round. */
  place: number; x: number; y: number; looked: number;
  /** Where the body was seen last: it may be gone before its number. */
  at: THREE.Vector3; w: number; h: number; sx: number; sy: number;
}
/** The most at once: past it the oldest goes. */
const MOST = 24, GLYPHS = MOST * 7;
/** A blow on the same body within so long of the last is told in the same number. */
const RUN_S = 0.55, SMALL_RUN_S = 1.05;
const HOLD_S = 0.62, FADE_S = 0.28;
export const marks: Mark[] = [];

function mark(of: Body, m: Partial<Mark>): Mark {
  if (marks.length >= MOST) marks.shift();
  const made: Mark = { of, type: 'physical', amount: 0, shown: 0, big: false, small: false, said: null, age: 0, since: 0, heat: 1, place: -1, x: 0, y: 0, looked: 0, at: new THREE.Vector3().copy(of.position), w: 0, h: 0, sx: 0, sy: 0, ...m };
  marks.push(made);
  return made;
}
/** `amount` off `of`. A `big` one is the blow of the moment; a `small` one goes on by itself or is somebody else's. */
export function showNumber(of: Body, amount: number, { type = 'physical', big = false, small = false } = {}) {
  if (!(amount >= 0.5)) return;
  const last = marks.findLast((m) => m.of === of && m.small === small && m.amount > 0 && m.since < (small ? SMALL_RUN_S : RUN_S));
  if (last && !(big && !last.big)) {
    if (amount > last.amount / 2) last.type = type; // the greater part gives the colour
    last.amount += amount; last.since = 0; last.heat = Math.min(1, last.heat * 0.4 + 0.75);
    return;
  }
  // The word said of this very blow stands over it.
  const word = marks.findIndex((m) => m.of === of && m.amount === 0 && m.age === 0), said = word < 0 ? null : marks.splice(word, 1)[0].said;
  const now = mark(of, { type, amount, shown: amount, big, small, said });
  // A great blow takes the place of what came before it, or two numbers would stand for one body.
  if (last) { last.since = HOLD_S + FADE_S * 0.4; Object.assign(now, { place: last.place, x: last.x, y: last.y }); }
}
export const showWord = (of: Body, said: Said) => { mark(of, { said }); };

const SAYS = { perfect: 'combat.perfectDodge', cracked: 'combat.cracked', down: 'combat.down', counter: 'combat.counter', soon: 'combat.soon', late: 'combat.late' } as const;
const wordOf = (said: Said) => t(SAYS[said]);
const inkOf = (m: Mark): Ink => (m.type in INK ? m.type as Ink : m.big ? 'big' : 'plain');

// Where a number may stand about a body, the first liked best: out to the side at the chest, lower, over the shoulder, on the other side, and over the name.
// x in half widths of the body (then half its own), y in heights of the body from its middle.
const PLACES = [[1, 0.12], [1, -0.28], [1, 0.42], [-1, 0.12], [-1, -0.28], [-1, 0.42], [0, 1.02], [0, -0.75]] as const;
/** What a number keeps clear of: heads with their names and bars, the hero, the sights, and the other numbers. Four numbers each: middle and half sizes. */
const zones = new Float32Array(64 * 4);

const _right = new THREE.Vector3(), _up = new THREE.Vector3(), _on = new THREE.Vector3(), _v = new THREE.Vector3();
const ease = (from: number, to: number, k: number) => from + (to - from) * k;

export function makeNumbers() {
  const geometry = new THREE.BufferGeometry();
  const place = new THREE.BufferAttribute(new Float32Array(GLYPHS * 12), 3), uv = new THREE.BufferAttribute(new Float32Array(GLYPHS * 8), 2), tone = new THREE.BufferAttribute(new Float32Array(GLYPHS * 16), 4);
  geometry.setAttribute('position', place); geometry.setAttribute('uv', uv); geometry.setAttribute('color', tone);
  const index = new Uint16Array(GLYPHS * 6);
  for (let i = 0; i < GLYPHS; i++) index.set([0, 1, 2, 2, 1, 3].map((v) => v + i * 4), i * 6);
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.setDrawRange(0, 0);
  const map = picture();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, depthTest: false, depthWrite: false, fog: false, side: THREE.DoubleSide }));
  mesh.name = 'hit-numbers';
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = 30;
  mesh.visible = false;
  let glyphs = 0, taken = 0, half = 1, focal = 1, wide = 1;
  /** Where a place is on the screen, in pixels from its middle, and how many pixels a metre is there; x off the screen behind the eye. */
  const seen = (x: number, y: number, z: number) => {
    _v.set(x, y, z).applyMatrix4(_view);
    const away = -_v.z;
    return away < 0.35 ? _on.set(1e6, 0, 0) : _on.set((_v.x / away) * focal, (_v.y / away) * focal, focal / away);
  };
  const keep = (x: number, y: number, w: number, h: number) => { if (taken < 64) { zones.set([x, y, w, h], taken * 4); taken++; } };
  /** How much of a box is over what it should keep clear of. */
  const covers = (x: number, y: number, w: number, h: number) => {
    let sum = 0;
    for (let i = 0; i < taken; i++) {
      const o = i * 4, ox = Math.min(x + w, zones[o] + zones[o + 2]) - Math.max(x - w, zones[o] - zones[o + 2]), oy = Math.min(y + h, zones[o + 1] + zones[o + 3]) - Math.max(y - h, zones[o + 1] - zones[o + 3]);
      if (ox > 0 && oy > 0) sum += ox * oy;
    }
    return sum / (w * h * 4);
  };
  const _view = new THREE.Matrix4();
  function look() {
    taken = 0;
    for (const e of mobsQuery.entities) {
      if (e.dyingUntil) continue;
      const top = e.bodyTop ?? 1.6, p = seen(e.position.x, e.position.y + top, e.position.z);
      if (Math.abs(p.x) > wide * 1.2 || p.z < 12) continue;
      keep(p.x, p.y + 0.05 * p.z, Math.max(0.3 * p.z, 34), Math.max(0.34 * p.z, 22));
    }
    const me = fightLook.out > 0.5 ? playerPoint(null) : null;
    if (me) { const p = seen(me.x, me.y - 0.5, me.z); if (p.x < 1e5) keep(p.x, p.y, 0.4 * p.z, 0.95 * p.z); }
    keep(0, half * 0.86, wide * 0.36, half * 0.14); // the name of the one aimed at
  }
  /** Moves a mark to the best place about its body, or leaves it where it is when that is as good. */
  function settle(m: Mark, bx: number, by: number, bw: number, bh: number) {
    const side = bx >= 0 ? 1 : -1;
    let best = 0, least = Infinity;
    for (let i = 0; i < PLACES.length; i++) {
      const x = bx + PLACES[i][0] * side * (bw + m.w + 6), y = by + PLACES[i][1] * bh;
      const out = Math.max(0, Math.abs(x) + m.w - wide * 0.97) / m.w + Math.max(0, Math.abs(y) + m.h - half * 0.95) / m.h;
      const cost = covers(x, y, m.w, m.h) * 3 + out * 2 + i * 0.12 - (i === m.place ? 0.5 : 0);
      if (cost < least) { least = cost; best = i; }
    }
    m.place = best;
  }
  const glyph = (c: Cell, x: number, y: number, k: number, d: number, top: THREE.Color, foot: THREE.Color, white: number, alpha: number) => {
    if (glyphs >= GLYPHS) return;
    const w = c.w * k * d, h = ROW * k * d, o = glyphs * 4;
    // The middle of the letter, `d` metres to a pixel at the depth its body stands.
    _v.copy(_on).addScaledVector(_right, x * d).addScaledVector(_up, y * d);
    for (let i = 0; i < 4; i++) {
      const s = (i & 1) - 0.5, r = i < 2 ? 0.5 : -0.5, ink = i < 2 ? top : foot;
      place.setXYZ(o + i, _v.x + _right.x * w * s + _up.x * h * r, _v.y + _right.y * w * s + _up.y * h * r, _v.z + _right.z * w * s + _up.z * h * r);
      uv.setXY(o + i, (c.x + (i & 1 ? c.w : 0)) / W, 1 - (c.y + (i < 2 ? 0 : ROW)) / H);
      tone.setXYZW(o + i, ease(ink.r, 1, white), ease(ink.g, 1, white), ease(ink.b, 1, white), alpha);
    }
    glyphs += 1;
  };
  return {
    mesh,
    /** One frame of them, `dt` seconds on, as `camera` sees a screen `width` by `height` pixels. */
    step(dt: number, camera: THREE.PerspectiveCamera, width: number, height: number) {
      if (!marks.length) { mesh.visible = false; return; }
      open();
      half = height / 2; wide = width / 2; focal = half / Math.tan((camera.fov * Math.PI) / 360);
      _view.copy(camera.matrixWorld).invert();
      _right.setFromMatrixColumn(camera.matrixWorld, 0); _up.setFromMatrixColumn(camera.matrixWorld, 1);
      const base = Math.max(19, Math.min(38, Math.min(width, height) * 0.046));
      glyphs = 0;
      let kept = 0, looked = -1;
      for (const m of marks) {
        m.age += dt; m.since += dt; m.looked += dt;
        if (m.since >= HOLD_S + FADE_S) continue;
        marks[kept++] = m;
        m.at.lerp(m.of.position as THREE.Vector3, 1 - Math.exp(-16 * dt));
        m.shown = m.amount - m.shown < 1 ? m.amount : ease(m.shown, m.amount, 1 - Math.exp(-26 * dt));
        m.heat *= Math.exp(-(m.big ? 7 : 11) * dt);
        const top = m.of.bodyTop ?? 1.6, on = seen(m.at.x, m.at.y + top * 0.5 - 0.25, m.at.z), bx = on.x, by = on.y, metre = on.z;
        if (!(bx < 1e5 && Number.isFinite(bx + by + metre)) || !(metre > 0)) continue; // behind the eye, or a body that is nowhere
        // The far ones a little smaller, never too small to read.
        const near = Math.max(0.72, Math.min(1.08, metre / (focal / 7))), em = base * near * (m.big ? 1.72 : m.small ? 0.68 : 1), k = em / EM;
        const cell = m.said ? cellOf(wordOf(m.said)) : null;
        let figures = 0, long = 0;
        const n = Math.max(1, Math.round(m.shown));
        if (m.amount) for (let v = n; v > 0; v = Math.floor(v / 10)) { long += (sheet.figures[v % 10]?.w ?? 0) - PAD * 2; figures++; }
        // A word is a little smaller than the number it stands over.
        const wk = (base * near * 0.66) / EM;
        m.w = Math.max(long * k, cell ? cell.w * wk : 0) / 2 + 3; m.h = (m.amount ? em * 0.46 : 0) + (cell ? base * near * 0.34 : 0);
        const bw = Math.min(0.42 * metre, wide * 0.5), bh = (top + 0.5) * metre;
        if (m.place < 0 || m.looked > 0.25) {
          if (looked < 0) { look(); looked = taken; }
          taken = looked;
          for (const o of marks) if (o !== m && o.w && o.place >= 0 && o.since < HOLD_S) keep(o.sx, o.sy, o.w, o.h);
          const first = m.place < 0;
          m.looked = 0;
          settle(m, bx, by, bw, bh);
          if (first) { const [px, py] = PLACES[m.place], side = bx >= 0 ? 1 : -1; m.x = px * side * (bw * 0.35 + m.w); m.y = py * bh - em * 0.3; }
        }
        const [px, py] = PLACES[m.place], side = bx >= 0 ? 1 : -1, slide = 1 - Math.exp(-15 * dt);
        m.x = ease(m.x, px * side * (bw + m.w + 6), slide); m.y = ease(m.y, py * bh, slide);
        // It never leaves the screen, nor lies on another by more than its edge.
        m.sx = Math.max(-wide * 0.97 + m.w, Math.min(wide * 0.97 - m.w, bx + m.x)); m.sy = Math.max(-half * 0.9, Math.min(half * 0.93, by + m.y));
        const gone = Math.max(0, m.since - HOLD_S) / FADE_S, alpha = (1 - gone) * Math.min(1, m.age * 30);
        const pop = 1 + m.heat * (m.big ? 0.85 : 0.42) * Math.cos(Math.min(m.since, 0.4) * (m.big ? 17 : 22));
        const shake = m.big ? m.heat * em * 0.09 : 0, x = m.sx + Math.sin(m.since * 96) * shake, y = m.sy + Math.cos(m.since * 83) * shake + gone * em * 0.45;
        const d = 1 / metre;
        // The point of the picture's middle that lies as deep as the body does.
        _on.set(0, 0, -focal * d).applyMatrix4(camera.matrixWorld);
        const [hi, lo] = inks[inkOf(m)], white = m.heat * (m.big ? 0.9 : 0.5), kk = k * pop;
        if (cell) { const [over, under] = inks[m.said!]; glyph(cell, x, y + (m.amount ? em * 0.46 : 0), wk * (m.amount ? 1 : pop), d, over, under, white, alpha); }
        if (m.amount) {
          const low = cell ? y - base * near * 0.34 : y;
          let along = (long * kk) / 2;
          for (let v = n, i = 0; i < figures; i++, v = Math.floor(v / 10)) {
            const c = sheet.figures[v % 10];
            if (!c) break;
            const step = (c.w - PAD * 2) * kk;
            glyph(c, x + along - step / 2, low, kk, d, hi, lo, white, alpha);
            along -= step;
          }
        }
      }
      marks.length = kept;
      if (sheet.stale) { sheet.stale = false; map.take(); }
      geometry.setDrawRange(0, glyphs * 6);
      mesh.visible = glyphs > 0;
      for (const [a, size] of [[place, 12], [uv, 8], [tone, 16]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, glyphs * size); a.needsUpdate = true; }
    },
    /** The picture stays: the next world says the same words. */
    dispose() { geometry.dispose(); mesh.material.dispose(); marks.length = 0; },
  };
}
