// shapes.ts: which shapes the missions' places are furnished with are made in a worker as the game loads (stock.ts), in two loads: what stands at home first.
import { reef } from './bell/reef.ts';
import { rock } from './rocks.ts';
import { face, solid } from './maps/skull.ts';
import { arcs, signs, steps, court, ways } from './mend/ringShapes.ts';
import { close, far, slabbed } from './mend/sealShapes.ts';
import { packAll } from './stock.ts';

const SEEDS = [0, 1, 2, 3];
export const LOADS = {
  homeShapes: () => packAll([...Object.values(signs), ...Object.values(arcs), steps, court, ways, ...SEEDS.map((s) => rock(s))]),
  farShapes: () => packAll([far, slabbed, close, reef, face, solid]),
};
