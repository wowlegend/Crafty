// picture.job.ts: unpacks one picture for the page (picturePixels.ts).
import type { Tell } from '../utils/helper.worker.ts';
import { unpackPicture } from './unpackPicture.ts';

export const job = async (url: string, tell: Tell) => { const made = await unpackPicture(url); tell(made, [made.data.buffer]); };
