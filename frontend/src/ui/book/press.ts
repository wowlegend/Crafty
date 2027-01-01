// press.ts: where the storybook's pages are made for the screen and for the PDF (book/page.ts draws one): each on a canvas of its own, on which its picture is painted stroke by stroke the
// first time it is seen. The strokes are worked out ahead by a helper (book/brush.ts), for the pages about to be turned to.
import { laidOf, paintOf } from '../../book/brush.ts';
import type { Kept } from '../../book/moments.ts';
import { colourOf, drawPage, drawPicture, PAGE, type Blank, type Needs } from '../../book/page.ts';
import { lay, type Painting } from '../../book/paint.ts';
import { SCENE } from '../../book/scene.ts';
import type { Page } from '../../book/tale.ts';
import { portraitImage } from '../Portrait.tsx';
import './bookFaces.css';

/** How long a picture takes to paint itself, ms, and how the strokes are spread over it: the broad ones, of which there are few, one at a time. */
const PAINT_MS = 2600, EASE = 2.6;
/** Pages that stay drawn: one is ten megabytes. */
const MOST = 8;
/** The PDF's pages, pixels across: 200 to the inch. */
const PRINT = 1600;

const blank: Blank = (w, h) => { const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, w), height: Math.max(1, h) }); return { canvas, ctx: canvas.getContext('2d')! }; };
/** Safari keeps a canvas's memory long after the last hand has let go of it. */
const drop = (c: HTMLCanvasElement) => { c.width = c.height = 0; };
/** The whole painting, laid by the helper; here where there is none to ask. */
const wholeOf = (p: Painting): Promise<ImageBitmap | HTMLCanvasElement> => laidOf(p).catch((err) => { console.warn('the book has no helper', err); const { canvas, ctx } = blank(p.w, p.h); lay(ctx as CanvasRenderingContext2D, p); return canvas as HTMLCanvasElement; });
const letGo = (it: ImageBitmap | HTMLCanvasElement) => { if ('close' in it) it.close(); else drop(it); };
const frame = () => new Promise<number>((ok) => { requestAnimationFrame(ok); });
/** The page as it is read out. */
export const wordsOf = (p: Page) => [p.over, p.title, p.text, ...(p.names?.map((n) => n.name) ?? []), ...(p.lines ?? [])].filter(Boolean).join('\n');

export class Press {
  readonly pages: readonly Page[];
  readonly #pics: ReadonlyMap<string, Kept>;
  readonly #zh: boolean;
  #sheets = new Map<number, HTMLCanvasElement>();
  #paintings = new Map<number, Promise<Painting | null>>();
  #arts: Promise<Map<string, HTMLImageElement>> | null = null;
  #shut = false;

  constructor(pages: readonly Page[], kept: readonly Kept[], zh: boolean) {
    this.pages = pages;
    this.#pics = new Map(kept.filter((k) => k.blob).map((k) => [k.key, k]));
    this.#zh = zh;
  }

  /** What the pages are set in, here before the first is drawn: a canvas waits for no face. */
  #faces() {
    const all = this.pages.map(wordsOf).join('').slice(0, 4000);
    return Promise.all([600, 500].flatMap((w) => ["'Grenze'", "'Alegreya Book'", "'Alegreya Book Italic'", ...(this.#zh ? ["'XiaoWei Core'", "'XiaoWei Rest'"] : [])].map((f) => document.fonts.load(`${w} 40px ${f}`, all)))).catch(() => { /* in the browser's own, then */ });
  }
  #portraits() {
    return (this.#arts ??= Promise.all([...new Set(this.pages.flatMap((p) => [p.art, ...(p.names?.map((n) => n.type) ?? [])]).filter((a) => a !== undefined))].map(async (a) => [a, await portraitImage(a.replace('.star', ''), a.endsWith('.star'))] as const)).then((all) => new Map(all.filter((a): a is [string, HTMLImageElement] => !!a[1]))));
  }
  #painting(i: number) {
    let p = this.#paintings.get(i);
    if (!p) {
      const { pic, scene } = this.pages[i]!, blob = pic ? this.#pics.get(pic)?.blob : undefined;
      p = blob || scene ? paintOf({ blob, scene: blob ? undefined : scene, seed: i + 1 }).catch((err) => { console.warn('a page with no picture', err); return null; }) : Promise.resolve(null);
      this.#paintings.set(i, p);
    }
    return p;
  }
  /** Have the strokes of `i` ready before it is turned to. */
  ahead(i: number) { if (this.pages[i]) void this.#painting(i); }

  #needs(i: number, k: number, arts: Map<string, HTMLImageElement>, side: Needs['side']): Needs {
    return { blank, art: (type) => arts.get(type) ?? null, n: i, of: this.pages.length, zh: this.#zh, side: i ? side : null, seed: i + 1, k };
  }

  /** The sheet of page `i`, `wide` pixels across: at once, and drawn as soon as can be. `calm`: its picture stands there whole. */
  sheet(i: number, wide: number, side: 'left' | 'right' | null, calm: boolean): HTMLCanvasElement {
    const was = this.#sheets.get(i);
    if (was && Math.abs(was.width - wide) < 2) { this.#sheets.delete(i); this.#sheets.set(i, was); return was; }
    if (was) drop(was);
    const canvas = blank(Math.round(wide), Math.round(wide * PAGE.h / PAGE.w)).canvas as HTMLCanvasElement;
    this.#sheets.set(i, canvas);
    for (const [n, c] of this.#sheets) if (this.#sheets.size > MOST && n !== i && !c.isConnected) { drop(c); this.#sheets.delete(n); }
    void this.#draw(canvas, i, side, calm || !!was).catch((err) => console.warn('a page of the book', err));
    return canvas;
  }

  async #draw(canvas: HTMLCanvasElement, i: number, side: 'left' | 'right' | null, calm: boolean) {
    const page = this.pages[i]!, k = canvas.width / PAGE.w, ctx = canvas.getContext('2d')!, pic = page.pic ? this.#pics.get(page.pic) : undefined;
    const [, arts] = await Promise.all([this.#faces(), this.#portraits()]), alive = () => !this.#shut && canvas.width > 0, needs = this.#needs(i, k, arts, side);
    if (!alive()) return;
    const size = pic?.w && pic.h ? { w: pic.w, h: pic.h } : page.scene ? SCENE : null;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    drawPage(ctx, page, { ...needs, picture: size && { ...size, on: null } });
    const p = size && await this.#painting(i);
    if (!p || !alive()) return;
    const on = blank(p.w, p.h), under = blank(canvas.width, canvas.height), whole = { ...needs, wash: colourOf(p), picture: { w: p.w, h: p.h, on: on.canvas } };
    under.ctx.setTransform(k, 0, 0, k, 0, 0);
    drawPage(under.ctx, page, { ...whole, picture: { w: p.w, h: p.h, on: null } });
    const show = (picture: CanvasImageSource) => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(under.canvas, 0, 0); ctx.setTransform(k, 0, 0, k, 0, 0); drawPicture(ctx, page, { ...whole, picture: { w: p.w, h: p.h, on: picture } }); };
    if (!calm) for (let from = await frame(), laid = 0; laid < p.n;) {
      const now = await frame(), to = Math.min(p.n, Math.max(laid + 1, Math.round(p.n * ((now - from) / PAINT_MS) ** EASE)));
      if (!alive()) return;
      if (!canvas.isConnected) break; // turned away from: it is whole when it is next seen
      lay(on.ctx as CanvasRenderingContext2D, p, laid, to);
      laid = to;
      show(on.canvas as HTMLCanvasElement);
    }
    const all = await wholeOf(p);
    if (alive()) show(all);
    letGo(all);
    drop(under.canvas as HTMLCanvasElement); drop(on.canvas as HTMLCanvasElement);
  }

  /** Every page as it is printed, one after another: `each` is handed a JPEG. */
  async print(each: (page: { jpeg: Uint8Array; w: number; h: number; words: string }, i: number) => void) {
    const [, arts] = await Promise.all([this.#faces(), this.#portraits()]), k = PRINT / PAGE.w;
    for (const [i, page] of this.pages.entries()) {
      const p = await this.#painting(i), on = p && await wholeOf(p), { canvas, ctx } = blank(PRINT, Math.round(PAGE.h * k));
      ctx.setTransform(k, 0, 0, k, 0, 0);
      drawPage(ctx, page, { ...this.#needs(i, k, arts, i % 2 ? 'left' : 'right'), ...(p && on && { wash: colourOf(p), picture: { w: p.w, h: p.h, on } }) });
      const blob = await new Promise<Blob | null>((ok) => { (canvas as HTMLCanvasElement).toBlob(ok, 'image/jpeg', 0.9); });
      if (!blob) throw new Error('no page came of it');
      each({ jpeg: new Uint8Array(await blob.arrayBuffer()), w: canvas.width, h: canvas.height, words: wordsOf(page) }, i);
      drop(canvas as HTMLCanvasElement); if (on) letGo(on);
      await frame();
      if (this.#shut) throw new Error('the book was closed');
    }
  }

  shut() { this.#shut = true; for (const c of this.#sheets.values()) drop(c); this.#sheets.clear(); this.#paintings.clear(); }
}
