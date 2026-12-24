const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
// `?powers=steel` in the address wears a whole family of runes, for trying one before it is found (build.ts wearNamed).
export const powersAsked = asked?.get('powers') ?? null;
/** `?bonds=1`: runes come up out of the ground, two families worn together wake a bond, and some runes have a price. `on` is written by tests alone. */
export const bonds = { on: asked?.get('bonds') === '1' };
