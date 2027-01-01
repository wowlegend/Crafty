// helper.worker.ts: what a helper can do (utils/helpers.ts), each thing read when it is first asked of it. A job answers as often as it likes, and what
// its answer is made of is handed over, not copied.
import { madeBy, shelf } from './kept.ts';
import { buffersIn } from './serveWorks.ts';

/** `keep` false: a stand-in, which the next visit is not to have for the real thing. */
export type Tell = (answer: unknown, over?: Transferable[], keep?: boolean) => void;
type Job = (ask: never, tell: Tell) => unknown;
const JOBS = {
  ahead: () => import('../render/ahead/ahead.job.ts'),
  caves: () => import('../render/caves/caves.job.ts'),
  clay: () => import('../missions/tower/clay.job.ts'),
  cracks: () => import('../render/cracks.job.ts'),
  fields: () => import('../world/fields.job.ts'),
  halls: () => import('../missions/halls/halls.job.ts'),
  herds: () => import('../render/herds.job.ts'),
  hotspring: () => import('../render/hotspring.job.ts'),
  icefalls: () => import('../world/icefalls.job.ts'),
  lair: () => import('../render/lair/lair.job.ts'),
  picture: () => import('../render/picture.job.ts'),
  place: () => import('../render/place.job.ts'),
  seek: () => import('../missions/pup/seek.job.ts'),
  sheets: () => import('../world/groundSheets.job.ts'),
  texels: () => import('../world/blockTexels.job.ts'),
  torrents: () => import('../world/torrents.job.ts'),
  tune: () => import('../dance/tune.job.ts'),
  trees: () => import('../render/trees/treeModels.job.ts'),
  voice: () => import('../audio/voice.job.ts'),
  walk: () => import('../world/wandererWalk.job.ts'),
  wanderer: () => import('../render/wanderer/wanderer.job.ts'),
  waterMap: () => import('../world/waterMap.job.ts'),
  wave: () => import('../world/standingWave.job.ts'),
} satisfies Record<string, () => Promise<{ job: Job }>>;
export type JobName = keyof typeof JOBS;

/** Those whose answer hangs on nothing but the ask, and takes longer to work out than to read: what a visit asks for as it begins is kept for the next one
 *  (utils/kept.ts), which asks the same. */
const ONCE: ReadonlySet<JobName> = new Set(['ahead', 'clay', 'cracks', 'fields', 'halls', 'icefalls', 'lair', 'seek', 'torrents', 'trees', 'walk', 'wanderer', 'waterMap', 'wave']);
const BEGINS_MS = 120000;
const works = shelf('works', madeBy(self.location.href), 'all', 300);
async function once(name: string, ask: unknown, job: (ask: unknown, tell: Tell) => unknown, tell: Tell) {
  const key = `${name} ${JSON.stringify(ask)}`, was = await works.one(key) as unknown[] | undefined;
  if (was) { for (const answer of was) tell(answer, buffersIn(answer)); return; }
  const answers: Parameters<Tell>[] = [];
  await job(ask, (...answer) => { answers.push(answer); });
  if (performance.now() < BEGINS_MS && answers.length && answers.every(([,, keep]) => keep !== false)) await works.put([[key, answers.map(([answer]) => answer)]]);
  for (const answer of answers) tell(...answer);
}

/** A script that did not come: the job may be asked for again (helpers.ts), as one that failed at its own work may not. */
class Lost extends Error {}
const script = (name: JobName) => JOBS[name]().catch((error: unknown) => { throw new Lost(String(error)); });

self.onmessage = async ({ data: { n, name, ask } }: MessageEvent<{ n: number; name: JobName; ask: unknown }>) => {
  try {
    const job = async (what: unknown, say: Tell) => ((await script(name)).job as (ask: unknown, tell: Tell) => unknown)(what, say);
    const tell: Tell = (answer, over = []) => { self.postMessage({ n, answer }, { transfer: over }); };
    await (ONCE.has(name) ? once(name, ask, job, tell) : job(ask, tell));
    self.postMessage({ n, over: true });
  } catch (error) { self.postMessage({ n, over: true, [error instanceof Lost ? 'lost' : 'failed']: error instanceof Lost ? error.message : String(error) }); }
};
