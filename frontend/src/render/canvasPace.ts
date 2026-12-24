// canvasPace — how often the GAME canvas draws, decided in one place (plan
// docs/superpowers/plans/2026-09-23-crafty-perf-heat-ipad.md, Task 3).
//
// The title's picture covers the canvas, so nobody sees these frames: they build the land and its shaders. 30 a second leaves
// the rest of each to that work, and a title left alone for ten seconds drops to 5, so a phone or a laptop resting on it
// stays cool and silent.
//
// THE TIER GOVERNOR READS ONLY A RATE THE MACHINE SET. drei's PerformanceMonitor (GameScene) judges the renderer by
// the frames it counts per 250 ms window, and behind the title every window reads TITLE_FPS — under any bound. Left
// sampling there, it declined high -> med after ~2.5 s and med -> low after ~5 s on every machine, so play opened with
// the pass recompiles, shadow-map reallocation and chunk re-streaming of the climb back: the freeze this pace exists to
// avoid. So `governor` is false wherever the rate is ours (the title pace), and GameScene mounts the
// monitor only while it is true: the one that mounts in play starts with no samples, since drei keeps its samples and
// the highest rate it has seen in the component's own state.

/** Frames a second the game canvas draws behind the title. */
export const TITLE_FPS = 30;
/** The same once nobody has touched the title for TITLE_IDLE_MS. */
export const TITLE_IDLE_FPS = 5;
export const TITLE_IDLE_MS = 10_000;
/** Behind the recorded opening (night/recorded), when all that makes the village wants the time a frame takes. */
export const FILM_FPS = 12;
/** And once the world stands there. Nobody sees these frames, and each held up the hero's own pictures, which the player waits for. */
export const FILM_DRAWN_FPS = 3;

// PACING BEYOND THE TITLE (plan docs/superpowers/plans/2026-10-27-crafty-steady-cool.md, item g). A panel covers the
// canvas with a full-screen bg-ink/75 scrim (ui/menu/GearPage.jsx), and so do PAUSED and the ending: with friends in it the world goes on under it, at half
// the rate; alone it stands, and is soon drawn but now and then (stillPicture.ts). An unfocused desktop window is not being looked at: 10. Neither ever draws ABOVE the
// player's own cap (the frame-cap e2e runs a 1 fps test cap and opens Show Stats under it).

/** Frames a second the game canvas draws behind a panel. */
export const PANEL_FPS = 30;
/** Frames a second the game canvas draws while a desktop window is unfocused. */
export const BLUR_FPS = 10;

const atMost = (fps: number, frameCap: number) => (frameCap > 0 ? Math.min(fps, frameCap) : fps);

export interface Pace { loop: 'always' | 'demand'; fps: number; governor: boolean }
/**
 * PURE. The Canvas `frameloop`, the FrameCap rate, and whether the tier governor may be mounted at all.
 *   frameCap: the player's setting (60, or 0 = unlimited); titleCovering: the title is up, or a page over it; titleIdle: and nobody has touched it for a while; panelCovering: a panel
 *   scrim covers the canvas; unfocused: a desktop window without focus.
 * The answer's fps 0 = not paced. governor: false where the
 *   whole canvas is ours to pace (the title); the player's cap is a display the governor's bounds already
 *   know. A panel or an unfocused window leaves it true: whether a pace BELOW the cap may be sampled is the second,
 *   separate rule GameScene also applies — render/tierGovernor.js governorSamples.
 */
export function paceFor({ frameCap, titleCovering, titleIdle = false, filmCovering = false, worldDrawn = false, panelCovering = false, unfocused = false }: { frameCap: number; titleCovering: boolean; titleIdle?: boolean; filmCovering?: boolean; worldDrawn?: boolean; panelCovering?: boolean; unfocused?: boolean }): Pace {
  if (titleCovering) return { loop: 'demand', fps: titleIdle ? TITLE_IDLE_FPS : TITLE_FPS, governor: false };
  if (filmCovering) return { loop: 'demand', fps: atMost(worldDrawn ? FILM_DRAWN_FPS : FILM_FPS, frameCap), governor: false };
  if (unfocused) return { loop: 'demand', fps: atMost(BLUR_FPS, frameCap), governor: true };
  if (panelCovering) return { loop: 'demand', fps: atMost(PANEL_FPS, frameCap), governor: true };
  if (frameCap > 0) return { loop: 'demand', fps: frameCap, governor: true };
  return { loop: 'always', fps: 0, governor: true };
}
