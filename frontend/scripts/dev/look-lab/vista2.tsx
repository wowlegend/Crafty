export default async ({ world }: any) => {
  const at = (p: string) => import(/* @vite-ignore */ p);
  const [{ useGameStore }, { seedClimate, surfaceBlockAt }] = await Promise.all(['/src/store/useGameStore.tsx', '/src/world/climate.ts'].map(at)) as any;
  const seed = 12345 + (process.env.OLD ? 0 : +(process.env.LAND ?? 1) * 0x100000000); useGameStore.setState({ worldSeed: seed }); seedClimate(seed);
  const v = process.env.AT!.split(',').map(Number); let [x, y, z, a, b, c] = v;
  if (process.env.OVER) { y = Math.max(28, surfaceBlockAt(x, z).groundY) + y; b = Math.max(28, surfaceBlockAt(a, c).groundY) + b; }
  console.warn('POSE', JSON.stringify({ position: [x, +y.toFixed(1), z], lookAt: [a, +b.toFixed(1), c] }));
  const { crownLive } = await at('/src/world/crown.ts') as any; if (process.env.MENDED) Object.defineProperty(crownLive, 'mended', { get: () => +process.env.MENDED!, set() {} });
  if (process.env.RAMP) { let n = 0; const from = +process.env.RAMP; Object.defineProperty(crownLive, 'mended', { get: () => { n += 1; if (n % 20 === 0) console.warn('CALLS', n); return n < from ? 4 / 6 : Math.min(1, 4 / 6 + (n - from) * 0.03); }, set() {} }); }
  if (process.env.STRUCK) { const { struck } = await at('/src/world/crownFall.ts') as any, [piece, since, force] = process.env.STRUCK.split(',').map(Number); Object.assign(struck, { piece: piece === 9 ? 4 : piece, all: piece === 9, force }); Object.defineProperty(struck, 'since', { get: () => since, set() {} }); }
  if (process.env.AIRT) (globalThis as any).__craftyAir = +process.env.AIRT;
  if (process.env.BEAST) { const { islebackLive } = await at('/src/world/islebackHere.ts') as any; islebackLive.clock = +process.env.BEAST; }
  if (process.env.DRIFT) { const { cloudLive } = await at('/src/render/cloudShape.ts') as any, [dx, dz] = process.env.DRIFT.split(',').map(Number); cloudLive.x = dx; cloudLive.z = dz; }
  if (process.env.BOW) { const { skyWeather } = await at('/src/render/skyWeather.ts') as any; Object.defineProperty(skyWeather, 'wetness', { get: () => 0.7, set() {} }); }
  if (process.env.SUB) useGameStore.setState({ submerged: true });
  if (process.env.HOLD) { const { holdWeather } = await at('/src/render/weatherFront.ts') as any; holdWeather(process.env.HOLD); }
  if (process.env.STORM) { const { skyWeather } = await at('/src/render/skyWeather.ts') as any; Object.assign(skyWeather, { kind: 'storm', storm: 0.9, cover: 0.3, deck: 0.75, anvil: 1, cirrus: 0, rain: 1, fog: 0.1, wetness: 1, ...JSON.parse(process.env.WX ?? '{}') }); }
  return world({ x, z, eye: [x, y, z], look: [a, b, c], hour: +(process.env.HOUR ?? 10), tier: process.env.TIER ?? 'high' });
};
