import { Physics } from '@react-three/rapier';
// WHICH=bell|mirror, AT = own frame x,z,h of the eye, then of what it looks at
export default async ({ world }: any) => {
  const at = (p: string) => import(/* @vite-ignore */ p), which = process.env.WHICH ?? 'mirror';
  const [scene, W, { toWorld }, { useGameStore }, { setPlayerPoint }] = await Promise.all([`/src/missions/${which}/scene.tsx`, '/src/missions/ward.ts', '/src/missions/sites.ts', '/src/store/useGameStore.tsx', '/src/game/playerPoint.ts'].map(at)) as any;
  const site = W.sitesHere()[which]; console.warn('SITE', JSON.stringify(site));
  const [x, z, h, a, c, b] = process.env.AT!.split(',').map(Number), e = toWorld(site, x, z), l = toWorld(site, a, c);
  setPlayerPoint({ x: e.x, y: site.floor + h, z: e.z }); useGameStore.setState({ playerPosition: { x: e.x, y: site.floor + h, z: e.z } });
  const w = await world({ x: e.x, z: e.z, eye: [e.x, site.floor + h, e.z], look: [l.x, site.floor + b, l.z], hour: +(process.env.HOUR ?? 10), tier: process.env.TIER ?? 'high' });
  const rec = { turns: { a: 2, b: 0, c: 1, d: 2 }, first: true, hand: false, court: false, keeper: false, power: false, done: false, tolled: false, warden: false, seen: false } as any;
  useGameStore.setState({ missions: { ...(useGameStore.getState() as any).missions, [which]: rec } } as any);
  const run: any = { id: which, site: () => site, frame() {}, record: () => rec, rungAt: () => -1e9, face: () => -0.6, dug: () => false, wave: () => null, stage() {},
    beams: () => [{ segments: [{ from: { x: -5.9, h: 1.5, z: 8.5 }, to: { x: 0.5, h: 1.5, z: 8.5 } }, { from: { x: 0.5, h: 1.5, z: 8.5 }, to: { x: 0.5, h: 1.5, z: -3.5 } }] }], fx: which === 'mirror' ? { dawn: -1, blaze: -1, over: null } : {} };
  const S = which === 'mirror' ? scene.MirrorScene : scene.BellScene;
  return <>{w}<Physics paused><S run={run} />{scene.BellFar && <scene.BellFar run={run} />}</Physics></>;
};
