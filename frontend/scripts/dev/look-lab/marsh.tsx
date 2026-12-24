import React from "react";
export default async (kit: any) => {
  const at = (p: string) => import(/* @vite-ignore */ p);
  const { default: vista } = await at('/@fs/tmp/draw/vista2.tsx') as any;
  const land = await vista(kit);
  const [{ LightMotes }, { readGround }, { surfaceBlockAt }] = await Promise.all(['/src/render/LightMotes.tsx', '/src/render/groundMapNode.ts', '/src/world/climate.ts'].map(at)) as any;
  const [x, , z] = process.env.AT!.split(',').map(Number);
  readGround((a: number, b: number) => surfaceBlockAt(a, b).groundY, x, z, 4000);
  return <><group>{land}</group><LightMotes count={140} /></>;
};
