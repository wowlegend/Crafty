// faceView.ts: the hero turned round to whoever plays them. On the bag's page the picture is taken from before the hero, in the place where they
// stand, and the page leaves a window for it: what they wear is seen on them as it is put on, and a drag turns them about. What the page asks and
// what the picture answers meet here; player/faceLens.ts takes the picture, fight/FightHero.tsx stands for it.

/** A part of the picture, in shares of it, from its top left. */
export interface Window { x: number; y: number; w: number; h: number }

/** How long they breathe and look about after the last touch, ms. Then the picture stands, and a phone left on the page cools (render/stillPicture.ts). */
const AWAKE_MS = 25_000;
let touched = -Infinity;
const heard = new Set<() => void>();

export const faceView = {
  /** Where the page has them stand; null while no page asks. */
  window: null as Window | null,
  /** How far the player has turned them about, radians. */
  spun: 0,
  /** They stand in the window now. Not in the saddle, the water or another's body, and not with a wall on every side. */
  on: false,
  /** The way they face, toward the lens and spun; and where the lens is. */
  yaw: 0, lens: { x: 0, y: 0, z: 0 },
};

export function askFace(window: Window | null) {
  if (window && !faceView.window) faceView.spun = 0;
  faceView.window = window;
  touched = performance.now();
}
export function spinFace(by: number) { faceView.spun += by; touched = performance.now(); }
export const wakeFace = () => { touched = performance.now(); };
export const faceAwake = (now = performance.now()) => faceView.on && now - touched < AWAKE_MS;

export function faceIs(on: boolean) { if (on !== faceView.on) { faceView.on = on; for (const f of heard) f(); } }
export const faceIsOn = () => faceView.on;
export function onFace(f: () => void) { heard.add(f); return () => { heard.delete(f); }; }
