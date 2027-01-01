// page.ts: a page of the storybook, drawn. One drawer for all: the page on the screen, the one in the PDF, and the one a test looks at without a browser. PURE but for the canvas it
// is handed: what it needs (fonts, pictures, the strokes of a painting) is there before it is called.
import { dice } from '../utils/dice.ts';
import type { Painting } from './paint.ts';
import type { Page } from './tale.ts';

/** A page's own units. Ten by thirteen is a picture book's shape, and fills a phone held upright. */
export const PAGE = { w: 1000, h: 1300 } as const;
const INK = '#36261b', FADED = '#8d745a', EMBER = '#a8421a', GOLD = '#e0b062';
/** The book's own faces, with the game's for Chinese behind them (theme/cjkFonts.css). */
export const DISPLAY = "'Grenze', 'XiaoWei Core', 'XiaoWei Rest', 'Songti SC', serif", TEXT = "'Alegreya Book', 'XiaoWei Core', 'XiaoWei Rest', 'Songti SC', 'Noto Serif CJK SC', serif", SLANT = TEXT.replace('Book', 'Book Italic');

export type Sheet = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Drawn = CanvasImageSource & { width: number; height: number };
/** Another canvas to work on, which a page makes one way and a worker or a test another. */
export type Blank = (w: number, h: number) => { canvas: Drawn; ctx: Sheet };
export interface Needs {
  blank: Blank;
  /** The page's picture: how large it is, and the canvas with the strokes that are on it by now, which whoever turns the pages lays (a page paints itself as it is opened). Without a
   *  canvas its place stays empty. */
  picture?: { w: number; h: number; on: CanvasImageSource | null } | null;
  /** What colour the picture is mostly of (colourOf). */
  wash?: string | undefined;
  /** Canvas pixels to a unit of the page. */
  k?: number;
  /** A creature's portrait, by its kind. */
  art?: (type: string) => Drawn | null;
  n: number; of: number; zh: boolean;
  /** Which side of the spine it lies on; none for a single page. */
  side?: 'left' | 'right' | null;
  seed: number;
}

/* ---------- paper, leather, and what is printed on both ---------- */

const made = new Map<string, Drawn>();
/** A cloth of small noise, `size` square, that tiles well enough to be seen by nobody. */
function grain(blank: Blank, size: number, of: (roll: () => number) => [r: number, g: number, b: number, a: number]): Drawn {
  const { canvas, ctx } = blank(size, size), image = ctx.createImageData(size, size), roll = dice(size);
  for (let i = 0; i < image.data.length; i += 4) image.data.set(of(roll), i);
  ctx.putImageData(image, 0, 0);
  return canvas;
}
const once = (key: string, make: () => Drawn) => { let c = made.get(key); if (!c) made.set(key, c = make()); return c; };

function paper(ctx: Sheet, { blank, side, seed }: Needs) {
  const { w, h } = PAGE, roll = dice(seed * 77 + 5);
  ctx.fillStyle = '#f4e8cd';
  ctx.fillRect(0, 0, w, h);
  // Large soft stains, as paper has that was made by hand.
  for (let i = 0; i < 16; i++) {
    const x = roll() * w, y = roll() * h, r = 140 + roll() * 320, g = ctx.createRadialGradient(x, y, 0, x, y, r), dark = roll() < 0.5;
    g.addColorStop(0, dark ? 'rgba(196,160,104,0.10)' : 'rgba(255,250,232,0.30)'); g.addColorStop(1, 'rgba(244,232,205,0)');
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = ctx.createPattern(once('paper', () => grain(blank, 256, (roll_) => { const v = 232 + roll_() * 23; return [v, v - 3, v - 9, 255]; })), 'repeat')!;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 1;
  // Fibres.
  ctx.lineWidth = 0.9;
  for (let i = 0; i < 110; i++) {
    const x = roll() * w, y = roll() * h, a = roll() * 7, l = 8 + roll() * 22;
    ctx.strokeStyle = `rgba(140,108,66,${0.05 + roll() * 0.12})`;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a) * l, y + Math.sin(a) * l, x + Math.cos(a + 0.7) * l * 1.6, y + Math.sin(a + 0.7) * l * 1.6); ctx.stroke();
  }
  // Its edges have been held by many hands, and it bends into the spine.
  const edge = (x0: number, y0: number, x1: number, y1: number, c: string) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, c); g.addColorStop(1, 'rgba(244,232,205,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); };
  const brown = 'rgba(172,128,72,0.30)';
  edge(0, 0, 0, 90, brown); edge(0, h, 0, h - 110, brown);
  edge(0, 0, 80, 0, side === 'right' ? 'rgba(84,56,30,0.62)' : brown); edge(w, 0, w - 80, 0, side === 'left' ? 'rgba(84,56,30,0.62)' : brown);
  ctx.globalCompositeOperation = 'source-over';
}

/** The flame that stands over a chapter and under a page: three tongues, in one colour. */
function flame(ctx: Sheet, x: number, y: number, s: number, fill: string | CanvasGradient) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = fill;
  const tongue = (dx: number, k: number, lean: number) => {
    ctx.beginPath(); ctx.moveTo(dx - 9 * k, 0);
    ctx.bezierCurveTo(dx - 17 * k, -13 * k, dx - 8 * k + lean, -22 * k, dx + lean, -42 * k);
    ctx.bezierCurveTo(dx + 3 * k + lean, -28 * k, dx + 17 * k, -15 * k, dx + 9 * k, 0);
    ctx.quadraticCurveTo(dx, 5 * k, dx - 9 * k, 0); ctx.fill();
  };
  tongue(-13, 0.56, -3); tongue(13, 0.62, 4); tongue(0, 1, 2);
  ctx.restore();
}
/** A line that swells in its middle, as a pen draws one, with a flame on it. */
function rule(ctx: Sheet, x: number, y: number, half: number, colour: string, lit = EMBER) {
  ctx.fillStyle = colour;
  for (const d of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(x + d * 34, y - 1.6); ctx.quadraticCurveTo(x + d * half * 0.5, y - 3.4, x + d * half, y); ctx.quadraticCurveTo(x + d * half * 0.5, y + 3.4, x + d * 34, y + 1.6); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + d * (half + 11), y, 3.4, 3.4, 0, 0, 7); ctx.fill();
  }
  flame(ctx, x, y + 11, 0.62, lit);
}

/* ---------- words ---------- */

/** What may not begin a line, in either language. */
const CLINGS = /^[，。！？、；：”’）》…—,.!?;:)’”]/;
const face = (ctx: Sheet, px: number, family: string) => { ctx.font = `${family === DISPLAY ? 600 : 500} ${px}px ${family}`; };
/** The words as lines, the first `short` of them `less` narrower, for the great letter beside them. */
function lines(ctx: Sheet, text: string, wide: number, zh: boolean, less = 0, short = 0): { text: string; ends: boolean }[] {
  const out: { text: string; ends: boolean }[] = [];
  for (const part of text.split('\n')) {
    let line = '';
    const room = () => wide - (out.length < short ? less : 0);
    for (const word of zh ? [...part] : part.split(/(?<= )/)) {
      if (line && !CLINGS.test(word) && ctx.measureText((line + word).trimEnd()).width > room()) { out.push({ text: line.trimEnd(), ends: false }); line = ''; }
      line += word;
    }
    out.push({ text: line.trimEnd(), ends: true });
  }
  return out;
}

/** A chapter's words in the box, as large as fits, with a great first letter on a wash of the picture's own colour. */
function story(ctx: Sheet, text: string, box: { x: number; y: number; w: number; h: number }, zh: boolean, wash: string, seed: number) {
  const first = [...text][0] ?? '', quoted = /[“"]/.test(first), great = quoted ? first + ([...text][1] ?? '') : first, rest = text.slice(great.length);
  let px = zh ? 39 : 41, lead = 0, set: { text: string; ends: boolean }[] = [], wide = 0;
  for (; px > 24; px -= 1) {
    lead = px * (zh ? 1.62 : 1.42);
    face(ctx, lead * 2.75, DISPLAY);
    wide = ctx.measureText(great).width + 26;
    face(ctx, px, TEXT);
    set = lines(ctx, rest.trimStart(), box.w, zh, wide, 3);
    if (set.length * lead + (set.filter((l) => l.ends).length - 1) * lead * 0.35 <= box.h) break;
  }
  // The wash, in a few loose strokes of a wet brush.
  const roll = dice(seed + 9), bw = wide - 10, bh = lead * 2.6;
  ctx.save();
  ctx.globalCompositeOperation = 'multiply'; ctx.lineCap = 'round'; ctx.strokeStyle = wash;
  for (let i = 0; i < 9; i++) {
    const y = box.y + 12 + (i / 8) * (bh - 20);
    ctx.globalAlpha = 0.16 + roll() * 0.16; ctx.lineWidth = 26 + roll() * 20;
    ctx.beginPath(); ctx.moveTo(box.x - 8 + roll() * 22, y); ctx.quadraticCurveTo(box.x + bw / 2, y - 9 + roll() * 18, box.x + bw - 16 + roll() * 20, y + roll() * 8); ctx.stroke();
  }
  ctx.restore();
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK;
  face(ctx, lead * 2.75, DISPLAY);
  ctx.fillText(great, box.x, box.y + lead * 2.42);
  face(ctx, px, TEXT);
  let y = box.y + lead * 0.8;
  set.forEach((l, i) => {
    const x = box.x + (i < 3 ? wide : 0), room = box.w - (i < 3 ? wide : 0), words = l.text.split(' ');
    // Even on both sides, as in a book; the last line of a part is not.
    if (l.ends || zh || words.length < 3) ctx.fillText(l.text, x, y);
    else { const gap = (room - words.reduce((s, w) => s + ctx.measureText(w).width, 0)) / (words.length - 1); let at = x; if (gap < px * 0.6) for (const w of words) { ctx.fillText(w, at, y); at += ctx.measureText(w).width + gap; } else ctx.fillText(l.text, x, y); }
    y += lead + (l.ends ? lead * 0.35 : 0);
  });
  return y;
}
/** Words in the middle, one under another. */
function centred(ctx: Sheet, text: string, x: number, y: number, px: number, lead: number, wide: number, zh: boolean, family = TEXT) {
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  let size = px;
  for (; size > 20; size -= 1) { face(ctx, size, family); if (family !== DISPLAY || ctx.measureText(text).width <= wide) break; }
  for (const l of lines(ctx, text, wide, zh)) { ctx.fillText(l.text, x, y); y += l.text ? lead * (size / px) : lead * 0.55; }
  return y;
}

/* ---------- pictures ---------- */

interface Box { x: number; y: number; w: number; h: number }
/** The painting in the box, with the edge a brush leaves: nobody painted to a line. */
function plate(ctx: Sheet, p: NonNullable<Needs['picture']>, box: Box, { blank, seed, k: fine = 1 }: Needs) {
  const k = Math.max(box.w / p.w, box.h / p.h), { canvas, ctx: c } = blank(Math.round(box.w * fine), Math.round(box.h * fine));
  c.scale(fine, fine);
  // What is cut away is cut from above and below, or from both sides, for the hero stands in the middle.
  c.drawImage(p.on!, (box.w - p.w * k) / 2, (box.h - p.h * k) * 0.55, p.w * k, p.h * k);
  c.globalCompositeOperation = 'destination-in';
  c.drawImage(edge(blank, box, seed, fine), 0, 0, box.w, box.h);
  ctx.save();
  // It lies in the paper, not on it: the paper's tooth comes through.
  ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = 0.35; ctx.drawImage(canvas, box.x + 1.5, box.y + 2.5, box.w, box.h);
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.97; ctx.drawImage(canvas, box.x, box.y, box.w, box.h);
  ctx.restore();
}
/** The picture stays only where these strokes went. The last one is kept: a page that paints itself asks for it at every step. */
let lastEdge: { of: string; canvas: Drawn } | null = null;
function edge(blank: Blank, box: Box, seed: number, fine: number): Drawn {
  const of = `${seed} ${box.w} ${box.h} ${fine}`;
  if (lastEdge?.of === of) return lastEdge.canvas;
  const { canvas, ctx: m } = blank(Math.round(box.w * fine), Math.round(box.h * fine)), roll = dice(seed + 3), rows = Math.round(box.h / 17);
  m.scale(fine, fine);
  m.lineCap = 'round'; m.strokeStyle = '#000';
  for (let i = 0; i < rows; i++) {
    const y = 20 + (i / (rows - 1)) * (box.h - 40), at = Math.min(i, rows - 1 - i), inset = at < 2 ? 30 + roll() * 60 : 14 + roll() * roll() * 46, inset2 = at < 2 ? 30 + roll() * 60 : 14 + roll() * roll() * 46;
    m.lineWidth = 22 + roll() * 14;
    m.beginPath(); m.moveTo(inset + 10, y + (roll() - 0.5) * 8); m.quadraticCurveTo(box.w / 2, y + (roll() - 0.5) * 10, box.w - inset2 - 10, y + (roll() - 0.5) * 8); m.stroke();
    // Dry hairs past the end of the stroke.
    m.lineWidth = 1.6;
    for (let n = 0; n < 5; n++) for (const [x, d] of [[inset, -1], [box.w - inset2, 1]] as const) { const v = y - 12 + roll() * 24; m.beginPath(); m.moveTo(x - d * 8, v); m.lineTo(x + d * (4 + roll() * 22), v + (roll() - 0.5) * 3); m.stroke(); }
  }
  lastEdge = { of, canvas };
  return canvas;
}
/** The colour a painting is mostly of, clear enough for a wash. */
export function colourOf(p: Painting): string {
  let r = 0, g = 0, b = 0, all = 0;
  for (let i = 0; i < p.n; i += 7) { const o = i * 17, [x, y, z] = [p.strokes[o + 1], p.strokes[o + 2], p.strokes[o + 3]], much = (Math.max(x, y, z) - Math.min(x, y, z) + 4) * p.strokes[o]; r += x * much; g += y * much; b += z * much; all += much; }
  const most = Math.max(r, g, b) / all || 1, up = 205 / most, tint = (v: number) => Math.round(Math.min(255, (v / all) * up * 0.72 + 205 * 0.34));
  return `rgb(${tint(r)} ${tint(g)} ${tint(b)})`;
}
/** A creature beside the words, on a round of colour; the print of its paw where nobody has painted it. */
function portrait(ctx: Sheet, blank: Blank, it: Drawn | null | undefined, x: number, y: number, r: number, seed: number, wash: string) {
  const roll = dice(seed);
  ctx.save();
  ctx.globalCompositeOperation = 'multiply'; ctx.strokeStyle = wash; ctx.lineCap = 'round';
  for (let i = 0; i < 26; i++) { const a = roll() * 7, d = Math.sqrt(roll()) * r * 0.62; ctx.globalAlpha = 0.1 + roll() * 0.12; ctx.lineWidth = r * (0.3 + roll() * 0.35); ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d); ctx.lineTo(x + Math.cos(a) * d + (roll() - 0.5) * r * 0.5, y + Math.sin(a) * d + (roll() - 0.5) * r * 0.2); ctx.stroke(); }
  ctx.restore();
  if (!it) {
    ctx.fillStyle = INK; ctx.globalAlpha = 0.72;
    for (const [dx, dy, rx, ry, a] of [[0, 0.2, 0.3, 0.25, 0], [-0.37, -0.1, 0.11, 0.16, -0.5], [-0.14, -0.34, 0.11, 0.17, -0.15], [0.14, -0.34, 0.11, 0.17, 0.15], [0.37, -0.1, 0.11, 0.16, 0.5]] as const) { ctx.beginPath(); ctx.ellipse(x + dx * r, y + dy * r, rx * r, ry * r, a, 0, 7); ctx.fill(); }
    ctx.globalAlpha = 1;
    return;
  }
  const k = (r * 1.9) / Math.max(it.width, it.height), w = Math.round(it.width * k), h = Math.round(it.height * k), { canvas, ctx: c } = blank(w, h), round = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.36, w / 2, h / 2, Math.min(w, h) * 0.5);
  c.drawImage(it, 0, 0, w, h);
  // Its picture has a breath of haze out to its corners, which would stand on the paper as a square.
  round.addColorStop(0, '#000'); round.addColorStop(1, 'rgba(0,0,0,0)');
  c.globalCompositeOperation = 'destination-in'; c.fillStyle = round; c.fillRect(0, 0, w, h);
  ctx.drawImage(canvas, x - w / 2, y - h / 2);
}

/* ---------- the pages ---------- */

function leather(ctx: Sheet, { blank, seed }: Needs) {
  const { w, h } = PAGE, roll = dice(seed), g = ctx.createRadialGradient(w * 0.42, h * 0.3, 60, w / 2, h / 2, h * 0.78);
  g.addColorStop(0, '#2c3a5c'); g.addColorStop(0.6, '#1a2440'); g.addColorStop(1, '#0c1122');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = 0.5;
  ctx.fillStyle = ctx.createPattern(once('hide', () => grain(blank, 192, (r) => { const v = 88 + r() * 84; return [v, v, v, 255]; })), 'repeat')!;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 1;
  // Creases, each with its light.
  for (let i = 0; i < 260; i++) { const x = roll() * w, y = roll() * h, a = roll() * 7, l = 5 + roll() * 16; for (const [d, c] of [[0, 'rgba(0,0,0,0.5)'], [1.3, 'rgba(255,255,255,0.16)']] as const) { ctx.strokeStyle = c; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(x, y + d); ctx.quadraticCurveTo(x + Math.cos(a) * l, y + Math.sin(a) * l + d, x + Math.cos(a + 0.8) * l * 1.7, y + Math.sin(a + 0.8) * l * 1.7 + d); ctx.stroke(); } }
  ctx.globalCompositeOperation = 'source-over';
}
/** Gold leaf: lighter where the light falls, pressed into what it lies on. */
function gilt(ctx: Sheet, draw: () => void) {
  const g = ctx.createLinearGradient(0, 0, PAGE.w, PAGE.h);
  for (const [at, c] of [[0, '#f7dea0'], [0.22, '#c8923f'], [0.4, '#fff1c4'], [0.55, '#c08a3a'], [0.75, '#f3d48c'], [1, '#a8742c']] as const) g.addColorStop(at, c);
  ctx.save(); ctx.translate(0, -2); ctx.fillStyle = ctx.strokeStyle = 'rgba(0,0,0,0.6)'; draw(); ctx.restore();
  ctx.save(); ctx.fillStyle = ctx.strokeStyle = g; draw(); ctx.restore();
}
/** The window in the cover. */
const arch = { x: 180, y: 215, w: 640, h: 560 }, r = arch.w / 2;
const path = (c: Sheet, grow: number) => { c.beginPath(); c.moveTo(arch.x - grow, arch.y + arch.h + grow); c.lineTo(arch.x - grow, arch.y + r * 0.72); c.bezierCurveTo(arch.x - grow, arch.y + r * 0.2, arch.x + r * 0.55, arch.y - grow * 1.3, arch.x + r, arch.y - 60 - grow * 1.5); c.bezierCurveTo(arch.x + arch.w - r * 0.55, arch.y - grow * 1.3, arch.x + arch.w + grow, arch.y + r * 0.2, arch.x + arch.w + grow, arch.y + r * 0.72); c.lineTo(arch.x + arch.w + grow, arch.y + arch.h + grow); c.closePath(); };
function onCover(ctx: Sheet, p: NonNullable<Needs['picture']>) {
  const box = { x: arch.x, y: arch.y - 62, w: arch.w, h: arch.h + 62 }, k = Math.max(box.w / p.w, box.h / p.h), shade = ctx.createLinearGradient(0, arch.y - 60, 0, arch.y + 60);
  ctx.save(); path(ctx, 0); ctx.clip();
  ctx.drawImage(p.on!, box.x + (box.w - p.w * k) / 2, box.y + (box.h - p.h * k) * 0.55, p.w * k, p.h * k);
  shade.addColorStop(0, 'rgba(0,0,10,0.55)'); shade.addColorStop(1, 'rgba(0,0,10,0)'); ctx.fillStyle = shade; ctx.fillRect(0, 0, PAGE.w, PAGE.h);
  ctx.restore();
}
function cover(ctx: Sheet, page: Page, needs: Needs) {
  const { w, h } = PAGE, { picture: p, zh } = needs;
  leather(ctx, needs);
  ctx.save(); path(ctx, 0); ctx.clip();
  const sky = ctx.createLinearGradient(0, arch.y - 60, 0, arch.y + arch.h); sky.addColorStop(0, '#101a38'); sky.addColorStop(0.7, '#5a3350'); sky.addColorStop(1, '#d96b2c');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  if (p?.on) onCover(ctx, p);
  else if (!p) { const g = ctx.createRadialGradient(w / 2, 640, 10, w / 2, 640, 330); g.addColorStop(0, 'rgba(255,190,90,0.95)'); g.addColorStop(1, 'rgba(255,140,40,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); flame(ctx, w / 2, 720, 6.4, '#ffe2a0'); }
  ctx.restore();
  gilt(ctx, () => {
    ctx.lineWidth = 7; path(ctx, 4); ctx.stroke(); ctx.lineWidth = 2; path(ctx, 17); ctx.stroke();
    // The frame, and a flame in each corner of it.
    for (const [d, wide] of [[46, 5], [62, 1.6]] as const) { ctx.lineWidth = wide; ctx.beginPath(); const c = 58; for (const [i, [x, y]] of [[d, d], [w - d, d], [w - d, h - d], [d, h - d]].entries()) { const sx = x < w / 2 ? 1 : -1, sy = y < h / 2 ? 1 : -1, a: [number, number] = i % 2 ? [x - sx * -c, y] : [x, y + sy * c], b: [number, number] = i % 2 ? [x, y + sy * c] : [x + sx * c, y]; if (i) ctx.lineTo(...a); else ctx.moveTo(...a); ctx.quadraticCurveTo(x + sx * c * 0.95, y + sy * c * 0.95, ...b); } ctx.closePath(); ctx.stroke(); }
    for (const [x, y] of [[82, 104], [w - 82, 104], [82, h - 70], [w - 82, h - 70]]) flame(ctx, x, y, 0.72, ctx.fillStyle as string);
    flame(ctx, w / 2, 122, 1.05, ctx.fillStyle as string);
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(w / 2 + s * 46, 104); ctx.quadraticCurveTo(w / 2 + s * 130, 98, w / 2 + s * 210, 104); ctx.quadraticCurveTo(w / 2 + s * 130, 109, w / 2 + s * 46, 104); ctx.fill(); }
    // Its name, in two lines where it is long.
    face(ctx, 100, DISPLAY);
    const cut = zh ? -1 : page.title.indexOf(' of ') + 3, two = cut > 2 && ctx.measureText(page.title).width > 760;
    if (two) { centred(ctx, page.title.slice(0, cut), w / 2, 902, 56, 60, 700, zh, DISPLAY); centred(ctx, page.title.slice(cut + 1), w / 2, 1012, 124, 120, 800, zh, DISPLAY); } else centred(ctx, page.title, w / 2, 985, 108, 110, 800, zh, DISPLAY);
    centred(ctx, page.text, w / 2, 1096, 42, 50, 760, zh, zh ? TEXT : SLANT);
  });
  // The spine's fold, and the light along the edge.
  const fold = ctx.createLinearGradient(0, 0, 60, 0); fold.addColorStop(0, 'rgba(0,0,0,0.6)'); fold.addColorStop(0.5, 'rgba(255,255,255,0.10)'); fold.addColorStop(0.7, 'rgba(0,0,0,0.28)'); fold.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = fold; ctx.fillRect(0, 0, 60, h);
}

const topOf = (p: NonNullable<Needs['picture']>) => (p.h > p.w ? 700 : 620);
/** The page's picture alone, over a page that was drawn without it: for one that paints itself. */
export function drawPicture(ctx: Sheet, page: Page, needs: Needs) {
  const p = needs.picture;
  if (!p?.on) return;
  if (page.kind === 'cover') onCover(ctx, p); else if (page.kind === 'chapter') plate(ctx, p, { x: 44, y: 40, w: PAGE.w - 88, h: topOf(p) - 40 }, needs);
}

/** Draws `page` on `ctx`, whose units are PAGE's. */
export function drawPage(ctx: Sheet, page: Page, needs: Needs) {
  const { w, h } = PAGE, { picture: p, zh, art, seed, n } = needs;
  ctx.save();
  if (page.kind === 'cover') { cover(ctx, page, needs); ctx.restore(); return; }
  paper(ctx, needs);
  const wash = needs.wash ?? '#e2b987', mid = w / 2, M = 96;
  ctx.fillStyle = FADED;
  if (page.kind === 'verse') {
    flame(ctx, mid, 240, 1.7, EMBER);
    ctx.fillStyle = INK;
    centred(ctx, page.text, mid, 400, zh ? 42 : 46, zh ? 76 : 70, 790, zh, zh ? TEXT : SLANT);
    if (page.over) { rule(ctx, mid, 1030, 190, FADED); ctx.fillStyle = FADED; centred(ctx, page.over, mid, 1096, 36, 44, 780, zh); }
  } else if (page.kind === 'company') {
    ctx.fillStyle = INK; centred(ctx, page.title, mid, 176, 78, 80, 800, zh, DISPLAY);
    rule(ctx, mid, 226, 210, FADED);
    const all = page.names ?? [], rows = Math.ceil(all.length / 2), size = Math.min(172, 800 / rows / 2 - 24);
    all.forEach(({ type, name }, i) => {
      const alone = i === all.length - 1 && all.length % 2 === 1, x = alone ? mid : i % 2 ? w * 0.72 : w * 0.28, y = 300 + size + Math.floor(i / 2) * (size * 2 + 74), it = art?.(type);
      portrait(ctx, needs.blank, it, x, y, size, seed + i * 13, ['#e9b36b', '#9fc6a4', '#a9bfe0', '#dba3a0', '#c9b0dd', '#e5d38a'][i % 6]);
      ctx.fillStyle = INK; centred(ctx, name, x, y + size + 42, 40, 44, 380, zh, DISPLAY);
    });
    ctx.fillStyle = FADED; centred(ctx, page.text, mid, 1190, 38, 46, 780, zh, zh ? TEXT : SLANT);
  } else if (page.kind === 'end') {
    ctx.fillStyle = INK; centred(ctx, page.title, mid, 380, 96, 100, 800, zh, DISPLAY);
    rule(ctx, mid, 440, 210, FADED);
    ctx.fillStyle = INK;
    let y = centred(ctx, page.text, mid, 550, 44, 68, 700, zh, zh ? TEXT : SLANT) + 50;
    ctx.fillStyle = FADED;
    for (const l of page.lines ?? []) y = centred(ctx, l, mid, y, 38, 56, 780, zh);
    const g = ctx.createRadialGradient(mid, 1085, 4, mid, 1085, 190); g.addColorStop(0, 'rgba(255,176,70,0.55)'); g.addColorStop(1, 'rgba(255,176,70,0)'); ctx.fillStyle = g; ctx.fillRect(0, 880, w, 420);
    flame(ctx, mid, 1130, 2.5, EMBER); flame(ctx, mid, 1128, 1.5, GOLD);
  } else {
    // The picture above, the words below; without one a creature stands beside them, or the words have the page.
    const top = p ? topOf(p) : art && page.art ? 590 : 250;
    if (p) drawPicture(ctx, page, needs);
    else if (page.art) { const it = art?.(page.art); if (it) portrait(ctx, needs.blank, it, mid, 310, 262, seed, '#e2b987'); }
    ctx.fillStyle = FADED;
    if (page.over) centred(ctx, page.over, mid, top + 38, 31, 36, 780, zh, zh ? TEXT : SLANT);
    ctx.fillStyle = INK; centred(ctx, page.title, mid, top + 112, 76, 80, w - 2 * M, zh, DISPLAY);
    rule(ctx, mid, top + 150, 190, FADED);
    story(ctx, page.text, { x: M, y: top + 190, w: w - 2 * M, h: h - top - 190 - 110 }, zh, wash, seed);
  }
  ctx.fillStyle = FADED;
  if (page.kind !== 'verse') centred(ctx, `${n}`, mid, h - 48, 30, 30, 200, zh);
  ctx.restore();
}
