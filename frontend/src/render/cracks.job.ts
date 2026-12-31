// cracks.job.ts: the block that every mended thing's cracks are cut from (mendedGold.ts).
import type { Tell } from '../utils/helper.worker.ts';
import { crackBlock } from './crackBlock.ts';

export const job = (asked: [number, number], tell: Tell) => { const block = crackBlock(...asked); tell(block, [block.buffer]); };
