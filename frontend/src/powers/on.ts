// on.ts: whether the new powers are in this game. While they are being built they come with `?powers` in the address
// (`?powers=steel` wears a family of runes, build.ts wearNamed).
export const powersAsked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('powers');
export const powersOn = powersAsked !== null;
