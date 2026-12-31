// helper.worker.ts: what a helper can do (utils/helpers.ts), each thing read when it is first asked of it. A job answers as often as it likes, and what
// its answer is made of is handed over, not copied.
export type Tell = (answer: unknown, over?: Transferable[]) => void;
type Job = (ask: never, tell: Tell) => unknown;
const JOBS = {
  ahead: () => import('../render/ahead/ahead.job.ts'),
  caves: () => import('../render/caves/caves.job.ts'),
  clay: () => import('../missions/tower/clay.job.ts'),
  cracks: () => import('../render/cracks.job.ts'),
  halls: () => import('../missions/halls/halls.job.ts'),
  lair: () => import('../render/lair/lair.job.ts'),
  picture: () => import('../render/picture.job.ts'),
  place: () => import('../render/place.job.ts'),
  seek: () => import('../missions/pup/seek.job.ts'),
  sheets: () => import('../world/groundSheets.job.ts'),
  texels: () => import('../world/blockTexels.job.ts'),
  torrents: () => import('../world/torrents.job.ts'),
  trees: () => import('../render/trees/treeModels.job.ts'),
  voice: () => import('../audio/voice.job.ts'),
  waterMap: () => import('../world/waterMap.job.ts'),
} satisfies Record<string, () => Promise<{ job: Job }>>;
export type JobName = keyof typeof JOBS;

self.onmessage = async ({ data: { n, name, ask } }: MessageEvent<{ n: number; name: JobName; ask: unknown }>) => {
  try {
    const { job } = await JOBS[name]();
    await (job as (ask: unknown, tell: Tell) => unknown)(ask, (answer, over = []) => { self.postMessage({ n, answer }, { transfer: over }); });
    self.postMessage({ n, over: true });
  } catch (error) { self.postMessage({ n, over: true, failed: String(error) }); }
};
