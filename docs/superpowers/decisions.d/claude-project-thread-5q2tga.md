## 2026-12-17 (the lock under main's rules; ten e2e shards) — [LOOP]

D+1. **Every land.mjs run takes the lock's rules from main** (frontend/scripts/dev/land.mjs runMainCopy). At 12:14 on
Dec 17 #132 cleared #128's lock 84 seconds after its claim: #132's branch predated the fix that counts a claim as acting
(item 702), and each session runs land.mjs from its own branch, so a branch cut before a rule changed applied the old
rule to everyone. A run whose copy differs from main's now runs main's copy, written beside it as `.land-main.mjs`
(ignored) so its relative imports resolve; `LAND_SELF=1` runs the branch's own copy, for a lane trying a change to it.
The same morning #128's merge with main dropped its fragment's dated heading and prepare refused it under the lock; a
unit test now runs the fold's own check on every fragment, so the push's CI finds it before the claim. Reflection: a
tool that enforces a shared protocol must run one version for everyone; reading it from each actor's checkout let a
fix land and still not apply, and the gap showed only when a stale branch acted on a live one.

D+2. **The WebGL e2e suite runs in ten shards, not eight** (.github/workflows/ci.yml). With First Night's specs (#123)
merged, main's shard 7/8 ran 26 of its 35 minutes on a first pass, and #128's run took it past the cap with one retry
each of shrine-hold and start-before-built: cancelled with all 24 finished tests green, so `ci ok` failed on a verdict
it never got. Ten shards cut each shard's wall time by a fifth; the cap and the retries stay. Reflection: a lane that
adds slow specs moves every other lane's shard toward its cap; the landing that adds them should check the slowest
shard's first-pass time against the cap, as #123's did not.
