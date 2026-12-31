// AT unused: WHICH breed, HOURs, DIST metres from the herd, RUNFOR seconds already run (0 = they graze), UP eye height
export default async ({ world }: any) => {
  const at = (p: string) => import(/* @vite-ignore */ p), E = process.env;
  const [{ useGameStore }, { seedClimate, surfaceBlockAt }, { herdIn, homeHerd, Roaming, CELL }] = await Promise.all(['/src/store/useGameStore.tsx', '/src/world/climate.ts', '/src/world/herds.ts'].map(at)) as any;
  const seed = 12345 + 0x100000000; useGameStore.setState({ worldSeed: seed }); seedClimate(seed);
  const landAt = (x: number, z: number) => surfaceBlockAt(Math.floor(x), Math.floor(z)), found: any[] = [];
  for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) { const h = herdIn(i, j, seed, landAt); if (h) found.push(h); }
  const count: any = {}; for (const h of found) count[h.breed] = (count[h.breed] ?? 0) + 1;
  const first = homeHerd(seed, landAt); console.warn('BELL home', JSON.stringify(first)); if (first) found.push(first);
  found.sort((p, q) => Math.hypot(p.x, p.z) - Math.hypot(q.x, q.z));
  console.warn('BELL herds of 289 squares', JSON.stringify(count), 'nearest', JSON.stringify(found.slice(0, 6)));
  const h = found.filter((q) => q.breed === (E.WHICH ?? 'lyrehorn'))[+(E.NTH ?? 0)], dist = +(E.DIST ?? 24), a = +(E.SIDEA ?? 0.6), run = +(E.RUNFOR ?? 6);
  const { holdWeather } = await at('/src/render/weatherFront.ts') as any; holdWeather('fair');
  const { cloudLive } = await at('/src/render/cloudShape.ts') as any; cloudLive.x = 6000; cloudLive.z = 4000;
  const x = h.x + Math.sin(a) * dist, z = h.z + Math.cos(a) * dist, y = landAt(x, z).groundY + +(E.UP ?? 1.7);
  const step = Roaming.prototype.step;
  let since = 0;
  Roaming.prototype.step = function (dt: number, who: any) {
    const { getMobGroundLevel } = useGameStore.getState();
    if (!this.went && getMobGroundLevel?.(h.x, h.z) != null) {
      this.went = 1;
      console.warn('BELL ground', [[0, 0], [9, 5], [-14, 7], [20, -11]].map(([p, q]) => `${getMobGroundLevel(h.x + p, h.z + q)?.toFixed(2)} / ${landAt(h.x + p, h.z + q).groundY}`).join(', '));
      const none = [{ x: 1e5, z: 1e5, speed: 0 }];
      if (run) {
        // They have run a good way by now and pass before the eye.
        const go = a + Math.PI / 2, s = Math.sin(go), c = Math.cos(go), back = 12.4 * run - +(E.PAST ?? 12);
        for (const b of this.beasts) { b.x -= s * back; b.z -= c * back; b.floor = b.y = getMobGroundLevel(b.x, b.z) ?? landAt(b.x, b.z).groundY; }
        this.x = this.lx = h.x - s * back; this.z = this.lz = h.z - c * back; this.bend = 0;
        this.run(go, this.x, this.z, 60); this.bend = 0; this.calm = 1e9;
        for (let i = 0; i < run * 30; i++) step.call(this, 1 / 30, none);
      } else for (let i = 0; i < 300; i++) step.call(this, 1 / 30, none);
    }
    if (this.went && (since += 1) % 8 === 1) console.warn('BELL herd at', (this.x - x).toFixed(1), (this.z - z).toFixed(1), this.mode, 'v', this.speed.toFixed(1), 'ys', this.beasts.slice(0, 4).map((b: any) => b.y.toFixed(1)).join(' '), 'gait', this.beasts.slice(0, 4).map((b: any) => b.gait.toFixed(2)).join(' '), 'near', this.beasts.filter((b: any) => Math.hypot(b.x - x, b.z - z) < 26).length);
    return step.call(this, dt, this.went && E.SCARED ? who : [{ x: 1e5, z: 1e5, speed: 0 }]);
  };
  return world({ x, z, eye: [x, y, z], look: [h.x, landAt(h.x, h.z).groundY + +(E.AIM ?? 1.2), h.z], hour: +(E.HOUR ?? 10), tier: E.TIER ?? 'high' });
};
