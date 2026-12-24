// letGo.ts: the page keeps no second copy of a picture. three uploads one and holds it for as long as its texture lives, in
// case the card is lost, so everything drawn took its size twice: about 400 MB of a phone's memory, and a phone ends a page
// that holds too much. Here a picture goes the moment the card has it. When three asks for it again (another card, a second
// texture of the same picture) the texture is blank until it has come back, from its file or from what the browser keeps
// beside the page. So nobody reads a texture's own picture: who paints from one asks `lendPicture`, and who draws from one a
// single time and keeps what was drawn asks `canDraw` first.
import type { Texture } from 'three';

/** One picture's copy in the page: whether it is `here`, `drop` lets it go, `bring` puts it back, and `read` unpacks it for somebody else. */
export interface Copy { here(): boolean; drop(): void; bring(): Promise<unknown>; read?(): Promise<unknown> }
interface Held { copy: Copy; coming: Promise<void> | null }

const held = new WeakMap<object, Held>();
/** `texture`'s picture goes once it is uploaded. */
export function letGo<T extends Texture>(texture: T, copy: Copy): T {
  held.set(texture.source, { copy, coming: null });
  return texture;
}

/** Few at a time: a card that comes back asks for all of them at once. */
const AT_ONCE = 3;
let busy = 0, back = 0;
const queue: (() => void)[] = [];
async function inTurn(bring: () => Promise<unknown>) {
  back += 1;
  if (busy >= AT_ONCE) await new Promise<void>((go) => { queue.push(go); });
  busy += 1;
  try { await bring(); } finally { busy -= 1; back -= 1; queue.shift()?.(); }
}
/** Pictures on their way back. */
export const comingBack = () => back;

/** One that did not come is asked for again after this, for as long as it is drawn. */
const AGAIN_MS = 20_000;
function fetchBack(texture: Texture, h: Held) {
  h.coming ??= inTurn(() => h.copy.bring()).catch((error) => console.warn('A picture did not come back:', error)).then(async () => {
    if (!h.copy.here()) await new Promise((r) => { setTimeout(r, AGAIN_MS); });
    h.coming = null;
  });
  void h.coming.then(() => { texture.needsUpdate = true; });
}

interface Backend { updateTexture(texture: Texture, options: object): void }
/** The card that draws now, and the one each picture was last sent to. */
let card: Backend | null = null;
const sentTo = new WeakMap<Texture, Backend>();
/** Over three's own upload, for each device it is given. */
export function installLetGo(backend: Backend) {
  const upload = backend.updateTexture;
  card = backend;
  backend.updateTexture = function updateTexture(texture, options) {
    const h = held.get(texture.source);
    if (h && !h.copy.here()) { fetchBack(texture, h); return; }
    upload.call(this, texture, options);
    if (h) { sentTo.set(texture, backend); h.copy.drop(); }
  };
}

/** Whether what is drawn from `texture` now shows its picture. Where it is away it is sent for: ask again each frame. */
export function canDraw(texture: Texture): boolean {
  const h = held.get(texture.source);
  if (!h || h.copy.here() || sentTo.get(texture) === card) return true;
  if (!h.coming) fetchBack(texture, h);
  return false;
}

/** Lends `use` the picture of `texture` to paint from: at once where the page has it, else unpacked anew and closed after. */
export async function lendPicture(texture: Texture, use: (picture: HTMLImageElement | ImageBitmap) => void): Promise<void> {
  const h = held.get(texture.source);
  if (!h || h.copy.here()) { use(texture.image as HTMLImageElement); return; }
  const picture = await h.copy.read!() as ImageBitmap;
  try { use(picture); } finally { picture.close(); }
}

/** `read`, once for all who ask while it runs: what brings back several pictures at a time. */
export function together<T>(read: () => Promise<T>): () => Promise<T> {
  let now: Promise<T> | null = null;
  return () => (now ??= read().finally(() => { now = null; }));
}

/** The copy of a texture whose image is one unpacked picture. `again` unpacks it once more. */
export function pictureCopy({ source }: Pick<Texture, 'source'>, again: () => Promise<unknown>): Copy {
  let gone: unknown = null;
  return {
    here: () => source.data !== gone,
    drop() {
      const picture = source.data as { width: number; height: number; close?(): void };
      source.data = gone = { width: picture.width, height: picture.height };
      picture.close?.();
    },
    async bring() { source.data = await again(); },
    read: again,
  };
}

interface Part { data: ArrayBufferView | null }
/** The copy of a texture made of `parts` of data (an array's image, a packed picture's mips), which `again` reads anew. */
export function dataCopy(parts: readonly object[], again: () => Promise<readonly ArrayBufferView[]>): Copy {
  const of = parts as Part[];
  return {
    here: () => of.every((p) => p.data !== null),
    drop() { for (const p of of) p.data = null; },
    async bring() {
      const came = await again();
      if (came.length !== of.length) throw new Error('it is not the picture that went'); // what stands in for one that could not be had
      came.forEach((data, i) => { of[i]!.data = data; });
    },
  };
}

/** The same bytes kept by the browser outside the page, for data no file gives back. */
export function parkedCopy(parts: readonly { data: Uint8Array<ArrayBuffer> }[]): Copy {
  const kept = parts.map((p) => new Blob([p.data]));
  return dataCopy(parts, () => Promise.all(kept.map(async (b) => new Uint8Array(await b.arrayBuffer()))));
}
