import React from "react";
// WHICH home cave (0..2) or a field "i,j"; SPOT: a node number (or mouth/gallery/hall) looked from; TO: node looked at; EYE height over the floor; UP height looked at; OFF sideways metres
export default async ({ world, THREE, scene }: any) => {
  const at = (p: string) => import(/* @vite-ignore */ p);
  const [{ homeCaves, cavesNear, floorAt }, { climateNoise }, { setPlayerPoint }] = await Promise.all(['/src/world/caves/where.ts', '/src/world/climate.ts', '/src/game/playerPoint.ts'].map(at)) as any;
  const all = homeCaves(climateNoise()); let cave = all[+(process.env.WHICH ?? 0)]; if (process.env.WHICH?.includes(',')) { const [i, j] = process.env.WHICH.split(',').map(Number); cave = cavesNear(climateNoise(), (i + 0.5) * 256, (j + 0.5) * 256, 120).find((c: any) => c.id === process.env.WHICH); }
  const node = (s: string): number => s === 'mouth' ? cave.roof : s === 'gallery' ? cave.gallery : s === 'hall' ? cave.hall : +s;
  const put = (s: string, up: number, off = 0) => { const v = node(s), i = Math.floor(v), n = cave.nodes[i], m = cave.nodes[Math.min(i + 1, cave.nodes.length - 1)], p = cave.nodes[Math.max(0, i - 1)], l = Math.hypot(m.x - p.x, m.z - p.z), t = v - i; const x = n.x + (m.x - n.x) * t - (m.z - p.z) / l * off, z = n.z + (m.z - n.z) * t + (m.x - p.x) / l * off, y = n.y + (m.y - n.y) * t; return [x, floorAt(cave, x, y + 2, z) + up, z]; };
  const { fungiOf } = await at('/src/world/caves/growth.ts').catch(() => ({})) as any;
  const F = process.env.SPOT?.match(/^f(\d+)$/), fu = F && fungiOf(cave)[+F[1]], d = +(process.env.EYE ?? 1.7), sd = +(process.env.OFF ?? 0);
  const eye = process.env.SPOT === 'out' ? [cave.mouth.x - cave.into.x * d - cave.into.z * sd, cave.mouth.y + 2.2, cave.mouth.z - cave.into.z * d + cave.into.x * sd] : fu ? [fu.x + (fu.n.x * Math.cos(sd) - fu.n.z * Math.sin(sd)) * d, fu.y + +(process.env.UP ?? 1), fu.z + (fu.n.z * Math.cos(sd) + fu.n.x * Math.sin(sd)) * d] : put(process.env.SPOT ?? 'mouth', +(process.env.EYE ?? 1.7), +(process.env.OFF ?? 0)), look = fu ? [fu.x, fu.y + fu.tall * 0.6, fu.z] : put(process.env.TO ?? 'gallery', +(process.env.UP ?? 1.7), +(process.env.OFFTO ?? 0));
  if (process.env.POS) { const P = process.env.POS.split(',').map(Number); eye.splice(0, 3, ...P.slice(0, 3)); look.splice(0, 3, ...P.slice(3)); }
  console.warn('CAVE', all.length, cave.id, 'nodes', cave.nodes.length, 'roof', cave.roof, 'gallery', cave.gallery, 'hall', cave.hall, 'veins', cave.veins.map((v: any) => v.ore).join(' '), 'eye', eye.map((v: number) => v.toFixed(1)).join(' '));
  console.warn('POSE', JSON.stringify({ position: eye.map((v: number) => +v.toFixed(1)), lookAt: look.map((v: number) => +v.toFixed(1)) }));
  const near = [cave];
  if (fu) console.warn('CAVE fungus', JSON.stringify(fu));
  const body = fu || process.env.SPOT === 'out' ? eye : put(process.env.BODY ?? process.env.SPOT ?? 'mouth', 0.9);
  setPlayerPoint({ x: body[0], y: body[1], z: body[2] });
  const land = await world({ x: eye[0], z: eye[2], eye, look, hour: +(process.env.HOUR ?? 10), tier: process.env.TIER ?? 'high' });
  const { CavesScene } = await at('/src/missions/caves/CavesView.tsx') as any;
  return <><group>{land}</group><CavesScene caves={{ near: () => near } as any} /></>;
};
