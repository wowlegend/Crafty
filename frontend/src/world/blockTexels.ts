// blockTexels.ts: the blocks' texels, painted when the game is built and not when it starts, where painting them would hold the
// main thread a quarter of a second just as the world wants to appear. A build writes 76 KB beside the code (vite.config.js
// bakeBlockTexels), the same to the byte; where that file is not there or did not come, proceduralTextures.ts paints them.
// This module loads with the title, so it imports no three.
import bakedUrl from './blockTexelsUrl.ts';
import { helper } from '../utils/helpers.ts';
import { keepTexels, readTexels, type Bytes } from './texelFile.ts';

/** Fetches the baked texels; resolves when they are here or are known not to come. Never rejects. Unpacked on the page they were a sixth of a second of it
 *  just after Start. */
export async function loadBlockTexels(url = bakedUrl) {
  if (!url) return;
  try {
    if (typeof Worker === 'undefined') { keepTexels(await readTexels(url)); return; }
    const w = helper('texels');
    keepTexels(await new Promise<Bytes | null>((done, lost) => {
      w.onmessage = ({ data }: MessageEvent<Bytes | null>) => done(data);
      w.onerror = lost;
      w.postMessage(new URL(url, location.href).href);
    }));
  } catch { /* painted instead */ }
}
