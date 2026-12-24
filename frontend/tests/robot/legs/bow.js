// A rainbow stands after the second day's storm: walked to, stepped into, ridden over the land, and paid at its other foot.
export const bow = {
  name: 'bow', does: 'the rainbow after a storm is walked to and ridden to the gold at its other foot', limit: 420,
  async play(p, { S, body, eyes }) {
    // The rainbow is what is tried here, not the day before it: the clock is set to the end of the second day's storm.
    window.useGameStore.setState({ gameTime: 1200 * 1.28, isDay: true });
    const b = body(), off = (q) => Math.hypot(q.x - b.x, q.z - b.z), home = () => eyes().bow()?.near.find((q) => q.key.endsWith('home'));
    await p.until(() => home() && eyes().bow().shows > 0.5, 60, 'a rainbow to stand');
    const q = home(), [near, end] = off(q.a) < off(q.b) ? [q.a, q.b] : [q.b, q.a], far = Math.round(off(near)), coins = S().coins ?? 0, went = p.now();
    let last = null;
    await p.picture('bow-stands');
    await p.walk(near, { within: 14, limit: 200, what: 'the foot of the rainbow' });
    await p.picture('bow-foot');
    if (eyes().bow().riding < 0) await p.walk(near, { within: 3, limit: 40, what: 'the foot itself' });
    const walked = Math.round((p.now() - went) / 1000), health = S().playerHealth;
    await p.until(() => eyes().bow().riding > 0.3, 20, 'to be carried');
    await p.picture('bow-up');
    await p.until(() => { const u = eyes().bow().riding; if (u < 0) p.fail(`let go of at ${JSON.stringify(body())}, last ${JSON.stringify(last)}`); last = { u, ...body() }; return u > 0.55; }, 20, 'to be over its crown');
    const high = Math.round(body().y - near.y);
    await p.picture('bow-crown');
    await p.until(() => (S().travelGear?.bows ?? 0) > 0, 30, 'to be paid at its end');
    await p.seconds(3);
    await p.picture('bow-end');
    const at = body(), miss = Math.round(Math.hypot(at.x - end.x, at.z - end.z));
    if (miss > 25) p.fail(`set down ${miss} m from its other foot`);
    if (S().playerHealth < health - 10) p.fail('hurt by the ride');
    return { far, walked, high, miss, coins: (S().coins ?? 0) - coins };
  },
};
