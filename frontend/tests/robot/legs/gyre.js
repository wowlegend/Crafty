// A storm walks the desert or the snow: gone to, stepped into, whirled into its eye, its light taken, and out again through the wall, high up.
export const gyre = {
  name: 'gyre', does: 'the walking storm is stepped into, its light is taken in its still eye, and its wall throws one far out again', limit: 460,
  async play(p, { S, body, eyes }) {
    window.useGameStore.setState({ gameTime: 1200 * 1.1, isDay: true });
    const off = (q) => Math.hypot(q.x - body().x, q.z - body().z), nearest = () => eyes().gyre()?.near.filter((q) => q.has && q.key.startsWith('1:')).sort((a, b) => off(a) - off(b))[0];
    await p.until(() => nearest() && eyes().gyre().shows > 0.9, 60, 'a storm that walks');
    const { key, kind } = nearest(), it = () => eyes().gyre().near.find((q) => q.key === key), far = Math.round(off(it())), went = p.now();
    await p.picture('gyre-stands');
    for (let i = 0; i < 12 && eyes().gyre().whirling < 0 && off(it()) > 34; i++) { const q = it(); await p.walk({ x: q.x, y: q.y, z: q.z }, { within: Math.max(30, off(q) * 0.5), limit: 200, what: 'the storm' }); }
    await p.picture('gyre-wall');
    if (eyes().gyre().whirling < 0) { const q = it(); await p.walk({ x: q.x, y: q.y, z: q.z }, { within: 24, limit: 40, what: 'its wall' }).catch(() => {}); }
    const walked = Math.round((p.now() - went) / 1000);
    await p.until(() => eyes().gyre().whirling > 0.4 || !it()?.has, 20, 'to be whirled round');
    const high = Math.round(body().y - it().y);
    await p.picture('gyre-whirled');
    await p.until(() => (S().travelGear?.gyres ?? 0) > 0, 25, 'to take the light in its eye');
    await p.seconds(2.5);
    await p.picture('gyre-eye');
    const q = it(), a = Math.atan2(body().z - q.z, body().x - q.x);
    await p.seconds(3);
    await p.walk({ x: q.x + Math.cos(a) * 24, y: q.y, z: q.z + Math.sin(a) * 24 }, { within: 4, limit: 25, what: 'its wall from inside' }).catch(() => {});
    await p.until(() => eyes().gyre().whirling < 0 && off(it()) > 30, 40, 'to be thrown out of it');
    const thrown = Math.round(body().y - q.y);
    await p.picture('gyre-out');
    return { kind, far, walked, high, thrown };
  },
};
