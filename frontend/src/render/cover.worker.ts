// cover.worker.ts: makes the models of the flowers, bushes and stones off the page: together a third of a second on a slow machine, half of it the stones.
import { COVER_KINDS } from '../world/coverKinds.ts';
import { coverMade } from './coverModels.ts';

const page = self as unknown as { onmessage: (() => void) | null; postMessage(m: unknown, over: ArrayBuffer[]): void };
page.onmessage = () => {
  const made = coverMade(COVER_KINDS.map(({ name }) => name));
  page.postMessage(made, [...made.kinds.flatMap(({ near, far }) => [near, far]), ...made.leafy.map(({ near }) => near)].flatMap(({ points, index }) => [points.buffer, index.buffer]).concat(made.leafy.map(({ twigs }) => twigs.buffer)));
};
