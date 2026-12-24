// shutIn.ts: somebody in a world of strangers whose pick is refused again and again may stand in a house that another built right round them, where
// no key they know lets them out. So the way back to the Hearth, which else is in the menu, is offered there and then (net/ui/CoopLayer.tsx).
import { create } from 'zustand';

/** So many refusals in so long ask; the question stands for so long, and is not put again for so long. */
const TIMES = 3, WITHIN_MS = 15_000, STANDS_MS = 20_000, QUIET_MS = 60_000;

export const useShutIn = create<{ asks: boolean }>(() => ({ asks: false }));
let refused: number[] = [], quietTill = -Infinity, timer: ReturnType<typeof setTimeout> | undefined;

export function pickRefused() {
  const now = performance.now();
  refused = [...refused.filter((t) => now - t < WITHIN_MS), now];
  if (refused.length < TIMES || now < quietTill || useShutIn.getState().asks) return;
  useShutIn.setState({ asks: true });
  timer = setTimeout(hushShutIn, STANDS_MS);
}
/** It was answered, or nobody did. */
export function hushShutIn() {
  clearTimeout(timer);
  refused = [];
  if (useShutIn.getState().asks) quietTill = performance.now() + QUIET_MS;
  useShutIn.setState({ asks: false });
}
