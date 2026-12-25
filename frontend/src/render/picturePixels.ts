// picturePixels.ts: a picture's file as its pixels. The browser unpacks one when it is first drawn, there and then: on the page that was a tenth of a second for the
// places' photographs, so a worker of a moment does it (picture.worker.ts).
import PictureWorker from './picture.worker.ts?worker';
import { unpackPicture, type Pixels } from './unpackPicture.ts';

export function picturePixels(url: string): Promise<Pixels> {
  if (typeof Worker === 'undefined') return unpackPicture(url);
  return new Promise<Pixels>((done, fail) => {
    const worker = new PictureWorker(), over = () => { worker.terminate(); };
    worker.onmessage = ({ data }: MessageEvent<Pixels | { error: string }>) => { over(); if ('error' in data) fail(new Error(data.error)); else done(data); };
    worker.onerror = (e) => { over(); fail(new Error(e.message)); };
    worker.postMessage(url);
  });
}
