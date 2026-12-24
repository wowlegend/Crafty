# The offline copy waits for the world (2026-12-24)

As the land of a first visit stood, the page registered its service worker, which asked for some 390 files at once, 16 MB, ahead of
the village's people. `tests/phone/first-visit.mjs` blocks service workers, so it never saw that. Now it registers half a minute
after the world shows, takes two files at a time at low priority (a browser also installs a new version by itself as the page
opens), and the first-visit test fails when it begins within twenty seconds of the world.

That test also opens an ordinary page first. It empties the Mac's store of built graphics programs, and the browser's own went with
it: six seconds of the browser's text and shadows were counted as the game's.
