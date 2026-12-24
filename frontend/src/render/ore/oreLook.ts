/** What both renderers' ore goes by (oreMaterial.ts, oreNodeMaterial.ts). `grain`: how fine rock and crystal are flecked, a metre; `lines`: the lines a
 *  crystal grew by, radians a metre; `edge`: how wide an edge is worn, metres, and how `pale`; `sunk`: how far up it is dark from the rock it
 *  stands in, of its height; the rest is how much light comes from where. */
export const LOOK = { grain: 6.5, lines: 150, edge: 0.008, pale: 0.55, sunk: 0.4, cloud: 4.6, depth: 0.3, rim: 0.1 } as const;
