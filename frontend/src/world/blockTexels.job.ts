// blockTexels.job.ts: fetches and unpacks the blocks' texels for the page (blockTexels.ts).
import type { Tell } from '../utils/helper.worker.ts';
import { readTexels } from './texelFile.ts';

export const job = async (url: string, tell: Tell) => { const texels = await readTexels(url); tell(texels, texels ? [texels.buffer] : []); };
