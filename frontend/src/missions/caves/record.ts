// record.ts: what a world keeps of a cave, for who asks without the missions (ui/map/places.ts).

/** Somebody has been in, or its guard has fallen. */
export const BEEN = 1, WON = 2;
export const recordOf = (raw: unknown): number => (raw === BEEN || raw === WON ? raw : 0);
