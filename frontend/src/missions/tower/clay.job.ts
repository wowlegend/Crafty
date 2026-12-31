// clay.job.ts — makes the tower's big shapes off the page (models.ts asks). One message a shape, by its maker's name.
import type { Tell } from '../../utils/helper.worker.ts';
import { buffersOf, type Lumps } from './clay.ts';
import { CLAY, type ClayName } from './makers.ts';

export const job = (name: ClayName, tell: Tell) => {
  if (!Object.hasOwn(CLAY, name)) return;
  const lumps = CLAY[name]() as Lumps;
  tell({ name, lumps }, buffersOf(lumps));
};
