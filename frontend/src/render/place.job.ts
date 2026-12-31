// place.job.ts: reads the models of places and lays the village, off the page (render/placeWork.ts).
import { work, type Ask } from './placeWork.ts';
import type { Tell } from '../utils/helper.worker.ts';
import { buffersOf, type Sent } from './placeFile.ts';

const sentIn = (made: unknown): Sent[] => (made && typeof made === 'object' ? 'attributes' in made ? [made as Sent] : Object.values(made).flatMap(sentIn) : []);
export const job = (data: Ask, tell: Tell) => work(data).then((made) => tell({ id: data.id, made }, sentIn(made).flatMap(buffersOf)), (error: unknown) => tell({ id: data.id, error: String(error) }));
