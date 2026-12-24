// coverShapes.ts: asks a worker for the models of everything that stands on the land besides grass; with no worker to be had, the page makes them.
import { COVER_KINDS } from '../world/coverKinds.ts';
import { sureWorker } from '../utils/sureWorker.ts';
import { untilItComes } from '../utils/askAgain.ts';
import type { CoverMade } from './coverModels.ts';
import CoverWorker from './cover.worker.ts?worker';

const here = () => untilItComes(() => import('./coverModels.ts')).then(({ coverMade }) => coverMade(COVER_KINDS.map(({ name }) => name)));
export const coverShapes = (): Promise<CoverMade> => (typeof Worker === 'undefined' ? here() : new Promise((done) => {
  const worker = sureWorker(() => new CoverWorker());
  worker.onmessage = ({ data }: MessageEvent<CoverMade>) => { worker.terminate(); done(data); };
  worker.onerror = () => { worker.terminate(); void here().then(done); };
  worker.postMessage(null);
}));
