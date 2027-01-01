// book.worker.ts: the storybook's slow work, off the page (book/brush.ts asks): a frame as the card had it becomes a small picture to keep, a picture becomes the
// strokes that paint it, and the strokes become the painting.
import { lay, painted, type Painting } from '../book/paint.ts';
import { drawScene, SCENE } from '../book/scene.ts';
import { small, worthKeeping } from '../book/frame.ts';
import type { Frame } from '../render/snapshot.ts';

export type Asked = { id: number } & ({ job: 'keep'; frame: Frame } | { job: 'paint'; seed: number; blob?: Blob; scene?: string } | { job: 'lay'; painting: Painting });
export interface Picture { blob: Blob; w: number; h: number }
/** A canvas holds so many strokes well: broad, or for a picture that stands upright. */
const PAINTED = { wide: 1200, tall: 800 };

/** A frame as a JPEG to keep, or null where there is nothing to be seen on it. */
async function keep(frame: Frame): Promise<Picture | null> {
  const image = small(frame);
  if (!worthKeeping(image)) return null;
  const sheet = new OffscreenCanvas(image.w, image.h), pixels = new ImageData(image.w, image.h);
  pixels.data.set(image.rgba);
  sheet.getContext('2d')!.putImageData(pixels, 0, 0);
  return { blob: await sheet.convertToBlob({ type: 'image/jpeg', quality: 0.86 }), w: image.w, h: image.h };
}
async function paint({ blob, scene, seed }: { blob?: Blob; scene?: string; seed: number }) {
  let w: number = SCENE.w, h: number = SCENE.h, ctx;
  if (blob) {
    const it = await createImageBitmap(blob);
    w = Math.min(it.width, it.height > it.width ? PAINTED.tall : PAINTED.wide); h = Math.round(w * it.height / it.width);
    ctx = new OffscreenCanvas(w, h).getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(it, 0, 0, w, h);
    it.close();
  } else {
    ctx = new OffscreenCanvas(w, h).getContext('2d')!;
    drawScene(ctx, scene ?? '', seed);
  }
  return painted(ctx.getImageData(0, 0, w, h).data, w, h, seed);
}

function laid(painting: Painting) {
  const canvas = new OffscreenCanvas(painting.w, painting.h);
  lay(canvas.getContext('2d')!, painting);
  return canvas.transferToImageBitmap();
}

const page = self as unknown as { onmessage: (e: MessageEvent<Asked>) => void; postMessage(m: object, take?: Transferable[]): void };
page.onmessage = async ({ data }) => {
  try {
    if (data.job === 'keep') page.postMessage({ id: data.id, made: await keep(data.frame) });
    else if (data.job === 'lay') { const made = laid(data.painting); page.postMessage({ id: data.id, made }, [made]); }
    else { const made = await paint(data); page.postMessage({ id: data.id, made }, [made.strokes.buffer]); }
  } catch (err) { page.postMessage({ id: data.id, failed: String(err) }); }
};
