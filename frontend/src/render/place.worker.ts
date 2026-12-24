// place.worker.ts: reads the models of places and lays the village, off the page (render/placeWork.ts).
import { work, type Ask } from './placeWork.ts';
import { buffersOf, type Sent } from './placeFile.ts';

const sentIn = (made: unknown): Sent[] => (made && typeof made === 'object' ? 'attributes' in made ? [made as Sent] : Object.values(made).flatMap(sentIn) : []);
self.onmessage = ({ data }: MessageEvent<Ask>) => {
  work(data).then((made) => self.postMessage({ id: data.id, made }, { transfer: sentIn(made).flatMap(buffersOf) }), (error: unknown) => self.postMessage({ id: data.id, error: String(error) }));
};
