import React from "react";
import { useFrame } from "@react-three/fiber";
export default async (kit: any) => {
  const at = (p: string) => import(/* @vite-ignore */ p);
  const { default: base } = await at('/@fs/tmp/draw/marsh3.tsx') as any;
  const land = await base(kit);
  const [{ AirLife }, { readGround }, { surfaceBlockAt }, { skyFrameRef }] = await Promise.all(['/src/render/airNode.ts', '/src/render/groundMapNode.ts', '/src/world/climate.ts', '/src/render/mood.ts'].map(at)) as any;
  const life = new AirLife(), [x, , z] = process.env.AT!.split(',').map(Number), g = (a: number, b: number) => surfaceBlockAt(a, b).groundY;
  readGround(g, x, z, 4000);
  const Life = () => { useFrame(({ camera }, delta) => life.update({ eye: camera.position, delta, tier: 'high', sky: skyFrameRef.current, groundAt: g })); return <primitive object={life.group} />; };
  return <><group>{land}</group><Life /></>;
};
