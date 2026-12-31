// newcomer.ts: how gently a world open to strangers treats who is new. Its night is as strong as the middle one of those there, and whoever falls
// rises beside the fire that this night is at.
import { story } from './road.ts';

/** How much of a blow reaches a hero of `level`. */
export const spares = (level: number) => (!story.strangers ? 1 : Math.min(1, 0.3 + 0.1 * Math.max(0, level - 1)));
/** Nothing hurts whoever rose or came in for so long, ms. */
export const safeMs = () => (!story.strangers ? 5000 : 12_000);
