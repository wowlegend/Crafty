import { useSyncExternalStore } from 'react';
import { subscribeActive, getActiveSnapshot } from './inputState.ts';

/** Whether the game has the input (inputState.ts `active`), for React: it changes at a player's own gesture and never by the frame. */
export const useActiveInput = () => useSyncExternalStore(subscribeActive, getActiveSnapshot);
