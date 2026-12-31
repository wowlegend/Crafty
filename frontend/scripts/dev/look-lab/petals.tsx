import { useFrame } from '@react-three/fiber';
export default async ({ world }: any) => {
  const at = (p: string) => import(/* @vite-ignore */ p);
  const [{ useGameStore }, { seedClimate, surfaceBlockAt }, { Petals }, { coverMap }, { blow }] = await Promise.all(['/src/store/useGameStore.tsx', '/src/world/climate.ts', '/src/scatter/petals.ts', '/src/render/coverMap.ts', '/src/render/wind.ts'].map(at)) as any;
  const seed = 12345 + 0x100000000; useGameStore.setState({ worldSeed: seed }); seedClimate(seed);
  const petals = new Petals(), [x, y, z, a, b, c] = process.env.AT!.split(',').map(Number), way = (process.env.WAY ?? '34,21,16,24').split(',').map(Number), V = +(process.env.PACE ?? 7.5);
  let t = 0, last = -1, struck = false, said = 0;
  const L = Math.hypot(way[2] - way[0], way[3] - way[1]), ux = (way[2] - way[0]) / L, uz = (way[3] - way[1]) / L, g = (x: number, z: number) => { const h = coverMap.ground(x, z); return Number.isFinite(h) && h > 0 ? h : surfaceBlockAt(x, z).groundY + 1; };
  function Run() {
    useFrame((_, dt) => {
      if (said++ === 0) console.warn('GROUND', g(way[0], way[1]), coverMap.tall(way[0], way[1]), 'end', g(way[2], way[3]), coverMap.tall(way[2], way[3]), dt);
      petals.step(dt); t += dt;
      if (said % 4 === 0) console.warn('PET', t.toFixed(2), petals.next, petals.mesh.visible, coverMap.tall(way[0], way[1]), petals.now.value, petals.until, petals.bloom.share);
      if (process.env.STRIKE) { if (!struck && t > 0.2) { struck = true; blow(way[0], way[1], 4.5); } return; }
      while (last < t - 0.32) { last += 0.32; const s = Math.max(0, last) * V; petals.raise(way[0] + ux * s, g(way[0] + ux * s, way[1] + uz * s), way[1] + uz * s, ux * V, uz * V, 3, 8 + V * 2.4, 0.34); }
    });
    return <primitive object={petals.mesh} />;
  }
  return <>{await world({ x, z, eye: [x, y, z], look: [a, b, c], hour: +(process.env.HOUR ?? 10), tier: process.env.TIER ?? 'high' })}<Run /></>;
};
