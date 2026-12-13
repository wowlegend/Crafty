## 2026-12-13 (W3-A, PR #119's first browser run) — [LOOP] the wave's sector by its placement, and Chromium installed without Microsoft's apt source

D+5. **Beat (b) reads wave 1's sector from where each member was placed, not where it stands.** The first CI run read
     the wave about 5 s after placement, by which time both marchers had walked off the 20 to 30 m ring toward the
     Hearth: 0 of 2 in the sector, and the march then had no wave to read. The siege now keeps each member's placement
     (`x`, `z` in `siege.members`) and the plan's sector half-angles (`siege.halfAngles`); beat (b) waits for the wave,
     stands square at once, checks the sector against the placements and the plan's own half-angle, samples the march,
     and reads the compass wedge last (the wedge points along the bearing wherever the player stands). Mutation-proven:
     the placement record dropped, the half-angles dropped (`siegeRun.test.js`).
     **CI's Chromium install no longer reads the runner image's Microsoft apt source.** A shard failed in 35 s on a 403
     from `packages.microsoft.com` during `playwright install --with-deps`, a source the suite never needs.
     `ci/install-chromium.sh` removes that source on Actions and retries the install three times; every e2e workflow
     calls it. **Reflection:** one shared install step, so the next runner-image change is fixed in one file.

## 2026-12-13 (W3-A U3) — [LOOP] the siege and the cold Hearth on the compass, pinned when behind

D+4. **The compass shows each bearing a siege comes from, and the Hearth's brazier while it is cold, and keeps both on
     the strip when they are behind the player.** `ui/compassMarkers.js` adds `siege:<n>` from `store.siege.bearings`
     (at most two, `bearingCount`), read as directions from the Hearth rather than places, so the wedge points the same
     way wherever the player stands; and, while `hearthLit` is false, a `hearth` marker at `HEARTH_BRAZIER` in HOME's
     place (the evening's errand is to kindle it; both sit within 3.4 m of each other, so showing both only stacked two
     labels). `ui/compassLayout.js` ranks siege and hearth first and holds a `PINNED_KINDS` marker that is out of view
     at the nearer edge, 4 px in, with `pinned` naming the side; `ui/Compass.jsx` draws the siege pip as a wedge and
     writes a chevron (a fixed-width cell, so the label's measured width never moves) toward the turn. Why: a threat
     behind the player was dropped from the strip, which is where a player looks to learn which way the night comes
     from. Beat (b) has no red left, so it now runs in the required e2e suite.
     **Mutation-proven** with `scripts/dev/mutate.sh`: pinning dropped, every pin sent to one edge, siege not ranked
     first, no siege markers, the cold Hearth never shown, and the slot cap dropped each go red (`compassLayout.test.js`,
     `compass-markers-gates`).
     **Reflection and process fix.** A marker the layout places but the pool has no slot for is silently not drawn, and
     only a browser would notice; U3 had to add slots in a third file for the first two to matter. `compass-render-gates`
     now renders the pool and asserts every kind `COMPASS_PRIORITY` ranks has as many pips as the marker builder can
     emit, and every pinned kind its chevron cell (mutation-proven: the hearth slot removed, the chevron cell removed).

## 2026-12-13 (W3-A V2) — [LOOP] health comes back on calm

D+3. **Health regenerates once the player is calm: 6 HP a second of world time, after 4 s of world time with no hit
     and no engaged stance.** `game/vitality.js` holds the rule (`regenTick`, and `isCalm` for the LANDED probe), pure;
     a 2 Hz timer in `GameSystems.jsx`, beside the mana regeneration and held with the world the same way, applies it
     through `healPlayer`. Each tick credits the calm world time since the last one (a tick that straddles the 4 s mark
     only its part after it, at most 2 s a tick, the fraction carried), so the rate holds however late the timer fires.
     The store's `lastHurtAt` (stamped in world time by `damagePlayer`) is the clock, so a hit restarts it and a pause or
     a hitstop does not count toward it; a held tick forgets its stamp, so the release credits nothing for the hold; a
     dead player gains nothing; the HUD bar's 300 ms width transition eases each step. Why: the First Night has no
     potion economy, and without this the second wave met a player the first had already spent. Beat (d) has no red
     left, so it runs in the required e2e suite, and reads its clock in world seconds with both clocks in a red.
     **Mutation-proven** with `scripts/dev/mutate.sh`: the calm check dropped, the straddle credited whole, the span cap
     dropped, a fixed step per tick, the carry dropped, the world hold dropped (a held tick still stamping), and the
     dead-player guard dropped each go red (`pause-holds-timers-gates`, `vitality.test.js`).
     **Reflection and process fix.** The first cut gave a fixed 3 HP a tick; on CI's software GPU the 500 ms timer came
     every 1 to 2 s, so beat (d) read 2.2 HP a second where the rule said 6 (and 0 under WebGPU). A rate tied to a
     timer's count is only as true as the timer, which no unit test with fake timers can show.
     `.claude/rules/game-code.md` (loaded on every `frontend/src/` edit) now says a timer credits elapsed world time.

## 2026-12-13 (W3-A N6a) — [LOOP] the captain's kill breaks the siege, the night rushes to dawn, and the sky pans it

D+2. **The captain's kill breaks the siege on the kill bus, at once.** `siegeRun.js`'s director hears `mobKill`; when the
     dead mob is `siege.captainId` it releases the marchers' anchors, ends placing, marks the siege `broken`, emits
     `siegeBroken` and calls `startDawnRush()` (that action's first caller). It does this in the handler, not on its
     1 Hz timer, because a kill usually lands in a hitstop, which holds that timer; a broken siege launches and marches
     no more until dawn ends it. **The clock rushes:** `dayNight.js` `clockStep` gives the 1 Hz ticker 60 units a tick
     while `dawnRush` is set at night (`DAWN_RUSH_UNITS_PER_SECOND`), clamped to land on the dawn, so setGameTime sees one
     crossing and ends the rush there; from wave 3 (380 of the night's 600 units) day comes in 4 ticks, inside beat
     (e)'s 6 s. **The sky pans:** `followSkyClock` takes the clock's rate, its snap scaled to two of that rate's ticks,
     and Atmosphere passes the rush rate while `dawnRush` is set. The N6a reds leave `AWAITS`.
     **Found by the unit's own probe, not the task script:** the tick that ends the rush also clears `dawnRush`, so the
     sky, up to one rush tick behind, would have been told the base rate on the dawn's own frame and cut there. The sky
     clock now carries the rush rate until it has caught the clock (`carry`); an ordinary jump after that still cuts.
     **Mutation-proven:** the rush call dropped from the kill, the clamp to the dawn dropped, the ticker's step fixed at
     the base rate, and Atmosphere's rate fixed at the base: each goes red (`siegeRun.test.js`, `skyClock.test.js`,
     `daynight-clock-gates`, `sky-clock-gates`); the base-rate sky makes 4 cuts in a rush, the rush rate 0.
     **Reflection and process fix.** In N5 a `git checkout --` meant to undo a mutant wiped an uncommitted edit; the
     repo already had `scripts/dev/mutate.sh`, which owns its backup and restores, but CLAUDE.md pointed at a manual
     `cp`. CLAUDE.md now names the script, and `.claude/settings.json` denies `git checkout -- *` and `git restore *`,
     which discard uncommitted work.

## 2026-12-13 (W3-A N5) — [LOOP] the siege runs: waves placed by identity, marchers on the Hearth, the horn on the crossing

D+1. **N5 lands as `src/night/siegeRun.js`, a plain module in the night chunk, not a `SiegeDirectorSystem.jsx`.** The
     director needs no render tree: `installNight` starts it, it hears the bus's `nightfall` and `dawn`, and a 1 Hz timer
     on the world clock (skipped while the world is held; it adds no capture guard, because a capture sets the clock by
     `setState`, which crosses nothing, so no siege starts under one) launches the waves the clock has reached,
     places at most 3 a second under the night's cap (the horn's clearance retires the day's far, idle mobs through the
     dissolve when there is no room, and a wave waits rather than stand past the cap), tags each member (`siegeRole`,
     `siegeWave`, `elite`, the captain's health scaled) and writes `{ night, bearings, wave, captainId, members,
     placing }` to the store. `spawnMob` takes an `opts` of `{ tag, onAdd }` and still returns a boolean, because dev
     and e2e callers hand its result across `page.evaluate`. The marchers' anchors cross to the worker as `marchX` and
     `marchZ` (main-thread owned, like `staggerUntil`), and the worker's non-aggro branch walks to them with the local A*
     in place of the wander; aggro still outranks the march. The ambient refill holds while `siege.placing`. The horn,
     the chime and the numbered notice ride the bus events, never the `isDay` edge a load also flips. The LANDED probe
     names the new file.
     **The objective changes (supersedes item 499's "else on the player").** With no light within 32 m of the player the
     siege now marches on the lit Hearth, and on the player only when no Hearth is lit. The night is about the home: a
     player off exploring should come back to a siege at the door, not have it follow them, and beat (b) already stood
     the player 32 m out expecting the march on the Hearth. **The ring is about the Hearth's pad (the origin), 20 to
     30 m out**, where the spec measures it. **The lone-land rule** (owed by the task script): a widened sea sector that
     finds no ground sends its member from the land sector, marked `fallback`; a test drives it with land at 180
     degrees only. The widened sector sharing the land wave's side (static F6) is accepted: a wave from the sea against
     two from one side, and the sea one is the rarer case.
     **Beat (b) counts the wave by identity** (`siege.members`), so an ambient hostile can never be read as the wave.
     The N5 reds leave `AWAITS`; beat (b) still waits on U3's wedge, so CI skips it until U3.
     **Mutation-proven:** the lone-land branch removed, the cap clamp removed, `marchX` dropped from the payload, and the
     old `isDay`-edge notice restored: each goes red (`siegeRun.test.js`, `mob-charge-loop-gates.test.js`,
     `notification-channel-gates`, `siege-gates`). The notice gate now also asserts that the `isDay` edge alone (a load
     into night) raises nothing.
     **Reflection.** This cloud session has no browser (the Playwright download is refused), so the e2e beats this unit
     owes ran nowhere before the PR: N5 is proven by the real worker loop and a driven director, and the lived check is
     beat (b) once U3 lands. The process fix, in this PR: no CI job ran the awaiting beats, so a unit that landed could
     leave a beat it owns unrun anywhere. `.github/workflows/first-night-awaiting.yml` now runs every beat under
     `FIRST_NIGHT_AWAITING=1` on a PR that touches the night's code or its spec (not a required check: a red there is
     the unit's work, read in its log).

D+6. **Landing reflection: the first merge under the queue was refused by a hook, and `prepare` called it a conflict.**
     Merging main into #119 left a registry row twice (registry-dedupe) and then the commit-msg gate asked the merge
     commit for a mutation proof of three gate edits that main had already proven in its own commits (a4d91ac3).
     `prepare` printed "Conflicts:" over an empty list. The process fix, in this PR: `prepare` now tells a refused
     merge commit from a conflict and prints the hook's verdict lines, and the commit-msg gate no longer asks a merge
     for a proof of gate files it stages exactly as MERGE_HEAD has them (`carried`, unit-tested and mutation-proven).
     A gate edited during the merge still owes its own proof.
