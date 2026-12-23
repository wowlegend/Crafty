// gear.ts: what this player has found to travel with, and whether they have flown: { glider, flown }. Theirs, not the
// world's: every friend finds their own, and a guest takes it home (saved in the progression slice).

export const GEAR = ['glider', 'flown'] as const;
/** The hook is a power too (powers.ts), only won and never found. */
export type Gear = { [K in (typeof GEAR)[number]]?: true } & { hook?: undefined };

/** A saved record made safe. */
export const liveGear = (raw: unknown): Gear => Object.fromEntries(GEAR.filter((k) => (raw as Partial<Record<string, unknown>> | null | undefined)?.[k] === true).map((k) => [k, true]));
