// canvasPace.ts: how often the game canvas draws, decided in one place. Behind the title nobody sees these frames: they build the
// land and its shaders, 30 a second to leave that work room, and 5 on a title left alone for ten seconds, so that a phone
// resting on it stays cool. The tier governor may read only a rate the machine set, so `governor` is false behind the title: it
// would step the tier down twice and play would open on the climb back.

/** Frames a second the game canvas draws behind the title. */
export const TITLE_FPS = 30;
/** The same once nobody has touched the title for TITLE_IDLE_MS. */
export const TITLE_IDLE_FPS = 5;
export const TITLE_IDLE_MS = 10_000;
/** Behind the recorded opening (night/recorded), when all that makes the village wants the time a frame takes. */
export const FILM_FPS = 12;
/** And once the world stands there. Nobody sees these frames, and each held up the hero's own pictures, which the player waits for. */
export const FILM_DRAWN_FPS = 3;

// Behind a panel, a pause or the ending the world shows through: with friends in it it goes on, at half the rate; alone it stands, and is soon drawn
// but now and then (stillPicture.ts). A desktop window nobody is in is not looked at. Neither ever draws above the player's own cap.

/** Frames a second the game canvas draws behind a panel. */
export const PANEL_FPS = 30;
/** Frames a second the game canvas draws while a desktop window is unfocused. */
export const BLUR_FPS = 10;

const atMost = (fps: number, frameCap: number) => (frameCap > 0 ? Math.min(fps, frameCap) : fps);

export interface Pace { loop: 'always' | 'demand'; fps: number; governor: boolean }
/**
 * The Canvas `frameloop`, the FrameCap rate (0 = not paced), and whether the tier governor may be mounted at all.
 * frameCap: the player's setting (60, or 0 for no limit); titleCovering: the title is up, or a page over it; titleIdle: nobody has touched the title for a
 * while; unfocused: a desktop window without focus. Whether a pace below the cap may be sampled is a second rule: tierGovernor.ts governorSamples.
 */
export function paceFor({ frameCap, titleCovering, titleIdle = false, filmCovering = false, worldDrawn = false, panelCovering = false, unfocused = false }: { frameCap: number; titleCovering: boolean; titleIdle?: boolean; filmCovering?: boolean; worldDrawn?: boolean; panelCovering?: boolean; unfocused?: boolean }): Pace {
  if (titleCovering) return { loop: 'demand', fps: titleIdle ? TITLE_IDLE_FPS : TITLE_FPS, governor: false };
  if (filmCovering) return { loop: 'demand', fps: atMost(worldDrawn ? FILM_DRAWN_FPS : FILM_FPS, frameCap), governor: false };
  if (unfocused) return { loop: 'demand', fps: atMost(BLUR_FPS, frameCap), governor: true };
  if (panelCovering) return { loop: 'demand', fps: atMost(PANEL_FPS, frameCap), governor: true };
  if (frameCap > 0) return { loop: 'demand', fps: frameCap, governor: true };
  return { loop: 'always', fps: 0, governor: true };
}
