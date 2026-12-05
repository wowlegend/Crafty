// A PANEL'S TRANSITION, SAMPLED ON THE FRAMES THE PAGE DRAWS, AND JUDGED (W2-L, tests/e2e/lazy-motion.spec.js).
//
// Kept out of the spec so a unit gate can drive both halves (tests/gates/motion-sample-gates.test.jsx): the sampler
// against the real talents panel in jsdom, the verdict against series whose answer is known by construction.
//
// WHAT IS SAMPLED, per drawn frame: the card's computed scale and y and the dialog's computed opacity. In Chromium
// motion-dom 14 runs both on the Web Animations API: opacity as its own animation, and scale and y composed into one
// transform animation on the card, whose start it sets from performance.now(). The card's INLINE transform holds its
// initial value until that animation ends, so only the computed value shows the spring on the way. In jsdom, which has
// no Web Animations API, framer-motion runs them from JavaScript and the computed value is the inline one.
//
// WHY THE PAGE'S CLOCK IS SLOWED. CI's software-rendered frames land 130 to 620 ms apart, and a spring of about 350 ms
// or a fade of 300 ms fits between two of them: the verdict then reads a jump. So from the moment the panel is
// inserted the sampler slows both clocks the panel's motion runs on, to `clockFactor` of real time (0.02: a fiftieth):
// performance.now, which framer-motion's own loop and its animations' start times read, and the playback rate of every
// browser animation on the card and the dialog, which run on the document timeline that performance.now does not
// reach. Both together, so the start framer-motion stamps and the time the browser plays agree. A spring of 350 ms then
// lasts 17 s and a fade of 300 ms 15 s, and dozens of frames fall inside them at CI's slowest cadence. CDP's
// Animation.setPlaybackRate is not used: it slows the whole document timeline, and when it was tried on CI the fade made
// almost no progress in two minutes (opacity 0.012 after 6765 frames). The sampler puts both back when it finishes,
// and the spec puts the clock back again in a finally.
//
// THE START IS READ AT INSERTION, by a MutationObserver, which runs before the first paint: it is the `initial` state the
// element was rendered with, whatever the first drawn frame shows.

/** In the page (Playwright serialises this function: it closes over nothing). Arms a sampler that waits for the element
 *  with `data-testid=testid`, takes its parent (the card, a motion element) and its dialog ancestor, and records
 *  `{ t, scale, y, opacity }` at insertion and on every frame after, until the end state has been read `settleFrames`
 *  times running or `deadlineMs` of real time has passed. With `clockFactor` below 1 it slows performance.now and the
 *  card's and dialog's own animations from the insertion until it finishes. The result is on window.__motionSamples:
 *  { frames, done, target, clockFactor, animationsSlowed }. */
export function installMotionSampler({ testid, endScale = 1, endY = 0, endOpacity = 1, settleFrames = 3, deadlineMs = 30000, clockFactor = 1 }) {
  const out = { frames: [], done: false, target: null, startedAt: Date.now(), clockFactor, animationsSlowed: 0 };
  window.__motionSamples = out;
  let card = null;
  let dialog = null;
  const restoreClock = () => { if (Object.prototype.hasOwnProperty.call(performance, 'now')) delete performance.now; };
  const slowClock = () => {
    const real = performance.now.bind(performance);
    const base = real();
    performance.now = () => base + (real() - base) * clockFactor;
  };
  // The card's transform as drawn: the computed value, which follows a running Web Animation; the inline value does not
  // (motion-dom 14 runs scale and y as one WAAPI transform animation and writes the inline transform only at its end).
  // Chromium computes a matrix; jsdom hands back the declared string, read like the inline one.
  const transformOf = (el) => {
    const computed = getComputedStyle(el).transform || '';
    const m = /^matrix(3d)?\(([^)]*)\)$/.exec(computed.trim());
    if (m) {
      const v = m[2].split(',').map(Number);
      return m[1] ? { scale: Math.hypot(v[0], v[1]), y: v[13] } : { scale: Math.hypot(v[0], v[1]), y: v[5] };
    }
    const tf = computed && computed !== 'none' ? computed : el.style.transform || '';
    const scale = /scale\(\s*([-\d.e]+)/.exec(tf);
    const y = /translateY\(\s*([-\d.e]+)px/.exec(tf);
    return { scale: scale ? Number(scale[1]) : 1, y: y ? Number(y[1]) : 0 };
  };
  const read = () => ({
    t: Date.now() - out.startedAt,
    ...transformOf(card),
    opacity: dialog ? Number(getComputedStyle(dialog).opacity) : NaN,
  });
  // The browser's own animations of the card and the dialog play at `clockFactor` too: performance.now does not reach
  // them, they run on the document timeline. Swept on a timer, not on frames: the timeline only advances when a frame
  // is drawn, and on CI the main thread sits idle between frames, so an animation created in one frame is slowed before
  // the next one moves it. Changing playbackRate keeps an animation's current time, so nothing jumps.
  const slowed = new Set();
  const slowAnimations = () => {
    for (const el of [card, dialog]) {
      if (!el || typeof el.getAnimations !== 'function') continue;
      for (const a of el.getAnimations()) {
        if (a.playbackRate !== clockFactor) a.playbackRate = clockFactor;
        slowed.add(a);
      }
    }
    out.animationsSlowed = slowed.size;
  };
  let sweep = 0;
  const finish = () => {
    out.done = true;
    clearInterval(sweep);
    for (const a of slowed) if (a.playState !== 'idle') a.playbackRate = 1;
    restoreClock();
  };
  let settled = 0;
  const frame = () => {
    if (out.done) return;
    const f = read();
    out.frames.push(f);
    const atEnd = Math.abs(f.scale - endScale) < 1e-3 && Math.abs(f.y - endY) < 0.05 && Math.abs(f.opacity - endOpacity) < 1e-3;
    settled = atEnd ? settled + 1 : 0;
    if (settled >= settleFrames || Date.now() - out.startedAt > deadlineMs) { finish(); return; }
    requestAnimationFrame(frame);
  };
  const watch = new MutationObserver(() => {
    const panel = document.querySelector(`[data-testid="${testid}"]`);
    if (!panel || !panel.parentElement) return;
    watch.disconnect();
    card = panel.parentElement;
    dialog = panel.closest('[role="dialog"]');
    const name = (e) => (e ? `${e.tagName.toLowerCase()}.${String(e.className).split(/\s+/)[0] || ''}` : 'none');
    out.target = `card ${name(card)}, dialog ${name(dialog)}`;
    if (clockFactor < 1) {
      slowClock();
      sweep = setInterval(slowAnimations, 4);
    }
    out.frames.push(read()); // the start: before any frame is drawn
    requestAnimationFrame(frame);
  });
  watch.observe(document.body, { childList: true, subtree: true });
  setTimeout(() => { if (!card) { watch.disconnect(); finish(); } }, deadlineMs); // never inserted: the spec says so
  return true;
}

/** For a unit gate (Node side, never serialised): slows performance.now to `factor` of real time from this moment,
 *  continuous at the switch, the same clock installMotionSampler installs in the page. The sampler keeps its own copy
 *  inline because Playwright serialises it and a closure over this function would not survive. framer-motion reads
 *  performance.now() on every frame and its springs and tweens run against that clock, so at a tenth a 350 ms spring
 *  lasts 3.5 s and a frame that stalls for a second still lands inside it. Undo with restorePageClock. */
export function slowPageClock(factor) {
  const real = performance.now.bind(performance);
  const base = real();
  performance.now = () => base + (real() - base) * factor;
}

/** In the page: puts performance.now back, whatever state the sampler was left in. Returns whether an override remains. */
export function restorePageClock() {
  if (Object.prototype.hasOwnProperty.call(performance, 'now')) delete performance.now;
  return Object.prototype.hasOwnProperty.call(performance, 'now');
}

/** The verdict on a sampled series. kind: 'ok'; 'fail' (the transition is wrong); 'setup' (the series cannot judge:
 *  the element never appeared, or too few frames were drawn). `why` names what was seen, with the denominator. A
 *  transition is seen when scale or opacity takes a value strictly between its start and its end on some frame. */
export function judgeMotion(frames, { startScale = 0.9, endScale = 1, startY = 30, endY = 0, startOpacity = 0, endOpacity = 1, minFrames = 4, tol = 1e-3 } = {}) {
  const n = frames.length;
  if (n === 0) return { kind: 'setup', why: 'the panel was never inserted, so nothing was sampled' };
  const first = frames[0];
  if (Math.abs(first.scale - startScale) > tol) {
    return { kind: 'setup', why: `the first sample (at insertion) read scale ${first.scale}, not the initial ${startScale}: the sampled element is not the panel's motion element, or it was inserted already animated` };
  }
  if (Math.abs(first.y - startY) > 0.05) {
    return { kind: 'setup', why: `the first sample (at insertion) read y ${first.y}, not the initial ${startY}: the sampled element is not the panel's motion element, or it was inserted already animated` };
  }
  if (!(Math.abs(first.opacity - startOpacity) <= tol)) {
    return { kind: 'setup', why: `the first sample (at insertion) read opacity ${first.opacity}, not the initial ${startOpacity}: the panel has no dialog ancestor, or it was inserted already animated` };
  }
  if (n < minFrames) return { kind: 'setup', why: `only ${n} samples (${minFrames} needed): too few frames were drawn to judge a transition` };
  const last = frames[n - 1];
  if (Math.abs(last.scale - endScale) > tol || Math.abs(last.y - endY) > 0.05 || !(Math.abs(last.opacity - endOpacity) <= tol)) {
    return { kind: 'fail', why: `after ${n} samples the panel never reached its end (scale ${last.scale}, y ${last.y}, opacity ${last.opacity}; wanted ${endScale}, ${endY}, ${endOpacity}): it is frozen at its initial state, so nothing animates` };
  }
  const scaleMid = frames.filter((f) => f.scale > startScale + tol && f.scale < endScale - tol).length;
  const yMid = frames.filter((f) => f.y > endY + 0.05 && f.y < startY - 0.05).length;
  const opacityMid = frames.filter((f) => f.opacity > startOpacity + tol && f.opacity < endOpacity - tol).length;
  if (scaleMid + yMid + opacityMid === 0) {
    return { kind: 'fail', why: `in ${n} samples none of scale (${startScale} to ${endScale}), y (${startY} to ${endY}) and opacity (${startOpacity} to ${endOpacity}) took a value between its ends: the panel jumps, it does not animate` };
  }
  return { kind: 'ok', why: `${n} samples; strictly between the ends: scale on ${scaleMid}, y on ${yMid}, opacity on ${opacityMid}` };
}
