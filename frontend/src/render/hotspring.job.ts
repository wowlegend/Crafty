// hotspring.job.ts: shapes a warm spring's stone and water (world/hotspring.ts), once, a quarter of a second of work: every spring is of one design.
import type { Tell } from '../utils/helper.worker.ts';
import { pools, stoneOf, waterOf } from '../world/hotspring.ts';

export const shaped = () => ({ near: stoneOf(0), far: stoneOf(1), solid: stoneOf(2), water: waterOf(), pools: pools() });
export type SpringShapes = ReturnType<typeof shaped>;
export const job = (_: unknown, tell: Tell) => {
  const all = shaped();
  tell(all, [all.near, all.far, all.solid, all.water].flatMap((s) => [s.position.buffer, s.normal.buffer, s.own.buffer, s.run.buffer, s.index.buffer]) as ArrayBuffer[]);
};
