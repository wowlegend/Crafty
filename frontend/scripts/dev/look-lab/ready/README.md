# Eighteen patches that wait to land (paused Jan 1 2027, 20:03 Hong Kong time)

The live-picture work stopped here on purpose. Everything it has not landed is in this folder: `ORDER` names the patches as they are to be laid, `MADE-ON` the commit of main they were
made on. This branch itself carries main's old history: never merge it, take the patches.

To go on, on a new branch of today's main: `for n in $(cat ORDER); do git apply --3way --index $n.patch && git commit ...; done` from the repository's root. Each brings its decision file.

**Rule: nothing lands without a phone's and a laptop's time.** Times are ms of the card on the rented Mac (a slow share of an M1) more than main. "16" is the run of 16:31 with sixteen of
them laid together; the run of 19:07 (Actions run 53129679586, of this branch's push of 19:06) holds all up to `c38`, in the form they had then, and was still going at the pause: read its
`PAIR` lines first, phone job 164523116825, laptop job 164523116591.

| patch | stands on | times so far | still needs |
|---|---|---|---|
| `c35` a phone's simple shadows; the wave out of the sun's map where its shadow doesn't fall | main | in "16"; 284,000 to 154,000 triangles in the map by the village | the run of 19:07 (lane by night) |
| `c31` `c32` `c33` `c34` the village: stall, square, fire, cottages | each on the one before | in "16"; lane by night on a phone +8.5 (1.3 to 20) for all sixteen, whose it is unknown | the run of 19:07 times these alone in the lane |
| `c36` far things keep their colour | main | two numbers; nothing to ask | the run of 19:07 |
| `c23` the frozen wave | `c35` | none | the run of 19:07 (`wave`), a look in the running game |
| `c29` small things by reach of arm | `c35` | none | the run of 19:07 |
| `c08` the endless night in drifts | main | none, no place to time it | the run of 19:07 (`all`) |
| `c14b` bamboo and cherry woods, with `c24` firs in skirts | `c08`; the two go together | phone: cherries +1.7, bamboo nothing, firs +0.8. Laptop: cherries +7.9 to 8.7, bamboo +12.8 before `c24`, firs +2.5 | a new run: since 19:05 one cherry in five weeps, and far woods are pink |
| `d00`, `d87` snow on firs | main | no gain | goes with `c24` |
| `c19` old rock over the caves' mouths, new worlds only | `c14b` | phone +1.7, laptop +7.6 at a cave's mouth with all the others | the run of 19:07 |
| `c37` each land its own shore | main | nothing to ask | the run of 19:07 |
| `c38` a lamp behind you costs nothing | main | lighter by night | the run of 19:07 |
| `c39` a crowd by its size | main | twenty monsters 460,000 to some 90,000 triangles on a phone | a run of its own at `night` |
| `c40` lanterns in the cherry trees, lights on the lake | `c14b` | 20,000 triangles on a phone, 50,000 on a laptop | a run of its own at `blossom`, `wave`, `lane-night`, and its film |

**Checked:** types and lint are clean on `MADE-ON`, and so are the tests of the wave, the lanterns, the cherry woods and the far shore. The whole suite passed for all eighteen on 7ba77c7206,
the main of an hour before; it has NOT been run since they were laid on `MADE-ON`, where `c35` and `c23` met main's own change of the wave (`StandingWave.tsx`, `standingWave.ts`) and were
joined with it by hand, nor since `c14b` and `c40` got their last touches. Run it first.

**A phone is over its 16.7 ms at two places, on main:** a night with a crowd of monsters about one (17.8, 15.6, 18.4; `c39` is for it), and the village's lane by night (16.1, 19.7, 16.8;
`c35` and `c38` are for it). No one thing in them is dear: grass is 2 to 4 of them, lamps 3 to 5, the crowd 5.

**Next:** 1. the whole suite. 2. Read the run of 19:07 and land what it clears, by day first. 3. A pair run for `c39`, `c40` and `c14b` (a push whose title says `[pair] [only all|c39|...]
[at night,lane-night,blossom,first,wave] [rounds 10]`). 4. The film of the evening by the lake: `[film lake-lights,lake-walk,lake-night --fps 30 --scale 1.5 --crf 21] [of main] [with ready]`;
its three shots are in `frontend/scripts/visual/_look.mjs`. The island of falls stays out: 70 ms on a laptop where its bar was 61.
