# A recorded sound unpacks when it is heard (2026-12-24)

The two recorded banks are 2.4 MB as they come and 57 MB unpacked, and a phone ends a page that holds too much. Now the short
sounds (steps, blows, every grain of a fight) keep their first take out, so none is late; a cry, a bell or thunder has none out
until it is first heard and may come a frame late then. Hearing one takes out all its takes, and they go away again after a
minute unheard (`src/audio/takes.ts`). The recordings are the same, at the same rate.

`scripts/perf/memory.mjs --software --tier med`, sound held: 52 to 14 MB as play begins, 64 to 25 after a run, 64 to 34 after
a crowded night and a fight.
