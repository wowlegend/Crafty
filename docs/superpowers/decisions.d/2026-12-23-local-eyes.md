# 2026-12-23: a cloud session looks at the game itself

`frontend/scripts/visual/local-eyes.mjs` draws Crafty on WebGPU, in software, on a machine with no GPU. Cloud sessions could
not see their own work before a push, because Playwright's browser host is closed to them, so every look question cost a CI
run. The browser is the binary inside the npm package `@sparticuz/chromium` 158.0.1 (MIT), fetched on first use and not a
dependency of the game. The frames are for drafting; look.yml's real-GPU frames stay the verdict.
