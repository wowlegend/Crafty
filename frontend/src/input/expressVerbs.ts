// expressVerbs.ts: the keys that are a verb wherever the player aims. What a click means here is verbRouter.ts's to say.
import type { GameState } from '../store/gameState.ts';
import { isInputLive } from './inputLive.ts';

type ExpressVerb = 'cast' | 'melee';
/** By KeyboardEvent.code. */
const EXPRESS_VERBS: Readonly<Partial<Record<string, ExpressVerb>>> = { KeyF: 'cast', KeyT: 'melee' };

/** What this key does now: nothing while input may not act on the world. */
export function routeExpressVerb(code: string, state: Partial<GameState>, active: boolean): ExpressVerb | null {
  const verb = EXPRESS_VERBS[code];
  return verb && isInputLive(state, active) ? verb : null;
}
