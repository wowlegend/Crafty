// picturePixels.ts: a picture's file as its pixels. The browser unpacks one when it is first drawn, there and then: on the page that was a tenth of a second for the
// places' photographs, so a helper does it (picture.job.ts).
import { helper } from '../utils/helpers.ts';
import { unpackPicture, type Pixels } from './unpackPicture.ts';

export function picturePixels(url: string): Promise<Pixels> {
  if (typeof Worker === 'undefined') return unpackPicture(url);
  return new Promise<Pixels>((done, fail) => {
    const worker = helper('picture');
    worker.onmessage = ({ data }: MessageEvent<Pixels>) => { done(data); };
    worker.onerror = (e) => { fail(new Error(e.message)); };
    worker.postMessage(url);
  });
}
