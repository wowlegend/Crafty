// A world whose story has been told to its end (src/game/road.ts): what is left on the screen then is the player's own to choose.
import { PIECES } from '../../src/game/story.ts';

const all = <T>(of: T) => Object.fromEntries(PIECES.map((id) => [id, of]));
export const TOLD = { questSpine: { index: 3 }, hearthLit: true, bossTier: 1, missions: { ...all({ done: true }), mend: { ring: all(true) } } };
