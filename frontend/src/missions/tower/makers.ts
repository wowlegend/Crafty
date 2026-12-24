// makers.ts — the makers of the tower's big shapes, by name: what clay.worker.ts runs, and models.ts where there is no worker.
import { glassClay } from './glass.ts';
import { thornsClay } from './hazards.ts';
import { insideClay } from './inside.ts';
import { outsideClay } from './outside.ts';
import { chestClay, stoneClay } from './parts.ts';
import { tortoiseClay } from './tortoise.ts';

export const CLAY = { outside: outsideClay, inside: insideClay, great: () => glassClay(true), glass: () => glassClay(), thorns: thornsClay, stone: stoneClay, chest: chestClay, tortoise: tortoiseClay };
export type ClayName = keyof typeof CLAY;
