// thuds.ts: something heavy comes down on the ground, or is thrown against a wall. Whoever knows of it says so here, once, where and how
// heavy; the dust, the sound and the shudder come from who listens (FightHero.tsx).
import type { Vec3 } from './types.ts';

/** `weight`: 1 a man's body, 3 a giant's foot. `wall`: the way out of the wall it struck. `loud`: nobody else has sounded it.
 *  `rolls`: the ground cracks under it, and its shock runs out over the ground this far, metres; `hot`: with fire in the cracks. */
export interface Thud { at: Vec3; weight: number; wall?: Vec3; loud?: boolean; rolls?: number; hot?: boolean }
const heard = new Set<(t: Thud) => void>();
export function onThud(f: (t: Thud) => void): () => void { heard.add(f); return () => { heard.delete(f); }; }
export function thud(t: Thud) { for (const f of heard) f(t); }
