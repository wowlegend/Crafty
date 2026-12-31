// makers.ts: what ahead.worker.ts makes for the picture, and one echo, by name; and the page, where there is no worker.
import { COVER_KINDS } from '../../world/coverKinds.ts';
import { valley } from '../../world/islebackEcho.ts';
import { coverMade } from '../coverMade.ts';
import { dropSheet } from './dropSheet.ts';
import { fightLights, fightThings } from './fightSheets.ts';
import { gathers } from './gather.ts';
import { scar } from './scarSheets.ts';
import { billows, grain } from './smoke.ts';
import { tracks } from './tracksSheet.ts';

export const WORKS = { grain, billows, dropSheet, fightLights, fightThings, scar, tracks, gathers, valley, cover: () => coverMade(COVER_KINDS.map(({ name }) => name)) };
