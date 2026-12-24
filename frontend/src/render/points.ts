/** Of the points a frame would shade, how many it does, when a perf probe or `?points=0.67` says so; undefined, and the frame's own size does (pixelBudget.ts). */
const POINTS = Number(new URLSearchParams(globalThis.location?.search ?? '').get('points')) || undefined;
export const pointsShare = (): number | undefined => {
  const asked = globalThis.window?.__craftyShare ?? POINTS;
  return asked === undefined ? undefined : Math.min(1, Math.max(0.25, asked));
};
