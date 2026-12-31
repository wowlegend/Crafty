// picture.worker.ts: unpacks one picture for the page (picturePixels.ts).
import { unpackPicture } from './unpackPicture.ts';

self.onmessage = ({ data: url }: MessageEvent<string>) => {
  unpackPicture(url).then((made) => { self.postMessage(made, { transfer: [made.data.buffer] }); }, (e: unknown) => { self.postMessage({ error: String(e) }); });
};
