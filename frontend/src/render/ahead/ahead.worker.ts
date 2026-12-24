// ahead.worker.ts: paints and shapes for the picture off the page.
import { serveWorks } from '../../utils/serveWorks.ts';
import { WORKS } from './makers.ts';

serveWorks(WORKS, self);
