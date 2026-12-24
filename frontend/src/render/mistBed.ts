// The air of the land round the eye, which render/air.ts makes the hour's air of. Each country has its own: a swamp steams all day, a jungle is
// green and close, a desert's distance is gold with dust, and over snow it is clear and blue. And where the mist lies: it pools in the lowest ground round the eye, not at one height for the whole world: a village on a hill sixty
// metres up has its own valley under it, and so has a pass between two mountains.
import * as THREE from 'three';
import type { BiomeName } from '../world/biomeTable.ts';
import { surfaceBlockAt } from '../world/climate.ts';
import { MIST_FLOOR, type LandAir } from './air.ts';

/** `veil` how much of the mist's full thickness lies there at any hour, `clear` how far one sees of what one would over a meadow, `tone` how far the air takes the country's `tint`. */
type Country = Readonly<{ veil: number; clear: number; tone: number; tint: string }>;
const MEADOW: Country = { veil: 0, clear: 1, tone: 0, tint: '#ffffff' };
const AIRS: Readonly<Partial<Record<BiomeName, Country>>> = {
  swamp: { veil: 0.85, clear: 0.5, tone: 0.6, tint: '#a3b27c' }, jungle: { veil: 1.2, clear: 0.6, tone: 0.5, tint: '#c4dd9a' },
  forest: { veil: 0.1, clear: 0.9, tone: 0.2, tint: '#d3e2b4' }, taiga: { veil: 0.16, clear: 0.85, tone: 0.3, tint: '#c3d8e2' }, snow: { veil: 0.05, clear: 1.1, tone: 0.3, tint: '#cfe4ff' },
  savanna: { veil: 0.05, clear: 0.75, tone: 0.6, tint: '#ecd592' }, desert: { veil: 0.08, clear: 0.5, tone: 0.95, tint: '#f0c78c' }, mesa: { veil: 0.06, clear: 0.6, tone: 0.85, tint: '#e6a87c' },
};
const TINTS = new Map(Object.values(AIRS).map((a) => [a, new THREE.Color(a.tint)])), WHITE = new THREE.Color(1, 1, 1);

/** The air here now: `at` the height the mist lies on, metres. */
export const mistBed: LandAir = { at: MIST_FLOOR, veil: 0, clear: 1, tone: 0, tint: new THREE.Color(1, 1, 1) };
const to: LandAir = { ...mistBed, tint: new THREE.Color(1, 1, 1) };

/** Rings of places looked at round the eye, metres off, so many to a ring, and which from the lowest is the valley's floor: not the very lowest, which may be a pit. */
const RINGS = [70, 150], ROUND = 8, FROM_LOWEST = 2;
const EVERY = 1.5, EASE = 0.25, LEAP = 120;
const found: number[] = [];
const lookRound = (x: number, z: number) => {
  found.length = 0;
  to.veil = to.clear = to.tone = 0; to.tint.setRGB(0, 0, 0);
  for (const [i, r] of RINGS.entries()) for (let k = 0; k < ROUND; k++) {
    const a = ((k + i * 0.5) / ROUND) * Math.PI * 2;
    const { groundY, biome } = surfaceBlockAt(x + Math.cos(a) * r, z + Math.sin(a) * r), air = AIRS[biome] ?? MEADOW, share = 1 / (RINGS.length * ROUND);
    found.push(groundY);
    to.veil += air.veil * share; to.clear += air.clear * share; to.tone += air.tone * share;
    to.tint.add(_c.copy(TINTS.get(air) ?? WHITE).multiplyScalar(Math.max(air.tone, 0.001) * share));
  }
  to.tint.multiplyScalar(1 / Math.max(to.tone, 0.001));
  // What a wet country breathes out hangs where one stands, up a slope as well.
  const low = found.sort((a, b) => a - b)[FROM_LOWEST], here = surfaceBlockAt(x, z).groundY - 3;
  to.at = Math.max(MIST_FLOOR, low + Math.max(0, here - low) * Math.min(1, to.veil * 1.4));
};
const last = { x: Infinity, z: Infinity, wait: 0 }, _c = new THREE.Color();
const settle = (k: number) => {
  for (const n of ['at', 'veil', 'clear', 'tone'] as const) mistBed[n] += (to[n] - mistBed[n]) * k;
  mistBed.tint.lerp(to.tint, k);
};

/** Once a frame: the air goes toward what the land round (x, z) has, and is there at once where the eye has leapt. */
export function settleMist(x: number, z: number, delta: number) {
  last.wait -= delta;
  if (last.wait <= 0) {
    const leapt = Math.hypot(x - last.x, z - last.z) > LEAP;
    last.x = x; last.z = z; last.wait = EVERY;
    lookRound(x, z);
    if (leapt) settle(1);
  }
  settle(Math.min(1, delta * EASE));
}
