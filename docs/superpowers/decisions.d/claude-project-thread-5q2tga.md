## 2026-12-17 (graphics thread: a claim restarts the landing lock's idle clock)

D+1. **A claim restarts the holder's idle clock** (frontend/scripts/dev/land.mjs holderIdle). The clock started at the
later of the head's push and its `ci ok` verdict, never at the claim, so a PR that waited its turn with a green head
read as stopped the moment it took the lock. #128 claimed at 08:10:46Z with `ci ok` green since 07:10; #130's claim
nineteen seconds later "landed it for it", pushing #128's pre-fold head to main, and #130 then folded #128's fragment
as its own items. Nothing was lost (the code was green and is live; the items are numbered once), but the landing was
not the holder's. Reflection: the idle rule was written for a holder whose CI finishes while it holds the lock; every
rule that reads time since an event needs the event that started the holder's turn too, and its test now has the case.
