# A bot plays the game on a stepped clock

`frontend/scripts/play/playtest.mjs` plays fights, whole nights and the opening in the real game and prints what the
player met. 36 duels take about 40 seconds on a four-core cloud machine, six nights about 75, two openings about 25.

- **Why.** How a fight feels was tuned on one or two takes of a night played in real time. A change can now be judged on
  a dozen seeds at three skills before anyone plays it.
- **How.** The page's timers, frames and clocks run on a virtual clock that moves only when asked (33 ms a step), and
  each step waits for the AI worker's answer, so monsters think at their usual rate. Nothing is drawn (`__e2eLean`
  'blind'). `_bot.js` reads the monsters and acts through a player's inputs, with a reaction time, an aim and a turning
  speed for each skill.
- **The stall, for whoever meets it next.** Runs froze for 2 to 20 seconds at a time. It was pointer lock: once a headless
  Chromium grants it, the browser process synthesises mouse moves without end (63,000 in 1.6 s) and the compositor
  thread drowns. The tool refuses the lock. A fake WebGL context was tried and is not needed.
- **What it does not say.** Whether it is fun. The bot knows where everything is and never reads or looks about, so its
  times are the least a player needs, and its deaths are fewer.
- **No test of its own.** Its numbers are its check; nothing a player sees depends on it.
- **Our Vite servers pass `--bypass-lock`** (`scripts/visual/_serve.mjs`). Vite 8.4 allows one server a project and checks
  by PID; a server killed in a container stays a zombie that still answers, so every second run failed to start.
