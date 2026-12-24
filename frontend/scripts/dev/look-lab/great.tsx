import React from "react";
// KIND, FAR (metres out), SIDE (radians off its front), UP (height looked at), EYE (height over the ground there)
export default async ({ world }: any) => {
  const at = (p: string) => import(/* @vite-ignore */ p);
  const [{ landmarksInSight, greatOnesFound }, { surfaceBlockAt }] = await Promise.all(['/src/world/landmarkField.ts', '/src/world/climate.ts'].map(at)) as any;
  const kind = process.env.KIND!; let best: any = null;
  for (let i = 0; i < 160 && !best; i++) { const a = i * 2.4, r = 300 * Math.sqrt(i); while (!greatOnesFound(Math.cos(a) * r, Math.sin(a) * r, 50)); for (const m of landmarksInSight(Math.cos(a) * r, Math.sin(a) * r, [], null)) if (m.kind === kind && !best && (!process.env.LAND || m.biome === process.env.LAND)) best = { ...m }; }
  if (!best) throw new Error('none of ' + kind);
  const g = (x: number, z: number) => surfaceBlockAt(x, z).groundY;
  const far = +(process.env.FAR ?? 60), a = best.yaw + Math.PI + +(process.env.SIDE ?? 0.4), x = best.x + Math.sin(a) * far, z = best.z + Math.cos(a) * far;
  console.warn('GREAT', kind, best.biome, best.x, best.y, best.z, g(x, z));
  const eye = [x, Math.max(g(x, z) + 2, best.y + +(process.env.EYE ?? 2.4)), z], look = [best.x, best.y + +(process.env.UP ?? 14), best.z]; console.warn('POSE', JSON.stringify({ position: eye.map((v) => +v.toFixed(1)), lookAt: look.map((v) => +v.toFixed(1)) }));
  return world({ x, z, eye: [x, Math.max(g(x, z) + 2, best.y + +(process.env.EYE ?? 2.4)), z], look: [best.x, best.y + +(process.env.UP ?? 14), best.z], hour: +(process.env.HOUR ?? 10), tier: 'high' });
};
