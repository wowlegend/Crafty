// tune.job.ts: makes a dance's tune off the page (tunes.ts): fifteen seconds of strings and drums are a tenth of a second's work.
import type { Tell } from '../utils/helper.worker.ts';
import type { DanceId } from '../game/dances.ts';
import { makeTune } from './tunes.ts';

export interface TuneAsk { id: DanceId; seconds: number; beats: number; rate: number }
export const job = ({ id, seconds, beats, rate }: TuneAsk, tell: Tell) => { const made = makeTune(id, seconds, beats, rate); tell(made, [made.buffer]); };
