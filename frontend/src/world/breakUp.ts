// Which of the blocks a worker message removed are seen to fall apart (scatter/scatter.ts). A lone removal's block_broken breaks its block; a
// batched one answers with every block it took (terrain.worker.ts edit_cells), up to 64 for the Delete Tool, so only the first few do, and
// into fewer pieces each.
import { GameMethods } from '../GameMethods.ts';
import type { FromLand } from './landMessages.ts';

const MOST = 12;

// A friend's batch comes as one block_broken a cell.
let since = -Infinity, broken = 0;

export function breakUp({ type, payload }: FromLand) {
    const { scatter } = GameMethods;
    if (!scatter) return;
    if (type === 'block_broken') {
        const now = performance.now();
        if (now - since > 250) { since = now; broken = 0; }
        if (++broken <= MOST) scatter.breakUp(payload.blockType, payload.color, payload.x, payload.y, payload.z, broken > 3 ? 0.5 : 1);
    }
    else if (type === 'cells_edited' && payload.broken) {
        const seen = payload.broken.slice(0, MOST), share = Math.min(1, 6 / seen.length);
        for (const b of seen) scatter.breakUp(b.blockType, b.color, b.x, b.y, b.z, share);
    }
}
