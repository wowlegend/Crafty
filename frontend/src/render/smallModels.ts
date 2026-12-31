// smallModels.ts: the file of a body for this screen. Those a phone meets in its first two days have a second file, a quarter smaller (scripts/art/small-models.py).
// Everybody goes on calling a body by its great file, by which its moves are found (motion/recordings.ts); only what fetches it asks here.
import { SMALL } from './small.ts';

const GREAT = import.meta.glob<string>('./models/{hero,hub,mob,creature,pet}-*.glb', { query: '?url', import: 'default', eager: true });
const LESS = import.meta.glob<string>('./models/small/*.glb', { query: '?url', import: 'default', eager: true });

/** PURE. Each great file's small one. */
export const pairs = (great: Readonly<Record<string, string>>, less: Readonly<Record<string, string>>) =>
  new Map(Object.entries(less).map(([file, url]) => [great[file.replace('/small/', '/')]!, url]));
const PAIRS = pairs(GREAT, LESS);
export const modelFile = (url: string, small = SMALL) => (small && PAIRS.get(url)) || url;
