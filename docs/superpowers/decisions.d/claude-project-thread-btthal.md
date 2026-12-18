## 2026-12-18 (AUDIT:ultra-1101:5-render-2: the dragon's fireball reads from the way it flew) — [LOOP]

D+1. **A fireball's hit reads from 4 m back along its flight** (`game/dragonMoves.js` `fireballSource`,
   `render/BossEntity.jsx`). It bursts on its mark and hits a player within 1.6 m of it, so the burst point that was
   passed as the hit's source stood beside the player's feet, and the damage glow pointed wherever the player stood off
   the mark. Read back along the flight, as an arrow's hit already is, the glow points toward the dragon. Lava keeps
   its zone centre: the glow points at the middle of the burn and the way out is away from it. Gated through the real
   store in `tests/gates/dragon-hit-source-gates.test.js` (mutation-proven); the row closes.
D+2. **A spell press counts as a cast only when its projectile goes out** (`EnhancedMagicSystem.jsx`,
   `Components.jsx`). The call site counted every press after castSpell, so a press with no mana or no life added a
   cast to the Stats panel and the spell achievements. castSpell now counts at the one place it returns true, the
   producer of the fact, and the call site no longer counts. Gated in `tests/gates/cast-outcome-gates.test.jsx`
   (mutation-proven); REVIEW:w2f:spell-stat-counts-refused-casts closes.
D+3. **With a voidhand block held, T hurls it and F slams it, and a grab ends a heavy's charge**
   (`input/expressVerbs.js`, `input/primaryInput.js`, `Components.jsx`). The voidhand design re-skins the held
   clicks and suppresses melee and spell; the express keys came later and were never re-skinned, so T swung the sword
   and F cast through a full hand. They now take the clicks' verbs (a design call: the keys mirror the buttons they
   stand for), and a release with a block in hand cancels the charge as the press already refused one. Gated in
   `combat-keybind-gates` and `primary-input-gates` (mutation-proven); ACTIVE_PLAN:bakeoff:candidate:t-swings-the-sword
   closes.
D+4. **A save with no progression slice loads a fresh build-day record** (`store/useGameStore.jsx`). It loaded an
   empty ember bar but kept the session's build-day record, another world's spent allowance; the test that pinned
   that reading changes with it (REVIEW:w2f:slice-less-build-day closes).
D+5. **Reflection.** The row's earlier pass gave each hit "a source" and stopped there; a source is only right when
   the angle it makes is. The gate now reads the angle the store writes for a placed geometry where the wrong source
   would point the other way, which is the shape any later hit-direction gate should take. The cast count makes the
   same point from the other side: a fact is counted where it is produced, not where a caller guesses it happened.
D+6. **A chest mined before its placement's answer pays back the chest** (`world/cellEdits.js`, `world/mineAtHit.js`,
   `world/placeAtHit.js`). The mine decided its drop from the `chests` Map, written only on the answer, so it paid one
   wood. The batch now says at the post what its cells drop and the single mine takes it at the click. Two exploits
   the first cut opened, a second chest from stone placed in the same cell and a chest drop for a stone the worker
   holds, are gated too (`build-edit-order-gates`, mutation-proven); REVIEW:l7:chest-mined-before-its-answer-pays-wood
   closes. **Reflection:** a fix that adds a ledger must be fuzzed against the ledger's own races; writing the two
   neighbouring interleavings as tests found both exploits before a review did.
D+7. **Settings has a language button, and the choice is saved** (`ui/GamePanels.jsx`, `game/settingsPersist.js`).
   The only locale control was the DEV showcase's and the locale was never saved, so the shipped game had a full
   Chinese translation no player could reach. The toggle sits in Settings beside the other dials (a design call: the
   pause menu is where a player looks for it, and the title screen keeps its one button); a boot restores the saved
   locale through setLocale, never by a raw write. AUDIT:replica-1101:4-ui-10 closes, and the three rows it made latent
   (4-ui-7, 4-ui-8, 5-render-7) now bite a real player.
D+8. **Every game notice is a string key** (`ui/notifications.js`, `game/rewardNotice.js`, the quest, loot, XP,
   weather and talk call sites). Toasts passed English sentences, so a Chinese player read achievements, rewards,
   drops and weather in English. A var may be a key or a list joined by the locale's separator, and a notice raised
   with `each` skips the key dedupe so two rewards both show. `notice-literal-gates` scans every addNotification
   call and fails a literal or an unknown key (mutation-proven); REVIEW:w2d:notifications-english-literals closes.
   **Reflection:** five tests read `n.text`, an implementation detail; they now read what the player sees through
   `notificationText`, so the next change to the toast's shape will not break them.
D+9. **J1 misses a night whose marcher stood 30 s short of the brazier** (`scripts/visual/_firstNight.mjs`). The
   verdict read health, engagement and the flame, so a wedged siege read as a flat flame, not as the stall it was. The
   probe times each marcher's longest stand within 3 m of one point every tick on the play clock, and an unread hold is
   a miss (`first-night-trace-gates`, `first-night-verdict-gates`, mutation-proven). The ramp at the Hearth's raised
   step stays with the world lane; REVIEW:first-night:marchers-stall-se stays open until a J1 take reads under 30 s.
   **Reflection:** a row's acceptance named a number no instrument read; writing the instrument first turns the next
   take into evidence. A row whose acceptance has no reader should get one before its fix.
D+10. **The dragon give-up gate stands six minutes and plays a kill and a return**
   (`boss-persistence-hook-gates`). A minute's stand passed a lair re-armed by a timer at 70 s, and no case killed a
   quietly resumed fight, so a quiet flag never cleared kept the return's entrance off and stayed green. Both mutants
   (MA1, MA2) now go red; REVIEW:w3b:give-up-gate-gaps closes. **Reflection:** a stand's length was picked by feel; it
   is now asserted against the cycle it guards, so a later change to the retry timing breaks the setup, not the proof.
