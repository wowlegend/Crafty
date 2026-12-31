// on.ts: the Lantern Road hangs in the sky for whoever asks for it (`?road=1`) until it is as good as the rest; `?road=20454` walks the road of that day.
const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('road');
export const roadOn = asked !== null && asked !== '0';
/** The day whose road it is, counted from 1970: the same for everybody in the world. */
export const today = () => (Number(asked) > 1 ? Number(asked) : Math.floor(Date.now() / 86400000));
