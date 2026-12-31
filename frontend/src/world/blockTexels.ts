// blockTexels.ts: the blocks' texels, painted when the game is built and not when it starts, where painting them would hold the
// main thread a quarter of a second just as the world wants to appear. A build writes 76 KB beside the code (vite.config.js
// bakeBlockTexels), the same to the byte; where that file is not there or did not come, proceduralTextures.ts paints them.
// This module loads with the title, so it imports no three.
import bakedUrl from './blockTexelsUrl.ts';
import { helper } from '../utils/helpers.ts';
import { keepTexels, readTexels, type Bytes } from './texelFile.ts';

/** The baked texels, or null where they do not come. Unpacked on the page they were a sixth of a second of it just after Start. */
async function baked(url: string | null) {
  if (!url) return null;
  try {
    if (typeof Worker === 'undefined') return await readTexels(url);
    const w = helper('texels');
    return await new Promise<Bytes | null>((done, lost) => {
      w.onmessage = ({ data }: MessageEvent<Bytes | null>) => done(data);
      w.onerror = lost;
      w.postMessage(new URL(url, location.href).href);
    });
  } catch { return null; }
}

/** Resolves when the texels are here, fetched or painted. With neither it rejects: the blocks would stand black for the whole visit, and the page is opened again (ui/lazyScene.ts). */
export async function loadBlockTexels(url = bakedUrl) {
  keepTexels(await baked(url) ?? await import('./proceduralTextures.ts').then((m) => m.paintBlockTexels()));
}
