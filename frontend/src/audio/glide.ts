import { AudioListener } from 'three';

/** Seconds until something is to be so: never back, and always a number. A time before the sound's own now throws where it is said, in the middle of a frame. */
const ahead = (seconds: number) => (seconds > 0 ? seconds : 0);

/**
 * Move an AudioParam from where it is now to `value` over `seconds`. A bare linearRampToValueAtTime draws its line from the
 * param's LAST event, not from now: ramp a gain set a minute ago and it is most of the way there at the first sample.
 */
export function glide(param: AudioParam, value: number, now: number, seconds: number) {
  const from = param.value;
  param.cancelScheduledValues(now);
  param.setValueAtTime(from, now);
  // oxlint-disable-next-line crafty/never -- this is the place
  param.linearRampToValueAtTime(value, now + ahead(seconds));
}

/** Draws the whole course of a sound that is just being made: `points` are seconds after `now`, and what it is by then. */
export function course(param: AudioParam, now: number, points: readonly (readonly [seconds: number, value: number])[]) {
  // oxlint-disable-next-line crafty/never -- it is all laid down at once, one after another
  for (const [i, [at, value]] of points.entries()) if (i) param.linearRampToValueAtTime(value, now + at); else param.setValueAtTime(value, now + at);
}

const STEP_S = 0.1;
/**
 * The game's ears. three glides them, and whatever sounds in the world, to where they stand, over as long as the page's last step was: back in time where
 * that clock is set by hand (scripts/visual/media.mjs), and minutes long after another tab, at whose end the ears are for a blink where they were before it.
 */
export function makeEar() {
  // oxlint-disable-next-line crafty/never -- and this
  const ear = new AudioListener();
  let step = 0;
  Object.defineProperty(ear, 'timeDelta', { get: () => step, set: (s: number) => { step = Math.min(STEP_S, ahead(s)); } });
  return ear;
}
