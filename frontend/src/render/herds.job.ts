// herds.job.ts: puts a skin on the beasts of a herd, off the page.
import { serveWorks } from '../utils/serveWorks.ts';
import { WORKS } from './herdMakers.ts';

export const job = serveWorks(WORKS);
