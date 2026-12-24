export default async ({ world }: any) => {
  const at = (p: string) => import(/* @vite-ignore */ p);
  const [{ useGameStore }, { seedClimate, surfaceBlockAt }] = await Promise.all(['/src/store/useGameStore.tsx', '/src/world/climate.ts'].map(at)) as any;
  const seed = 12345 + (process.env.OLD ? 0 : 0x100000000); useGameStore.setState({ worldSeed: seed }); seedClimate(seed);
  const v = process.env.AT!.split(',').map(Number); let [x, y, z, a, b, c] = v;
  if (process.env.OVER) { y = Math.max(28, surfaceBlockAt(x, z).groundY) + y; b = Math.max(28, surfaceBlockAt(a, c).groundY) + b; }
  console.warn('POSE', JSON.stringify({ position: [x, +y.toFixed(1), z], lookAt: [a, +b.toFixed(1), c] }));
  return world({ x, z, eye: [x, y, z], look: [a, b, c], hour: +(process.env.HOUR ?? 10), tier: process.env.TIER ?? 'high' });
};
