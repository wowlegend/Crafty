// FrameCap.ts: a ceiling on the game canvas's frame rate. On a 120 Hz screen a loop left to itself draws twice as often as at 60,
// which few players see and a laptop's fans tell of. GameScene puts R3F on its 'demand' loop while the cap is active, and one
// loop here draws at most `fps` times a second, on vsync, so that frames stay even. The simulation steps by its frame's delta
// and does not care. `fps` 0 is no cap: R3F's own 'always' loop.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { useFrame, useThree, type RootState } from '@react-three/fiber';
import { registerTestHook } from '../devtest/testBridge.ts';
import { claimHudTick, emitHudTick } from '../ui/hudTicker.js';
import { beat, feelBeat } from './browserBeat.ts';
import type { Still } from './stillPicture.ts';

/**
 * One tick of the cap. `last` is when the last drawn frame was due, not when it was drawn, so the average holds at `fps` on any
 * screen: counted from the tick, a 144 Hz screen would draw 48 a second. 1 ms of slack forgives jitter, and a stall longer than
 * two intervals starts over and does not burst. The due time never runs ahead of the tick, or a screen a hair faster than the
 * cap (60.05 Hz) would skip one now and then.
 */
export function stepCap(t: number, last: number, fps: number): { render: boolean; last: number } {
  if (!(fps > 0)) return { render: true, last: t };
  const interval = 1000 / fps;
  if (t - last < interval - 1) return { render: false, last };
  return { render: true, last: t - last > 2 * interval ? t : Math.min(last + interval, t) };
}

/**
 * The tier governor's bounds (drei PerformanceMonitor): decline below, incline above, in frames a second. drei's `refreshrate`
 * is the highest rate it has seen and never comes down, so it cannot say that a cap is on: under one the loop is a 60 Hz
 * screen, and has that screen's bounds. `halved` (browserBeat.ts): the browser gives thirty a second. A card that keeps up with
 * that is not slow, one that misses every other beat is, and thirty kept is no proof of room for more.
 */
export function governorBounds(refreshrate: number, frameCap: number, halved = false): [decline: number, incline: number] {
  if (frameCap > 0 && halved) return [20, Infinity];
  if (frameCap > 0) return [40, 55];
  return refreshrate > 90 ? [50, 90] : [40, 55];
}

/** What the shaders read as `time`. three winds it by a frame loop of its own, whether anything is drawn or not. */
const shaderClock = (gl: unknown) => (gl as { _nodes?: { nodeFrame: { time: number } } } | undefined)?._nodes?.nodeFrame;

type SetFrameloop = RootState['setFrameloop'];
/**
 * Switch R3F's frame loop and leave its clock where it stood. setFrameloop zeroes elapsedTime, and everything that stands in the
 * world has start times by that clock: each `now - start` would be negative for as long as the game had run.
 */
export function switchKeepingClock(clock: { elapsedTime: number }, setFrameloop: SetFrameloop, mode: Parameters<SetFrameloop>[0]) {
  const t = clock.elapsedTime;
  setFrameloop(mode);
  clock.elapsedTime = t;
}

/**
 * Paces a 'demand' loop: while `active`, draws at most `fps` times a second on vsync. It draws with advance() inside its own
 * tick, since invalidate() from outside R3F's loop asks for the next vsync, and every other one would go undrawn. A tick that
 * skips clears R3F's count of frames owed: Rapier asks for another for every body awake, the player's never sleeps, and R3F's
 * own loop would go on at the screen's rate. A commit's change is drawn by the next capped frame.
 *
 * `still` (stillPicture.ts) says when the picture need not be drawn again. R3F's clock is held as long, and three's, so the wind, the clouds and the water of
 * a hall go on from where they stood, and the first frame after a long pause is not told that minutes have passed.
 */
export function FrameCap({ fps, active, testHooks = false, drivesHud = false, asksBeat = false, still }: { fps: number; active: boolean; testHooks?: boolean; drivesHud?: boolean; asksBeat?: boolean; still?: Still }) {
  const advance = useThree((s) => s.advance);
  const get = useThree((s) => s.get);
  const set = useThree((s) => s.set);
  useLayoutEffect(() => {
    const original = get().setFrameloop;
    set({ setFrameloop: (mode) => switchKeepingClock(get().clock, original, mode) });
    return () => set({ setFrameloop: original });
  }, [get, set]);
  const frames = useRef(0);
  const paced = useRef(0); // frames THIS cap drew (its advance() calls) — the e2e tells them from R3F's own loop's
  const fpsRef = useRef(fps);
  const asks = useRef(asksBeat);
  asks.current = asksBeat;
  fpsRef.current = fps; // the pace in force, for the DEV hook (the title screen selects a slower one)
  useFrame(() => {
    frames.current += 1; // one per R3F frame drawn, whichever loop drew it (read by the DEV hook below)
  });
  useEffect(() => {
    // Only the game canvas registers the test hooks: the title canvas mounts a FrameCap too, and one hook name
    // registered from two canvases would answer for whichever mounted last.
    if (!import.meta.env.DEV || !testHooks) return;
    // What the frame-cap spec reads: the loop's mode, the frames R3F drew, those of them this cap drew, and the clock, which must
    // not jump back on a switch.
    registerTestHook('readFrameloop', () => ({ loop: get().frameloop, frames: frames.current, paced: paced.current, clock: get().clock.elapsedTime, fps: fpsRef.current }));
    registerTestHook('invalidateCanvas', () => get().invalidate()); // stands in for a React commit inside the Canvas
  }, [get, testHooks]);
  useEffect(() => {
    if (!active || !(fps > 0)) return undefined;
    // THE HUD FOLLOWS THE CANVAS (ui/hudTicker.ts): while this loop paces the game canvas it owns the HUD's clock and
    // ticks it once per RENDERED frame; on cleanup (Unlimited, unmount) the ticker falls back to its own rAF (F10).
    const release = drivesHud ? claimHudTick() : null;
    let last = -Infinity;
    let raf = 0;
    let stood = false, shadersAt = 0;
    const goOn = () => {
      if (!stood) return;
      stood = false;
      const { clock, gl } = get(), shaders = shaderClock(gl);
      clock.oldTime = performance.now();
      if (shaders) shaders.time = shadersAt;
    };
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (still) {
        if (get().internal.frames > 0) still.news();
        if (still.stands(t)) {
          if (!stood) { stood = true; shadersAt = shaderClock(get().gl)?.time ?? 0; }
          return;
        }
        goOn();
      }
      if (feelBeat(beat, t, asks.current)) { get().internal.frames = 0; return; }
      const step = stepCap(t, last, fps);
      last = step.last;
      if (step.render) {
        if (still) still.draw(t, () => advance(t)); else advance(t);
        paced.current += 1;
        if (drivesHud) emitHudTick(t);
      } else get().internal.frames = 0; // nothing for R3F's own loop to draw between capped frames (see above)
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      goOn();
      if (release) release();
    };
  }, [fps, active, advance, get, drivesHud, still]);
  return null;
}
