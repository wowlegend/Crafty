// keepStorage.ts: asking the browser to spare what this page keeps when it needs the room. Until it says yes, a disk that is nearly full may cost a
// player every world: storage is thrown out whole, the site used longest ago first.
//
// Chrome, Edge, Brave and Safari answer by themselves, by how much the player has to do with the game, so a no is asked again at the next
// visit. Firefox puts the question to the player, and there it waits for them to press Save. It is no help against what Safari does after a week
// without a visit (ui/keepWorlds.ts).
let asked = false;

/** Something worth keeping was just saved; `pressed`, because the player asked for it. */
export function keepStorage(pressed = false) {
  if (asked || (!pressed && /Firefox\//.test(globalThis.navigator?.userAgent ?? ''))) return;
  asked = true;
  try { void globalThis.navigator?.storage?.persist?.().catch(() => {}); } catch { /* a page that may keep nothing */ }
}
