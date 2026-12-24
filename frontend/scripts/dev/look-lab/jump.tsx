export default async ({ world }: any) => {
  const at = (p: string) => import(/* @vite-ignore */ p);
  const [{ useGameStore }, { seedClimate }, React, { useFrame, useThree }] = await Promise.all([at('/src/store/useGameStore.tsx'), at('/src/world/climate.ts'), import('react'), import('@react-three/fiber')]) as any;
  const seed = 12345 + (process.env.OLD ? 0 : 0x100000000); useGameStore.setState({ worldSeed: seed }); seedClimate(seed);
  const A = [73, 36.4, 27, 80.8, 36.3, 22.6], B = process.env.AT!.split(',').map(Number); let n = 0;
  const Move = () => { useFrame(({ camera, scene }: any) => { n++; const v = n < +(process.env.JUMP ?? 10) ? A : B; camera.position.set(v[0], v[1], v[2]); camera.lookAt(v[3], v[4], v[5]); camera.updateMatrixWorld(); useGameStore.setState({ playerPosition: { x: v[0], y: v[1], z: v[2] } });
    const l = scene.getObjectByName('land'); if (l && n % 4 === 0) console.warn('LAND', n, l.chunks.size, l.indexCapacity, l.vertexCapacity, l._multiDrawCount); }, -5); return null; };
  const w = await world({ x: A[0], z: A[2], eye: A.slice(0, 3), look: A.slice(3), hour: +(process.env.HOUR ?? 10), tier: 'high' });
  return React.createElement(React.Fragment, null, w, React.createElement(Move));
};
