// makers.ts — the makers of the tower's big shapes, by name: what clay.worker.ts runs, and models.ts where there is no worker.
import { thornsClay } from './hazards.ts';
import { insideClay } from './inside.ts';
import { outsideClay } from './outside.ts';
import { tortoiseClay } from './tortoise.ts';

export const CLAY = { outside: outsideClay, inside: insideClay, thorns: thornsClay, tortoise: tortoiseClay };
export type ClayName = keyof typeof CLAY;
export type ClayOf<N extends ClayName> = ReturnType<(typeof CLAY)[N]>;
