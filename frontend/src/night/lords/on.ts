// on.ts: a lord ends each night; `?lords=0` shows a night without one.
export const lordsOn = typeof location === 'undefined' || new URLSearchParams(location.search).get('lords') !== '0';
