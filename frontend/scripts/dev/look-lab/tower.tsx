import { Physics } from '@react-three/rapier';
import * as W from '${CRAFTY:-$PWD}/src/missions/ward.ts';
import { toWorld } from '${CRAFTY:-$PWD}/src/missions/sites.ts';
// COPY=up|down, AT = own frame x,n,z of the eye, then of what it looks at; ROOM found from the eye
export default async ({ world }: any) => {
  const at = (p: string) => import(/* @vite-ignore */ p);
  const [{ TowerScene, TowerFar }, P, { buildNext, models }, { setPlayerPoint }, { useGameStore }] = await Promise.all(['/src/missions/tower/scene.tsx', '/src/missions/tower/plan.ts', '/src/missions/tower/models.ts', '/src/game/playerPoint.ts', '/src/store/useGameStore.tsx'].map(at)) as any;
  const site = W.sitesHere().tower as any, copy = process.env.COPY ?? 'down', v = process.env.AT!.split(',').map(Number);
  const put = (x: number, n: number, z: number) => { const l = P.toCopy(copy, { x, n, z }), w = toWorld(site, l.x, l.z); return [w.x, site.floor + l.h, w.z]; };
  const eye = put(v[0], v[1], v[2]), look = put(v[3], v[4], v[5]);
  console.warn('TOWER', JSON.stringify(site), 'POSE', JSON.stringify({ position: eye.map((q) => +q.toFixed(1)), lookAt: look.map((q) => +q.toFixed(1)) }));
  setPlayerPoint({ x: eye[0], y: eye[1], z: eye[2] }); useGameStore.setState({ playerPosition: { x: eye[0], y: eye[1], z: eye[2] } });
  while (buildNext());
  const w = await world({ x: eye[0], z: eye[2], eye, look, hour: +(process.env.HOUR ?? 10), tier: process.env.TIER ?? 'high' });
  const done = { stone: { ix: 1, iz: 0 }, library: !!process.env.OPEN, works: !!process.env.OPEN, keeper: false, done: false };
  const run: any = { id: 'tower', site: () => site, record: () => done, mine: () => ({ copy, at: { x: v[0], n: v[1], z: v[2] } }), stage(show: any) { show?.(copy); }, before: () => ({ full: 0, edge: 0 }), frame() {}, turnedAt: () => -1e9, sandMs: () => 1900, struck: () => ({ id: '', at: -1e9 }), shut: () => !process.env.OPEN, stone: () => { const s = P.stoneAt({ ix: 1, iz: 0 }, copy); return { x: s.x, n: s.n, z: s.z, fallen: true }; }, body: () => null, wave: () => null };
  return <>{w}<Physics paused><TowerFar run={run} /><TowerScene run={run} /></Physics></>;
};
