// What is seen and heard of a block that the ground's worker says is gone, or set by a friend: it falls apart (scatter/scatter.ts), or settles.
// The player's own pick and hammer have their sound from their verb (world/mineAtHit.ts, world/placeAtHit.ts); a friend's have it here, where they
// are. A lone removal's block_broken breaks its block; a batched one answers with every block it took (terrain.worker.ts edit_cells), up to 64 for
// the Delete Tool, so only the first few do, and into fewer pieces each.
import { GameMethods } from '../GameMethods.ts';
import { breakVoice, placeVoice } from '../audio/voicePick.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { VoiceName } from '../audio/voiceNames.ts';
import { BLOCK_ID } from './blockIds.ts';
import type { BrokenBlock, FromLand } from './landMessages.ts';

const MOST = 12, HEARD = 3;
const sound = (name: VoiceName, b: BrokenBlock) => useGameStore.getState().playSpatialSound?.(name, [b.x + 0.5, b.y + 0.5, b.z + 0.5]);

// A friend's batch comes as one block_broken a cell.
let since = -Infinity, broken = 0;

export function breakUp({ type, payload }: FromLand) {
    const { scatter } = GameMethods;
    if (type === 'block_broken') {
        if (payload.blockType === BLOCK_ID.water) return; // a boulder of the sea bed that is gone leaves its cell empty, and water is no block that falls apart
        const now = performance.now();
        if (now - since > 250) { since = now; broken = 0; }
        if (++broken <= MOST) scatter?.breakUp(payload.blockType, payload.color, payload.x, payload.y, payload.z, broken > 3 ? 0.5 : 1);
        if (payload.source === 'friend' && broken <= HEARD) sound(breakVoice(payload.blockType), payload);
    }
    else if (type === 'friend_built') payload.slice(0, MOST).forEach((b, i) => {
        if (i < 6) scatter?.settle({ x: b.x + 0.5, y: b.y + 0.5, z: b.z + 0.5 }, b.blockType, b.color);
        if (i < HEARD) sound(placeVoice(b.blockType), b);
    });
    else if (type === 'cells_edited' && payload.broken) {
        const seen = payload.broken.slice(0, MOST), share = Math.min(1, 6 / seen.length);
        for (const b of seen) scatter?.breakUp(b.blockType, b.color, b.x, b.y, b.z, share);
    }
}
