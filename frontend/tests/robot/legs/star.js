// A star is seen to fall by night, walked to and picked up.
import { seedClimate } from '../../../src/world/climate.js';

export const star = {
  name: 'star', does: 'a star that falls at night is walked to and picked up before the sun has it', limit: 500,
  async play(p, { S, body, eyes }) {
    seedClimate(S().worldSeed);
    // The fall is what is tried here, not the nights before it: the clock is set to the dusk of the third.
    window.useGameStore.setState({ gameTime: 2 * 1200 + 606, isDay: false, nightCount: 3 });
    await p.seconds(2);
    const near = () => eyes().stars();
    // The nearest of this night's: one a kilometre off is a race with the sun, and a robot that stops for every fight on the way loses it.
    const b = body(), off = (q) => Math.hypot(q.x - b.x, q.z - b.z), s = near().sort((q, r) => off(q) - off(r))[0], far = Math.round(off(s)), coins = S().coins ?? 0;
    await p.until(() => near().some((q) => q.key === s.key && q.age > 0), 400, 'the nearest star to fall');
    await p.picture('star-falls');
    await p.seconds(3);
    await p.picture('star-lies');
    await p.walk(s, { within: 14, limit: 300, what: 'the star' });
    await p.picture('star-near');
    await p.walk(s, { within: 1.2, limit: 40, what: 'the star itself' });
    await p.until(() => (S().travelGear?.stars ?? 0) > 0, 6, 'to have the star');
    await p.picture('star-taken');
    return { far, stars: S().travelGear.stars, coins: (S().coins ?? 0) - coins };
  },
};
