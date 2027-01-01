// dice.ts: chance that falls the same way each time, for what is painted or carved as the page opens and has to be the same thing tomorrow.
/** A roll of dice that falls the same way each time: a page opened again is the same picture. */
export function dice(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
