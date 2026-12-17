## 2026-12-17 (the landing lock survives a holder that stops) — [LOOP] Kevin's "keep going on everything for Crafty autonomously"

D+1. **A session holding the landing lock polls CI in the same turn until it lands or releases, and the next claim
     clears a holder that has stopped.** Twice on 2026-12-17 a thread ended its turn holding `land:landing` while its
     CI ran; nothing woke it to finish, and the PRs queued behind it waited on the 120-minute age rule alone. Now
     `land.mjs finish --wait` polls for up to 9 minutes in one call (exit 3: call again), CLAUDE.md says never to end
     a turn holding the lock, and `claim` reads the holder's head: a holder whose `ci ok` finished over 15 minutes ago
     with no push since, or with no `ci ok` run 30 minutes after it claimed or pushed, has stopped (`holderIdle`).
     Whoever claims next clears it, queued or not: a stopped holder whose head passed and still contains main is
     fast-forwarded onto main for it, since its work was done and only the last push was missing; any other goes
     back in the queue. A holder whose CI is still running is never cleared before the 120-minute rule. The same
     gap sits at the front of the queue: a first-in-queue that has not claimed 10 minutes after it got its turn with
     the lock free (the repo's newest landing-label event) goes to the back on the next claim, so a queued session
     also keeps calling `claim` in its turn. Its first live run skipped #123 after 10 idle minutes, then #126 and #128
     a minute apart, because the grace was counted from the lock's release rather than from each one's turn; fixed
     before this landed. Reflection:
     the first design trusted every holder to come back, and a session's turn ends without anything that brings it
     back, so the rule moved into the tool that every next session runs anyway.
