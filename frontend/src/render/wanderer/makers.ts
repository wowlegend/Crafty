// makers.ts: what wanderer.job.ts makes, by name; and the page, where there is no worker. Its stones, what of them bears a foot, and its garden, each near and small, and the garden's grass.
import { garden } from './garden.ts';
import { sculpt } from './sculpt.ts';
import { solidOf } from './solid.ts';
import { turf } from './turf.ts';

const grows = (level: number) => ({ chest: garden('chest', level), pelvis: garden('pelvis', level), head: garden('head', level) });
const FINE = 0.95, SMALL = 1.3, COARSE = 2.4;
export const WORKS = {
  stones: () => sculpt(FINE), 'small stones': () => sculpt(SMALL), solid: () => solidOf(sculpt(FINE), sculpt(COARSE)), 'small solid': () => solidOf(sculpt(SMALL), sculpt(COARSE)),
  garden: () => grows(1), 'small garden': () => grows(2), turf: () => { const drawn = sculpt(FINE); return { chest: turf('chest', drawn), pelvis: turf('pelvis', drawn) }; },
};
