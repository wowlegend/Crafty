# 2026-12-23: the HUD stands on the world

Everything drawn over play was rebuilt in Firelight (`theme/hud.css`, `ui/hud/`). No piece has a box: type carries an ink halo,
and only the way at the top and the news have a local shade.

- **Cut, because a player lost nothing by it:** the combat log, the settings gear, the touch tray, the separate day dial,
  the coordinates, the numbers on foes and the boss, the controls hint, the quest list on the screen.
- **One place is followed.** `ui/following.js` picks it (the story's target, else a shrine, else the Blight Heart); it alone has a
  distance on the compass. Every other place is an icon.
- **The day is the map's rim:** the sun and the moon go round the minimap.
- **Talk is a prompt** (`ui/hud/ActPrompt.jsx`): it says what a press does here, and on a thumb screen it is the button.
- **Two places wait for the missions:** `clue` (a line, or `{ key, vars }`) and `powers` (`[{ id, icon, label }]`) in the store.
- **Places are CSS alone**, by `[data-hud]` (keys, tall, phone, short). `tests/e2e/hud-at-rest.spec.js` holds every piece apart at
  eight screen sizes with everything up at once.
- Notices were cut to one short line each.
