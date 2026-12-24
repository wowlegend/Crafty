// canvasPace.ts: how often the game canvas draws, decided in one place.
//
// The title's picture covers the canvas, so nobody sees these frames: they build the land and its shaders. 30 a second leaves
// the rest of each to that work, and a title left alone for ten seconds drops to 5, so a phone or a laptop resting on it
// stays cool and silent.
//
// The tier governor may read only a rate the machine set. Behind the title every window of its samples reads our own pace, under
// any bound: it would step the tier down twice, and play would open on the climb back. So `governor` is false there, and
// GameScene mounts the monitor only while it is true; one that mounts in play starts with no samples.

/** Frames a second the game canvas draws behind the title. */
export const TITLE_FPS = 30;
/** The same once nobody has touched the title for TITLE_IDLE_MS. */
export const TITLE_IDLE_FPS = 5;
export const TITLE_IDLE_MS = 10_000;

// Behind a panel the world shows through, so it keeps moving, at half the rate. A desktop window nobody is in is not looked at.
// Neither ever draws above the player's own cap.

/** Frames a second the game canvas draws behind a panel. */
export const PANEL_FPS = 30;
/** Frames a second the game canvas draws while a desktop window is unfocused. */
export const BLUR_FPS = 10;

const atMost = (fps: number, frameCap: number) => (frameCap > 0 ? Math.min(fps, frameCap) : fps);

export interface Pace { loop: 'always' | 'demand'; fps: number; governor: boolean }
/**
 * The Canvas `frameloop`, the FrameCap rate (0 = not paced), and whether the tier governor may be mounted at all.
 * frameCap: the player's setting (60, or 0 for no limit); titleIdle: nobody has touched the title for a while; unfocused: a
 * desktop window without focus. Whether a pace below the cap may be sampled is a second rule: tierGovernor.ts governorSamples.
 */
export function paceFor({ frameCap, titleCovering, titleIdle = false, panelCovering = false, unfocused = false }: { frameCap: number; titleCovering: boolean; titleIdle?: boolean; panelCovering?: boolean; unfocused?: boolean }): Pace {
  if (titleCovering) return { loop: 'demand', fps: titleIdle ? TITLE_IDLE_FPS : TITLE_FPS, governor: false };
  if (unfocused) return { loop: 'demand', fps: atMost(BLUR_FPS, frameCap), governor: true };
  if (panelCovering) return { loop: 'demand', fps: atMost(PANEL_FPS, frameCap), governor: true };
  if (frameCap > 0) return { loop: 'demand', fps: frameCap, governor: true };
  return { loop: 'always', fps: 0, governor: true };
}
