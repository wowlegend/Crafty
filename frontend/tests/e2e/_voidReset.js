/** Init script (page.addInitScript): counts the game's void-fall resets in window.__e2eVoidResets. The Player loop's
 *  void guard (Components.jsx, game/spawnPlacement.js isVoidFall) logs 'Player fell into void' as it returns the body to
 *  the spawn hold, and that warning is the reset's only mark a spec can read. A walk that compares the count before and
 *  after tells a reset from a long step whatever the distance: on a slow software-rendered runner the key-up lands
 *  several 0.25 s frames after the walk's stop, so a step can run 20 m and more on the ground. The warning is passed on,
 *  so the page's console reads as before. Self-contained, because an init script is sent as source. */
export function installVoidResetCount() {
  window.__e2eVoidResets = 0;
  const warn = console.warn;
  console.warn = function countVoidResets(...args) {
    if (/fell into void/.test(String(args[0]))) window.__e2eVoidResets += 1;
    return warn.apply(this, args);
  };
}
