## 2026-12-19 (prepare and an unread merge base) — [KEVIN] "Maximal agentic autonomy and minimal manual burdens"

D+1. **prepare asks for a hand merge of every doubled registry row when it cannot read the merge base's registry**
     (`scripts/dev/land.mjs` registryAfterMerge, doubledIds). On #149's merge of main a8d7134a, prepare kept main's copy
     of REVIEW:ci:shard-headroom and dropped this branch's runner-by-CPU evidence, though both sides had edited the row
     since the base and item 836 says that is a hand merge. The same functions on the same refs, run again by hand, name
     the conflict; the one path that yields main's copy is a base read as empty, which makes every doubled row look new
     on both sides. A base that cannot be read now stops prepare with the doubled ids for a hand merge instead.
     REVIEW:landing:prepare-collapsed-both-edited stays open until the live run's cause is seen. Mutation-proven in
     `tests/scripts/land.test.js` (the unread-base guard dropped; doubledIds counting nothing).

     **Reflection.** A fallback to empty input is a silent decision; where empty changes the verdict, the fallback has
     to stop and say so.
