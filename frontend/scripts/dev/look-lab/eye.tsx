export default async ({ world }: any) => {
  const E = process.env;
  if (E.PASSES) { const off = new Set(E.PASSES.split(',')); (globalThis as any).__craftyPasses = off; if ((globalThis as any).window) (globalThis as any).window.__craftyPasses = off; }
  const [{ useGameStore }, { seedClimate }, { holdWeather }, { underLaw }] = await Promise.all(['/src/store/useGameStore.tsx', '/src/world/climate.ts', '/src/render/weatherFront.ts', '/src/world/law.ts'].map((p) => import(/* @vite-ignore */ p)));
  const seed = E.SEED ? +E.SEED : underLaw(12345 + +(E.LAND ?? 127) * 0x100000000, (E.LAW ?? "none") as any); useGameStore.setState({ worldSeed: seed }); seedClimate(seed); holdWeather(E.HOLD ?? 'fair');
  const { surfaceBlockAt } = await import('/src/world/climate.ts' as string) as any;
  const at = (t: string) => { const [x, y, z] = t.split(',') as [string, string, string]; return [+x, y.startsWith('+') ? surfaceBlockAt(+x, +z).groundY + 0.5 + +y : +y, +z]; };
  const eye = at(E.EYE!), look = at(E.LOOK!);
  const body = { x: eye[0], y: eye[1], z: eye[2] };
  useGameStore.setState({ playerPosition: body } as any);
  return await world({ x: look[0], z: look[2], eye, look, hour: +(E.HOUR ?? 10), tier: E.TIER ?? 'high' });
};
