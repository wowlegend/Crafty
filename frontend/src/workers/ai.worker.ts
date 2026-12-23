// ai.worker.ts: the monsters' mind, off the main thread (game/mobBrain.ts decides; systems/AIWorkerSystem.tsx asks and does).
import { think } from '../game/mobBrain.ts';
import type { MindReply, MindTick } from '../game/mobStateSync.ts';

self.onmessage = ({ data }: MessageEvent<MindTick>) => {
  if (data.type === 'TICK') self.postMessage(think(data) satisfies MindReply);
};
