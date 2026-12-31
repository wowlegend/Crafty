// invited.ts: whose world this page was opened to join: a friend's, by its code (`?join=CODE`), or one open to all (`?open`).
import { isVillage, NEW_VILLAGE } from './village.ts';

const asked = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
export const invitedTo = asked.get('join');
export const toOpenWorld = invitedTo === null && asked.has('open');
/** A night that somebody sent (night/openNight.ts). */
export const nightSent = invitedTo === null && !toOpenWorld ? asked.get('night') : null;
/** `?film`: the end of a lord is filmed (night/film/) however slow the game is, for a test on a machine that draws eight a second. */
export const filmAsked = asked.has('film');
/** The law under which a land is asked for (night/openLaw.ts). */
export const lawAsked = invitedTo === null && !toOpenWorld && nightSent === null ? asked.get('law') : null;
const named = asked.get('open') ?? '';
/** The one of them where a friend is (`?open=open-7`), if it has room; or friends' own village, or a new one (net/village.ts). */
export const openWorldOf = /^open-\d{1,4}$/.test(named) || named === NEW_VILLAGE || isVillage(named) ? named : null;
export const toVillage = openWorldOf?.startsWith(NEW_VILLAGE) ?? false;
/** Whether this build is for a site that has them (wrangler.jsonc OPEN_WORLDS): then the title has their door. */
export const hasOpenWorlds: boolean = import.meta.env?.VITE_OPEN_WORLDS === 'yes';

/** The tab's note of a world that was open to friends when its page went (net/leftOpen.ts), and whether there is one. */
export const OPEN_DOOR_KEY = 'crafty.openDoor';
export const doorLeftOpen = (() => { try { return window.sessionStorage.getItem(OPEN_DOOR_KEY) !== null; } catch { return false; } })();
