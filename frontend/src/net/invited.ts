// invited.ts: whose world this page was opened to join: a friend's, by its code (`?join=CODE`), or one open to all (`?open`).
const asked = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
export const invitedTo = asked.get('join');
export const toOpenWorld = invitedTo === null && asked.has('open');

/** The tab's note of a world that was open to friends when its page went (net/leftOpen.ts), and whether there is one. */
export const OPEN_DOOR_KEY = 'crafty.openDoor';
export const doorLeftOpen = (() => { try { return window.sessionStorage.getItem(OPEN_DOOR_KEY) !== null; } catch { return false; } })();
