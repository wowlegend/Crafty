// gear.js: what this player has found to travel with, and whether they have flown: { glider, flown }. Theirs, not the
// world's: every friend finds their own, and a guest takes it home (saved in the progression slice).

export const GEAR = Object.freeze(['glider', 'flown']);

/** A saved record made safe. */
export const liveGear = (raw) => Object.fromEntries(GEAR.filter((k) => raw?.[k] === true).map((k) => [k, true]));
