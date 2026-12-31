// on.ts: which day's Lantern Road hangs in the sky. `?road=20454` is the road of that day: a link to the one a friend walked, and every old day stays open. `?road=0` is none.
const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('road');
export const roadOn = asked !== '0';
/** So many hours until the wind brings five others. */
export const hoursLeft = () => Math.max(1, Math.ceil(24 - (Date.now() / 3600000) % 24));
/** The day whose road it is, counted from 1970: the same for everybody in the world. */
export const today = () => (Number(asked) > 1 ? Number(asked) : Math.floor(Date.now() / 86400000));
