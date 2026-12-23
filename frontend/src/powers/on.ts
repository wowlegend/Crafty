// on.ts: `?powers=steel` in the address wears a whole family of runes, for trying one before it is found (build.ts wearNamed).
export const powersAsked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('powers');
