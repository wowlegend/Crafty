// earth.ts: what the ground is made of where something heavy comes down on it: the dust it gives, its crumbs, and how dark it is underneath.
import { footstepTypeAt } from '../world/climate.js';

export interface Earth { dust: number; crumbs: number; under: number }
const EARTHS: Readonly<Partial<Record<string, Earth>>> = Object.freeze({
  grass: { dust: 0xb8a67e, crumbs: 0x8a744e, under: 0x40342a },
  dirt: { dust: 0xb39a74, crumbs: 0x7a5f42, under: 0x3a2c20 },
  sand: { dust: 0xe0c898, crumbs: 0xcdb27c, under: 0x7d6442 },
  snow: { dust: 0xf2f6fc, crumbs: 0xe8eef6, under: 0x6a7f96 },
});
export const ROCK: Earth = { dust: 0xb5b0a8, crumbs: 0x8a8781, under: 0x35322f };
export const earthAt = (x: number, z: number, y: number): Earth => EARTHS[footstepTypeAt(x, z, y)] ?? ROCK;
