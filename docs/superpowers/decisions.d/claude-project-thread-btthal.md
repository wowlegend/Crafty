## 2026-12-17 (W3-A J1) — [LOOP] dawn lets the night's marchers go; the respawn beat split to fit its budget

D+1. **Dawn releases the night's marchers to the day** (`night/siegeRun.js` release: march anchor, siege role and wave
     taken off, the mob made natural, its rout ended). Why: beat (h) went red on 72cea830 because night 1's twelve,
     never untagged at dawn, still counted as the siege on night 2: the horn's clearance spares a siege mob, so they
     held night 2's cap of 20 with its first eight and its captain was never placed. A released marcher is a day mob
     like any other, which the next horn may retire. Reflection: the release was tested on a load but never as night 2
     placing in full with night 1 alive; the process fix is that test (siegeRun.test.js, night 2 placed whole with
     night 1's survivors walked off), mutation-proven by keeping the siege role, and the gates for a lantern mined
     before its placement's answer and for marchers routed from a player risen among them.

D+2. **Beat (f)'s third death is beat (i), on its own page** (`tests/e2e/respawn-mined.spec.js`). Why: three deaths on
     one starved software-GPU page did not fit the 120 s budget: (f) ran out 3 of 3 on #133's merged head and once on
     main 59fdec7b, 13 to 53 s spent coming into play and up to 52 s a death, the third never reached. The three checks
     are unchanged; nothing was skipped and no timeout widened. Reflection: the beat's budget was set by its first
     two deaths and never re-read as the world grew heavier; the process fix is the per-step laps every beat now logs,
     which named the cost here at once.

D+3. **Night 1's pairs come 20 s apart, not 16** (`night/siegeDirector.js` NIGHT_ONE_GAP_UNITS 50). Why: J1 held a
     hostile within 8 m for 47 to 61 s over ten takes against the brief's 60, its trace showing a wave fought in 10 to
     20 s and idle about 50 s after. Engaged time is the union of the pairs' fights, so a wider gap adds to it without
     a second foe at once; more health in wave 1 (a take at 26 % low there) or a larger wave (the cap fits 12) cannot.
     Reflection: four rounds moved this number by a few seconds against a spread of about 14 s from two takes a head;
     the next round reads the trace's per-wave fight time, not the total, before it moves a knob.
