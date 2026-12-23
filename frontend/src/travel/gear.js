// gear.js: what this player has found to travel with, whether they have flown, and the powers the missions gave them:
// { glider, flown, won: [...] }. Theirs, not the world's: every friend finds their own, and a guest takes it home (saved in
// the progression slice).

export const GEAR = Object.freeze(['glider', 'flown']);

/** The powers the missions give: the mission, and the flag of its record that says it was given. */
const PRIZES = Object.freeze({
  toll: ['bell', 'power'], mirror: ['mirror', 'power'], sunstone: ['mirror', 'done'], glider: ['mirror', 'done'], hook: ['tower', 'done'],
});
const givenBy = (missions, name) => { const [id, flag] = PRIZES[name] ?? []; return missions?.[id]?.[flag] === true; };

/** Whether the player has the power `name`: won by them in any world, or by this world's players. */
export const holds = ({ travelGear, missions }, name) => !!travelGear?.won?.includes(name) || givenBy(missions, name);

/** `gear` with every power that `missions` has given, or only mission `id`'s: the same object when that is no more than it held. */
export function withPrizes(gear, missions, id = null) {
  const won = gear?.won ?? [];
  const more = Object.keys(PRIZES).filter((name) => givenBy(missions, name) && !won.includes(name) && (!id || PRIZES[name][0] === id));
  return more.length ? { ...gear, won: [...won, ...more] } : gear;
}

/** A saved record made safe. */
export function liveGear(raw) {
  const won = Array.isArray(raw?.won) ? Object.keys(PRIZES).filter((name) => raw.won.includes(name)) : [];
  return { ...Object.fromEntries(GEAR.filter((k) => raw?.[k] === true).map((k) => [k, true])), ...(won.length && { won }) };
}
