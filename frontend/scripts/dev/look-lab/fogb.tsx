import React, { Suspense } from "react";
export default async ({ world }: any) => {
  const at = (p: string) => import(/* @vite-ignore */ p);
  const [{ useGameStore }, { seedClimate }, { placesOf }, { mapsSite }, { FogBank }] = await Promise.all(['/src/store/useGameStore.tsx', '/src/world/climate.ts', '/src/missions/maps/places.ts', '/src/missions/maps/where.ts', '/src/missions/maps/props/FogBank.tsx'].map(at)) as any;
  const seed = 12345 + 0x100000000; useGameStore.setState({ worldSeed: seed }); seedClimate(seed);
  const i = placesOf(mapsSite()).isle('sleeper'), [x, y, z, a, b, c] = process.env.AT!.split(',').map(Number);
  console.warn('POSE', JSON.stringify({ isle: [i.x, i.z] }));
  const { islebackLive } = await at('/src/world/isleback.ts') as any; islebackLive.clock = 1000;
  const land = await world({ x: i.x + x, z: i.z + z, eye: [i.x + x, y, i.z + z], look: [i.x + a, b, i.z + c], hour: +(process.env.HOUR ?? 10), tier: process.env.TIER ?? 'high' });
  return <><group>{land}</group><group position={[i.x, 28, i.z]}><Suspense fallback={null}><FogBank r={84} thick={1} /></Suspense></group></>;
};
