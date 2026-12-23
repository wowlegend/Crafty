# How fast Crafty runs on a real phone, tablet or laptop

No machine of ours is a phone. So the game tests itself: **crafty-game.vercel.app/?speed**, or Settings, Picture, Speed test.
One press, and it plays by itself for about two minutes: the first seconds after Start, a walk out of the village, a fight, a crowded night, the parts of the
picture one by one, the walk again, the three picture settings. Then one screen with the result and a button that copies it as
text. It plays a world that nobody keeps, touches no save, and sends nothing anywhere. The code is `frontend/src/speedTest/`.

| Number | What it is |
|---|---|
| fps | Pictures drawn a second, over twelve seconds. In brackets the slowest and the fastest quarter of that time. |
| slowest 1% | One picture in a hundred stood on the screen longer than this. 17 ms is a smooth one at 60. |
| stutters | Pictures that stood longer than 50 ms: those a player sees. |
| code + page | What the game's own code took for a frame, and what the browser then took to lay out and hand over the page. |
| code alone | The code for one frame at its quickest, stepped by hand with nothing else going on. |
| graphics | What the graphics chip takes for one frame at full speed: frames are held back, sent at once and waited for; the time of one is taken from that of thirteen. In brackets, from each of four tries. |
| first seconds after Start | Told apart from the scenes: a page gets ready what it draws for the first time, and stops for it. |
| spare at 60 | What is left of a sixtieth of a second when the busier of the two is done. More left is a cooler device. |
| held back by | `card`, `script`, `beat` (the browser itself gives fewer frames: Low Power Mode), `other` (neither explains it). |
| by part | What a frame gains with that part off. `finish` is what is left with nothing in the world drawn. Less than the whole view's own range is a guess. |
| end against start | The walk played twice, and a fixed task for each chip at the start and near the end. A hot device does less. |

**What it cannot tell.** Heat and battery: no browser says. The phone's model and system version: Safari hides both. Graphics
time where only WebGL draws. How long the chip takes in play, when it slows itself down because it has time over: what is
timed is its fastest.

**Reading it.** One run is not an answer: on GitHub's Mac the same build, played twice, differs by up to half. Compare the
brackets, not the middles. The graphics time is the steadiest number here, and the one to compare between two versions.

**The same test here.** `node scripts/perf/speed-test.mjs --screens mac,iphone,ipad` plays it in Chromium and prints the same
text. The label `speed-test` on a pull request does so on GitHub's Mac (`perf.yml`), in Safari and in the iPhone and iPad
simulators (`safari.yml`), where the chip is the Mac's and the numbers say nothing of a phone. Its scenes are those of `_scenes.mjs`.
To compare two builds for a landing use `scripts/perf/speed.mjs`: it lets them take turns.
