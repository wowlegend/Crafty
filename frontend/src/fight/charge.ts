// charge.ts: a great blow is held for. The longer the weapon waits, the more goes into it, in three stages that the eye, the ear and the hand are told of.

/** How long the weapon has been back when each stage is reached, ms: the first hardly later than it can be let go at all. */
export const STAGES = [320, 850, 1450] as const;
export type Stage = 1 | 2 | 3;
export const stageOf = (ms: number): 0 | Stage => (ms < STAGES[0] ? 0 : ms < STAGES[1] ? 1 : ms < STAGES[2] ? 2 : 3);
/** How much of all that it can hold is in it, 0 to 1. */
export const filled = (ms: number) => Math.min(1, Math.max(0, ms / STAGES[2]));

/** What a stage gives the blow, times what the first one has: the harm, how far the edge goes and how far it throws whom it meets. A full one does
 *  about as much as the string would have done meanwhile, all at once, and to everyone it goes through. */
export const GIVES: Readonly<Record<Stage, { damage: number; reach: number; push: number }>> = {
  1: { damage: 1, reach: 1, push: 1 }, 2: { damage: 1.35, reach: 1.12, push: 1.2 }, 3: { damage: 1.85, reach: 1.3, push: 1.45 },
};
/** The ground tears open under an axe that was held for, as it flies: how far, m, and how fast it goes there (arms/strike.ts), m/s. */
export const SPLITS = { 2: 4.5, 3: 8.5 } as const, FLIES = 24;
