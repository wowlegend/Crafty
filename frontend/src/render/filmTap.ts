// filmTap.ts: the frames as they are drawn, for whoever films them (night/film/): called in the task that drew them, while the canvas still has them.
let take: ((canvas: HTMLCanvasElement) => void) | null = null, drawn = 0;
export const tapFrames = (by: typeof take) => { take = by; };
export function frameDrawn(canvas: HTMLCanvasElement) { drawn += 1; take?.(canvas); }
/** Frames drawn since the page opened: what the rate is read from. */
export const framesDrawn = () => drawn;
