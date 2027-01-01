// makers.ts: what wanderer.job.ts makes, by name; and the page, where there is no worker. Its stones, what of them bears a foot, and its garden, each near and small, its stones for the far side of the valley, and the garden's grass.
import { garden } from './garden.ts';
import { sculpt } from './sculpt.ts';
import { solidOf } from './solid.ts';
import { turf } from './turf.ts';

const FINE = 0.95, SMALL = 1.3, DISTANT = 2.5;
const grows = (level: number, cell: number) => { const drawn = sculpt(cell); return { chest: garden('chest', level, drawn), pelvis: garden('pelvis', level, drawn), head: garden('head', level, drawn) }; };
export const WORKS = {
  stones: () => sculpt(FINE), 'small stones': () => sculpt(SMALL), 'distant stones': () => sculpt(DISTANT), solid: () => solidOf(sculpt(FINE)), 'small solid': () => solidOf(sculpt(SMALL)),
  garden: () => grows(1, FINE), 'small garden': () => grows(2, SMALL), turf: () => { const drawn = sculpt(FINE); return { chest: turf('chest', drawn), pelvis: turf('pelvis', drawn) }; },
};
