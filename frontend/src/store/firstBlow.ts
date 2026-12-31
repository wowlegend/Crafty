// firstBlow.ts: what a new player is spared until they have done something. Every megabyte before a first blow loses some of them, and a third of what was
// fetched by then was for later: the ship at the shore, the hens, what a monster drops, the voices of the third night. Whoever has played here before
// has it all at once.
import { EVENTS, on } from '../game/eventBus.ts';
import { useGameStore } from './useGameStore.tsx';

/** Whoever has not struck by then is looking round, and may come to any of it, ms. */
const LONGEST_MS = 120_000;
const DEEDS = [EVENTS.verbUsed, EVENTS.struck, EVENTS.kindle, EVENTS.mobKill, EVENTS.playerHurt] as const;
/** A land where nothing has happened yet. */
const untouched = () => { const s = useGameStore.getState(); return s.hearthLit === false && !s.nightCount; };

let struck: Promise<void> | null = null;
/** Resolves with the first blow, given or taken, or after two minutes; at once in a land where the fire has been lit. Ask it once the world stands: until then no save has said which land this is. */
export const firstBlow = (): Promise<void> => (untouched() ? struck ??= new Promise((go) => {
  const offs = [...DEEDS.map((deed) => on(deed, () => done())), useGameStore.subscribe(() => { if (!untouched()) done(); })];
  const late = setTimeout(() => done(), LONGEST_MS);
  const done = () => { clearTimeout(late); for (const off of offs) off(); go(); };
}) : Promise.resolve());
