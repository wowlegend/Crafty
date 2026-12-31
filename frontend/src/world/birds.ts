// birds.ts: where birds feed, and when they are off. A few dozen sit in the grass together; whoever runs up to them sends the whole flock into the
// air, and they are gone for a while. At dusk a great flock swirls over the land before it goes to sleep. How they look and fly is render/birdLook.ts.
import { hash01 } from '../game/grassVariation.ts';
import type { BiomeName } from './biomeTable.ts';

/** A square of land that may hold a flock, metres, and how far off a flock is still seen. */
export const CELL = 58, SEEN = 116;
/** How many flocks are there at a time, and how many birds in one at the most. */
export const FLOCKS = 5, IN_FLOCK = 26;
/** Seconds in the air till they are out of sight, and till they feed there again. */
export const FLIES = 15, AWAY = 80;
/** One who runs scares them from here, and one who walks from much nearer, metres from the nearest of them. */
const RUN_M = 7.5, WALK_M = 3;

export type Kind = 'dove' | 'lark' | 'finch' | 'parrot' | 'gull' | 'bunting' | 'egret';
/** Metres from tip to tip, the colour of the back and of the wing's end, how many feed together and how far apart they sit. */
export const KINDS: Readonly<Record<Kind, { span: number; back: string; tip: string; count: number; round: number }>> = {
  dove: { span: 0.84, back: '#e9e6e2', tip: '#8f97a8', count: 26, round: 3.4 },
  lark: { span: 0.62, back: '#dcb67c', tip: '#5a4330', count: 26, round: 5 },
  finch: { span: 0.52, back: '#e8b52c', tip: '#24303c', count: 22, round: 4 },
  parrot: { span: 0.95, back: '#d8261c', tip: '#1a55c8', count: 14, round: 4.5 },
  gull: { span: 1.05, back: '#f1f3f4', tip: '#2a2f36', count: 18, round: 6 },
  bunting: { span: 0.56, back: '#f4f1ec', tip: '#3a332e', count: 26, round: 5 },
  egret: { span: 1.25, back: '#fbfbf6', tip: '#efeee6', count: 9, round: 6 },
};
const LIVES: Readonly<Record<BiomeName, Kind>> = {
  snow: 'bunting', taiga: 'finch', plains: 'lark', forest: 'finch', meadow: 'lark', swamp: 'egret', jungle: 'parrot', savanna: 'lark', desert: 'lark', mesa: 'lark',
};

export interface Flock { key: string; x: number; z: number; kind: Kind }
/** The village's own doves, before the fire on the way in from the gate, among the hens (pets/villageLife.ts). */
export const DOVES: Flock = { key: 'village', x: 0.7, z: 2.5, kind: 'dove' };
/** How far the drawn flags of the square stand over the floor that a body walks on, metres (pets/villageAnimals.ts). */
export const FLAGS = 0.12;

/** The flock of a square of land, or null: six squares in ten have one. The village has its doves and no others. */
export function flockIn(cx: number, cz: number, seed: number, biomeAt: (x: number, z: number) => { biome: BiomeName; isWater: boolean; sand: boolean }): Flock | null {
  const of = (n: number) => hash01(cx * 7919 + n * 131, cz * 6101 + n * 17, seed | 0);
  if (of(1) > 0.6) return null;
  const x = (cx + 0.15 + of(2) * 0.7) * CELL, z = (cz + 0.15 + of(3) * 0.7) * CELL;
  if (Math.hypot(x, z) < 34) return null;
  const here = biomeAt(x, z);
  return here.isWater ? null : { key: `${cx}_${cz}`, x, z, kind: here.sand && here.biome !== 'desert' && here.biome !== 'mesa' ? 'gull' : LIVES[here.biome] };
}

/** Whether somebody `far` metres from the middle of a flock, at `speed` metres a second, scares it. */
export const scares = (far: number, speed: number, kind: Kind) => far < KINDS[kind].round + (speed > 3.2 ? RUN_M : speed > 0.4 ? WALK_M : 0.5);

/** How much of the great flock of dusk there is, 0 to 1, by the time of day (0 dawn, 0.25 noon, 0.5 dusk) and the weather. */
export function dusk(day: number, storm: number): number {
  const up = Math.min(1, Math.max(0, (day - 0.415) / 0.03)), down = Math.min(1, Math.max(0, (0.535 - day) / 0.025));
  return Math.min(up, down) * (storm > 0.25 ? 0 : 1);
}
