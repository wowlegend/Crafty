// quarry.ts — asks the worker for a hall's stones, or for what can be seen from it, once each.
import HallsWorker from './halls.worker.ts?worker';
import { works } from '../../utils/works.ts';

export const workOf = works(() => new HallsWorker(), () => import('./makers.ts'));
