# What lands is read afterwards (24 Dec 2026)

Until 23 December a change waited for a fresh reader before it landed; to land in minutes that was cut to risky changes only, and
nothing said which had been read. The next morning fifteen fresh readers went over the hundred landings since the last full review. They found 105 faults
that every check had let through; 104 were real, some older than the day. None of them was of a kind a test had been written for: memory that only
climbed on a phone, pictures used after they were let go, a monster nobody could kill in a friend's world, rewards lost between two moments.

So reading comes back, but after the landing and in batches (`.claude/skills/read-landings/SKILL.md`): a landing waits for nobody, one read covers all that landed,
and what it finds lands as any fix does. `npm run read` counts what is unread and leaves moves out; `memory/reads/` holds one file a batch, so two sessions never
write the same one. Reading before a landing stays for what does its harm at once: saves, friends' messages, the server functions, the landing scripts.

Tried and left out: a check that stops a landing nobody has read (it would bring the wait back), and a reader told what the change was for (such a reader looks where it is
told to). Known faults in the libraries are asked for by `npm run orient` and at a change of the lockfile (`scripts/ci/known-faults.mjs`): the old
pipeline asked at every landing, so a fault made public overnight stopped them all.
