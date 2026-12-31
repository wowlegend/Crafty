export default async ({ world }: any) => {
  const at = (p: string) => import(/* @vite-ignore */ p);
  const [{ useGameStore }, { seedClimate, surfaceBlockAt }, { BLOCK_ID }] = await Promise.all(['/src/store/useGameStore.tsx', '/src/world/climate.ts', '/src/world/blockIds.ts'].map(at)) as any;
  const seed = 12345 + 0x100000000; seedClimate(seed);
  const [x, y, z, a, b, c] = process.env.AT!.split(',').map(Number), L = Math.hypot(a - x, b - y, c - z), d = [(a - x) / L, (b - y) / L, (c - z) / L];
  let t = 2; while (t < 60 && y + d[1] * t > surfaceBlockAt(Math.floor(x + d[0] * t), Math.floor(z + d[2] * t)).groundY + 1) t += 0.25;
  const hit = [x + d[0] * t, y + d[1] * t, z + d[2] * t].map(Math.floor), edits = new Map<string, number>();
  const side = [-d[2], 0, d[0]];
  for (let k = -1; k < 4; k++) for (let s = -1; s <= 1; s++) for (let v = 0; v < 3; v++) edits.set(`${Math.floor(hit[0] + d[0] * k + side[0] * s)}_${hit[1] + v}_${Math.floor(hit[2] + d[2] * k + side[2] * s)}`, 0);
  const ore = [BLOCK_ID.gold, BLOCK_ID.iron, BLOCK_ID.diamond];
  for (let n = 0; n < 6; n++) edits.set(`${Math.floor(hit[0] + d[0] * 4 + side[0] * (n % 3 - 1))}_${hit[1] + (n > 2 ? 2 : 0)}_${Math.floor(hit[2] + d[2] * 4 + side[2] * (n % 3 - 1))}`, ore[n % 3]);
  console.warn('DIG', t, hit.join(), edits.size, ore.join());
  useGameStore.setState({ worldSeed: seed, _worldEditsPending: true, worldBlocks: process.env.WHOLE ? new Map() : edits });
  const near = +(process.env.NEAR ?? 7), e = [hit[0] + 0.5 - d[0] * near, hit[1] + 1.8 - d[1] * near * 0.4, hit[2] + 0.5 - d[2] * near];
  return world({ x: e[0], z: e[2], eye: e, look: [hit[0] + 0.5, hit[1] + 1.4, hit[2] + 0.5], hour: +(process.env.HOUR ?? 10), tier: "high" });
};
