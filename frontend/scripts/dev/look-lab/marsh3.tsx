export default async (kit: any) => {
  const at = (p: string) => import(/* @vite-ignore */ p);
  const { default: vista } = await at('/@fs/tmp/draw/vista2.tsx') as any;
  const land = await vista(kit);
  const { breathe } = await at('/src/render/countryAir.ts') as any; breathe(Array(9).fill(process.env.BIOME ?? 'plains'), 29, 28, Infinity);
  return land;
};
