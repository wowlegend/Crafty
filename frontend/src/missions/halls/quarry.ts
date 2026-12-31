// quarry.ts — asks the worker for a hall's stones, or for what can be seen from it, once each.
import { works } from '../../utils/works.ts';

export const workOf = works('halls', () => import('./makers.ts'));
