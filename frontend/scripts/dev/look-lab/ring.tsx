import { Physics } from '@react-three/rapier';
// The broken ring before the Hearth, with JOINED pieces home.
export default async (all: any) => {
  const at = (p: string) => import(/* @vite-ignore */ p);
  const base = (await import(/* @vite-ignore */ '/tmp/draw/vista2.tsx')).default;
  const el = await base(all);
  const [{ HomeRingScene }, { stockUp }, { PARTS }] = await Promise.all(['/src/missions/mend/RingView.tsx', '/src/missions/stockUp.ts', '/src/missions/mend/ringShapes.ts'].map(at)) as any;
  await stockUp('homeShapes');
  const n = +(process.env.JOINED ?? 0), ring = { done: (id: string) => PARTS.indexOf(id) < n, age: (id: string) => (PARTS.indexOf(id) < n ? Infinity : -1), onWhole() {} };
  const { useGameStore } = await at('/src/store/useGameStore.tsx') as any; const v = process.env.AT!.split(',').map(Number);
  useGameStore.setState({ playerPosition: { x: v[0], y: v[1], z: v[2] } });
  return <>{el}<Physics paused><HomeRingScene ring={ring} /></Physics></>;
};
