// farWaits.ts: whether what is only looked at from afar waits still: on a phone or a weak computer, whose player has yet to strike (store/firstBlow.ts).
import { quiet } from '../store/firstBlow.ts';
import { SMALL } from './small.ts';

export const farWaits = () => SMALL && quiet();
