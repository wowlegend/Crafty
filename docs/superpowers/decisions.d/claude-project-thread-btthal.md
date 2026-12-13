## 2026-12-13 — W3-A First Night: the dawn sky never cuts on a slow page

D+1. **A cut in the sky is the game clock jumping, never the sky's own lag** (supersedes the lag snap in
      `render/skyClock.js` that item 492's rush rate scaled). Beat (e) failed PR #123's required shard 3 three times:
      the sky moved 142 units in a 0.30 s frame and 139 in a 0.09 s one. CI's software renderer draws the rush at
      0.3 to 0.6 s a frame, each stepped by the 0.25 s cap (`game/frameStep.js`), and its 1 s interval fires late and
      then on time; the sky fell more than two rush ticks behind and the old rule, `gap > 2r`, snapped to the clock.
      On a slow phone that is a visible jump of the sunrise. Now `followSkyClock` keeps the game time the last frame
      read (`seen`): it snaps only when the clock itself moved more than two ticks in one frame or went backwards
      (setTimeOfDay, a load, sleep), and pans any lag back at no more than twice the rate. Gates in
      `src/render/skyClock.test.js`: a 0.6 s-frame rush with two ticks in one frame never cuts (red under the old
      snap), the pan back is capped at twice the rate, and two ticks and a unit in one frame still snaps.
      The rest of the 15 to 17-unit reads were the e2e's: it timed each frame by the page's own rAF read, and a frame
      drawn after the read in one page tick and before it in the next put two drawn frames' pan into one page frame's
      time. `readSkyLight` now returns `drawnAt`, the time Atmosphere ran the frame, and beat (e) times frames by it.
      Reflection: two pushes went into explaining the 15-unit reads from the test's side before the shard's own log,
      which held the 142-unit snaps, was read. Process fix: read every failing shard's error lines, not only the
      awaiting job's, before choosing which side to fix.
