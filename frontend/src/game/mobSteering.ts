// mobSteering.ts: which cell of its 9x9 a mob's path leads to, from where it means to go. That is the player for a chaser and
// away from them for an archer that backs off, so the path never overrides what the mind chose (workers/ai.worker.ts).
import { gridOrigin, cellOf } from './localPath.ts';

const inGrid = (g: number) => Math.max(0, Math.min(8, g));

export function steerGoalCell(targetX: number, targetZ: number, mobX: number, mobZ: number) {
  return { gx: inGrid(cellOf(targetX, gridOrigin(mobX))), gz: inGrid(cellOf(targetZ, gridOrigin(mobZ))) };
}
