// weight.js: what the game holds on the graphics card, counted as it is made and let go, for a run that is long enough to see it
// climb. A phone closes a page that holds too much, and the player is back at the title. The count is scripts/perf/_gpuMemory.mjs's.
import { gpuMemory, trackGpuMemory } from '../../../scripts/perf/_gpuMemory.mjs';

const models = new Set(); // the files asked for: each stays

export function weighTheCard() {
  trackGpuMemory({ packs: !!window.__robotSees });
  const ask = window.fetch;
  window.fetch = function counted(what, ...how) { const url = String(what?.url ?? what); if (/\.glb\b/.test(url)) models.add(url); return ask.call(this, what, ...how); };
}

/** Megabytes on the card now and at the most, and what holds them, largest first. */
export const cardWeight = (top = 8) => ({ ...gpuMemory(top), models: models.size });
