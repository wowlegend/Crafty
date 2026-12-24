// on.ts: whether a lord ends each night. `?lords=1` for now.
export const lordsOn = typeof location !== 'undefined' && new URLSearchParams(location.search).get('lords') === '1';
