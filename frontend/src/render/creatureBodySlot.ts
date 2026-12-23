// creatureBodySlot.js — where MobModel finds a roster creature's body (render/CreatureBody.jsx). The body ships in the
// creature chunk (creatures/creatureChunk.js), which fills this slot before any creature can spawn, so MobModel draws a
// creature with no fetch of its own: a lazy component's failed fetch would reach the app-wide boundary and stay failed
// for the session.
import type { CreatureBody } from './CreatureBody.tsx';

let body: typeof CreatureBody | null = null;

/** Set by the creature chunk when it installs. */
export const setCreatureBody = (component: typeof CreatureBody) => { body = component; };

/** The body component, or null before the creature chunk is in. */
export const creatureBody = () => body;
