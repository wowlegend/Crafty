---
paths:
  - "frontend/tests/**"
  - "frontend/scripts/**"
  - "frontend/src/**/*.test.js"
  - "frontend/src/**/*.test.jsx"
---
# Tests and probes

**Write a test for what the game does, never for how its code reads.** A test that opens a source file and matches text
breaks on every rewrite and has caught nothing a player saw: do not write one, and delete the one in your way.

Where a test goes:
- **Logic** (`*.test.js`, vitest, seconds): rules, numbers, state, workers, saves. Most tests belong here. Drive the real
  module; step the real loop (R3F's test renderer, a stepped clock) rather than mocking it.
- **Play** (`tests/e2e/*.spec.js`, Playwright): only what needs a browser. `full.yml` runs them all on main on a real GPU.
  A landing waits for the groups named in `.github/workflows/ci.yml`: add a spec there only if the game is not playable
  when it fails, it is steady, and its group stays under about 3 minutes.

Writing one that means something:
1. See it fail first, on the code without the fix.
2. Show the instrument works before you assert an absence: "nothing moved" means nothing from a dead probe.
3. Put the preconditions in the failure message (was the player alive, was input on, was the world built).
4. Never swallow a readiness wait: the test then runs in a world with no ground and no monsters, and passes.
5. Time things on the game's clock (`worldNow`, or stepped time for anything that moves). CI's software renderer draws a
   frame in seconds, and the world takes it as one capped step.
6. Aim at where the target stands inside the input event, not where it stood a wait ago.
7. A setup that needs a cliff or a wall builds one; the generated world will change under it.
8. Open the image. A passing DOM test has shipped brown text on black.

Tools: `tests/e2e/_boot.js` boots the game and enters play (`startPlayActive` for real input). `lean: 'blind'` stops the
page drawing, for a rules spec that reads no pixel: 3 to 10 times the frame rate on CI. `E2E_GPU=1` draws on the
machine's own GPU. Probes live in `scripts/visual/` and start their server with `_serve.mjs`. `scripts/ci/prod-smoke.mjs`
is the one check that loads the production build; everything else drives the dev server.
