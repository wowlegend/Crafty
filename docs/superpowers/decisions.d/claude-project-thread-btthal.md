## 2026-12-20 (each notice on screen once) — [LOOP]

D+1. **The bottom-left combat log holds the notices whose toasts have gone, so no notice shows twice at once.** The log
drew the toast stack's own live list, so on a keyboard every notice stood twice while its toast lived: the first
real-GPU dragon frames show the dusk warning top right and bottom left (item 857's run). A notice now shows in the
toast stack while it is live, then in the log for 20 s after it leaves, the newest 8 at most, so the log is the "what
just happened" read for a toast the player missed. `nextLog` (src/ui/CombatLog.jsx) is pure; the gate drives the
departure, the expiry and the cap, mutation-proven. Reflection: the HUD check reads overlaps between surfaces, never
the same words on two of them at once, so the duplicate passed it; a frame read by eye on a real GPU found it.

D+2. **`land.mjs finish` pushes the sha whose `ci ok` it read, not HEAD.** #157's first finish read the verdict on its
head, and while `--wait` polled I committed a cursor edit in the same worktree; the push of `HEAD:main` then sent that
unchecked commit, and main's strict check refused it. Branch protection caught it, so nothing unchecked reached main,
but the landing failed and the lock dropped. Pushing `${head}:main` lands what was checked; a later commit simply
waits for its own landing. Reflection: a command that waits must act on what it verified, never on what the worktree
holds when it wakes.
