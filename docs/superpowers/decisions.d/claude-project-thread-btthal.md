## 2026-12-18 (REVIEW:first-night:j1-engaged-spread: a night-1 pair from opposite bearings) — [LOOP]

D+1. **A siege pair stands as far apart as the land allows** (`night/siegeDirector.js` `chooseBearings`). J1 on
   00f7da38 passed seed 2 whole, but seed 1 held its flame at 1.0: its marchers came 90 degrees apart, so a defender
   at the brazier met both in turn 6.5 m out. Among sets with as many land bearings and reaching marchers, the pair
   furthest apart now wins, counted only where both bearings hold land two probes out, so a shoreline bearing earns no
   width and the land sum still decides there (the 90-degree `rich` case keeps its pick). Unit test and mutations
   OB1 and OB2 red; the next J1 run on CI judges the flame. **Reflection:** the engaged-time target held while the
   flame never dipped, so a played night needs both numbers read together before a tune is called done.

## 2026-12-18 (REVIEW:w3b:roar-ring-hidden-by-terrain: the dragon's decals lie on the ground) — [LOOP]

D+2. **The dragon's windup decals drape over the ground they mark** (`render/dragonTelegraphs.js` `placeDecal`). Each
   decal was one flat shape at its centre's ground height, depth-tested, so on smooth ground (the default since item
   751) a hill or a step inside a bite's sector or a roar's ring passed over it and hid the red where the move lands.
   Each vertex now sits on the ground probe under it plus the lift, found by a walk from the centre out along its
   bearing in eight samples, each held to the last one accepted: a slope of any length is followed, and a jump past the
   spacing plus 2.2 m (a canopy, a cliff top) keeps the last ground walked. A first cut held each point within 4 m of
   the centre's height and shared probes per quarter metre; an independent review measured the roar's rim sunk 5 m on a
   30-degree hill and inner points 0.12 m off, so both went. The filled shapes are RingGeometry from the centre in eight
   bands, so their interior drapes too; the fireball's mark drapes once per fireball. A unit case lays every shape over
   a step, a canopy and a 31-degree hillside (DR1 to DR4 red).
   **Reflection:** the decal gate proved 'exactly' on level ground only, and smooth ground made level ground the rare
   case; a gate that fixes the ground at y 0 now states that it does. The row stays open for its frames: look.yml
   shoots eye, hero and wild, never the dragon set.

## 2026-12-18 (AUDIT:critic:camera-in-solid-class: the third-person cameras stop clear of rock) — [LOOP]

D+3. **The roar's reveal and the held view sweep a ball for rock** (`Components.jsx` `sweepCamera`,
   `game/transformCam.js` `revealPullIn`). The reveal lifted the camera 4.5 m back and 2.2 m up with no terrain test,
   so in a tunnel or under a cliff it sat inside rock and saw through the ground. Each frame a 0.25 m ball now sweeps
   from the eye out to the reveal's place and the camera stops where it touches; the held view, whose ray plus a fixed
   gap let a glancing wall come nearer than the gap, sweeps the same ball along its boom. A node census over tunnel,
   overhang and cliff cells (over 900 poses, over 100 of them in rock before) finds none inside rock padded by the
   clearance (TC1, TC2 red). The index chunk grows 544 B. `beastRevealCamera.js` drives only the dev bridge, so it is
   not swept. **Reflection:** a camera clamp proven with a ray holds only head-on; the near plane needs room every
   way, so a camera clamp sweeps a volume, and its census checks a padded block, not the point.

## 2026-12-18 (AUDIT:critic:camera-in-solid-class: the review of item D+3) — [LOOP]

D+4. **The camera sweep starts inside the body, sees fresh blocks, and lies level under a low roof**
   (`Components.jsx` held and reveal branches, `game/transformCam.js` `sweepStart`). An independent review of item D+3
   found: the comet's short capsule (top 0.72 m) left the swept ball poking out of the body under a ceiling it fits
   beneath; looking down tips the boom up, so under a low roof it folded into the body where the old ray at a level view
   had room; a block placed since the last step was not swept; and no test reached the reveal's sweep or the held
   view's 0.25 m clearance (shrinking the ball, or spending the gap twice, stayed green). The sweep now starts at most
   the ball's radius under the capsule's top; it also casts against the unindexed colliders; when a tipped boom meets
   rock, a level boom is swept and taken if it reaches further. Mounted tests now hold the held view 0.25 m off a wall,
   keep the reveal its clearance off a wall every frame, and keep the comet's boom out under a roof while looking down
   (CS1 to CS5 red). Item 835's census proves the pull-in's geometry, not the Rapier call; the mount tests prove that.
   **Reflection:** a census against the test's own model of the world proves the arithmetic, never the wiring; a camera
   clamp is proven on the mounted loop with real Rapier, and each claim in a decision names the test that holds it.

## 2026-12-18 (the landing tooling: knip before the push) — [LOOP]

D+5. **`land.mjs prepare` runs knip in both of CI's modes after the build and the byte budget** (`budgetCheck`). #148
   gave one constant a second name; knip reports that as a duplicate export, the commit hook does not run knip, and CI
   failed it 40 minutes after the push while the lock was held. Each mode takes about 3 s here. Shard 6's lantern beat
   then failed all three tries on two heads, and this record first blamed main's eased Hearth ground; the world thread
   found the ground builds as fast as before, and the next head passed the beat first try in 64 s, so busy CI machines
   were the cause. **Reflection:** every CI-only step that needs no network or browser and runs in seconds belongs in
   prepare, where a failure costs seconds and not a held lock; and a slowdown is blamed on a landing only after one
   head before and one after it are timed on the same kind of machine.

## 2026-12-18 (the language test taps the gear on an iPad) — [LOOP]

D+6. **`locale-setting.spec.js` taps the HUD gear on an iPad viewport with a touch context, not a desktop click.** The
   gear shows while the input gate is live, which on a desktop means the pointer is locked: no desktop player can click
   it. When CI's Chromium granted the world-ready auto-lock inside a Playwright evaluate's user activation (item 377's
   mechanism), the click's pointerdown went to the locked canvas on every retry for the test's 240 s budget: 3 of 3 on
   3d8a1178 and 21ed18d7, once each on 12ad4ca7, a0f7fd1e, 4df19b9e and f2dc22f8. The touch fixture grants no lock that
   no gesture asked for, and a finger on the gear is a path a player has. The assertions are unchanged.
   **Reflection:** a spec whose input no player can make fails by chance and reads as a flake; before retrying one, ask
   which player makes that input on that device.

## 2026-12-19 (every e2e test prints where its frames go) — [LOOP]

D+7. **The e2e fixture prints, after every test, the frames the page drew per wall second since its last load and the
   visible scene's meshes and triangles in all and by part** (`[e2e-frame]`, tests/e2e/_fixtures.js). Play-test groups
   on one CI processor (AMD EPYC 9V45) failed 7 of 8 tries over four runs of a PR with no game code, the rest 1 of 36:
   the horn beat spends 40 to 50 s entering play there against 20, and 50 to 58 s watching wave 1 march against 31 to
   39. Before any spec is cut or split, the readout names which part of the scene a software-rasterised frame pays for.
   **Reflection:** a slow machine type is a performance finding about the test page, so measure the page's frame first;
   a test made cheaper by guessing can lose what it was checking.

## 2026-12-19 (rules specs draw a lean scene) — [LOOP]

D+8. **E2E specs that read the store, the mobs and the camera and never a pixel draw a lean scene: no trees, far
   field, horizon or far landmarks, and a shadow map drawn once, not every frame** (src/devtest/leanScene.js; the
   night beats through enterPlay, and `test.use({ lean: true })` in ember, melee-string, skill-feats, forge,
   dragon-fight and dusk-warning). Item 841's readout put a CI world frame at about 440,000 triangles and 200 to 300
   meshes, 2 to 6 frames a second with the page's main thread 80 to 90 % busy, 14 to 16 with no world; on the slow
   processor the same tests drew 0.4 to 1.5 frames a second at 94 to 99 % busy, and ember, melee-string and
   dusk-warning ran past their budgets. Hiding a mesh changes only what is drawn: colliders, mob floors and Rapier rays
   stay. The night beats go further and draw nothing (`blindRender`: three's render keeps its matrix updates and makes
   no draw call), since they read the store, the mobs and the sky's own clock and never a draw: lean alone left the
   captain beat at 1.2 frames a second and over budget on a slow runner; blind, the horn beat drew 20 frames a second
   where it drew 3 to 5. Nine rules specs then took `lean: 'blind'` (ember, melee-string, skill-feats, forge,
   dragon-fight, dusk-warning, heavy-melee, combat-stance, then panels), after heavy-melee ran past its 240 s on a
   slow runner and panels ran 5.4 min a try.
   place-clear-of-player took it too, passed once and then failed 3 of 3 on the same code: its walks ended after 30
   drawn frames, which was 7.5 s of walking at CI's few frames a second and 1 s blind, where a walk into the shallows
   read as held. Its walks now end after 7.5 s of the world's stepped time, the walk CI always gave them, and it runs
   blind (drawn, even lean, it ran past its 300 s on a slow runner). A spec that reads pixels, or whose subject is
   the frame or a draw (frame-cap, gl-churn, light-pool, the looks), keeps the full scene, and so does every spec not
   named here, so draw-time failures are still met in e2e.
   **Reflection:** a test page pays for everything the game draws; scope what it draws to what it reads, and say so
   in the spec, where a reader sees it. A bound counted in frames is a bound in time only at one frame rate: count
   the world's stepped time.

## 2026-12-19 (REVIEW:first-night:j1-engaged-spread: night 1's first wave presses harder) — [LOOP]

D+9. **Night 1's wave 1 marchers carry 1.6 of a husk's health** (`night/siegeDirector.js`
   `NIGHT_ONE_MARCHER_SCALE`, was 1). Over sixteen played takes (J1 on b4192504 to 605b53e3) wave 1 held 13 to 19 s
   engaged at 79 to 91 % health, a third of a later wave's 21 to 31 s at 2.4, and the night ran 55 to 71 s against
   the 60 s floor. At the later waves' rate of about 7 s engaged a unit of scale, 1.6 adds about 4 s; with the pairs
   28 s apart each marcher is still fought alone, so the level-1 fall to 26 % that kept wave 1 at 1 (when pairs came
   12 s apart) does not return. Proof is the next J1 takes, read in the row.
   **Reflection:** sixteen takes split by wave pointed at the one wave out of line; tune the part the data isolates,
   not the night's total.

## 2026-12-19 (REVIEW:e2e-flakes:dragon-stagger-climb-gap: the climb timed by stepped time) — [LOOP]

D+10. **The dragon-fight stagger case times the climb by the world's stepped time since the last staggered frame**
   (`tests/e2e/dragon-fight.spec.js`), not by the stagger's own clock. On three loaded runners the page drew nothing
   for 5 to 8 s across the stagger's end; the next frame, one step capped at 0.25 s, had the dragon at 6.5 to 7.6 m,
   which the stagger's clock put 4.5 to 7 s past the end. The bound (3 m within 3 s) is unchanged.
   **Reflection:** gates-and-probes rule 8 already said to time motion on stepped time, and its sweep grep matched
   only `worldNow') - x <`, so a bound on a hook's own `now` (`r.now - r.staggerUntil > 3000`) slipped past it. The
   process fix: the sweep now matches `.now -` as well; run on HEAD it finds this case's old shape and two timer
   waits, which rightly stay on the world clock. Make a sweep command match the shape of the defect, not the name of
   the first call site that had it.

## 2026-12-19 (REVIEW:ci:shard-headroom: where a blind page's time goes) — [LOOP]

D+11. **A retried e2e test prints a CPU profile of the page: self time by source file and by function**
   (`tests/e2e/_fixtures.js`, `_cpuProfile.js` `summarizeProfile`, sampled every 5 ms). Blind, the lantern beat (h)
   still ran at 1.7 frames a second with the main thread 91 to 94 % busy on a slow runner (a1eee44b, shard 7), so
   what starves a slow runner is not the draw, and no browser runs in this environment to profile it locally. Only a
   retry samples, so a first try costs what it did, and the failing tests are the ones that retry.
   **Reflection:** I first wrote the profile module over lazy-motion's existing `_cpuProfile.js` (the Write tool
   replaced it whole) and the commit hook's related unit gate caught it. Before writing a new file, `ls` the path.
