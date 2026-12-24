// keepWorlds.ts: what Safari does to worlds nobody comes back to, and when a player is told.
//
// Once Safari has been used on seven days without a touch on a site, it deletes all that the site's pages kept (webkit.org/blog/10218), and a yes to
// navigator.storage.persist() was seen not to stop it (webkit.org/b/209563). The game opened from the home screen, or from a Mac's Dock, is not
// Safari to it: its worlds are its own, and WebKit calls their loss that way a bug. So a player in a tab is told once in play, as soon as there is something
// to lose; the title offers the way once, at a later visit; and it stands on the Worlds page. Nobody else ever sees it.
import { stance } from '../game/stanceState.ts';
import { settled } from '../game/road.ts';
import { fromIcon, needsIcon } from '../input/fullScreen.ts';
import type { GameState } from '../store/gameState.ts';

/** Safari's own name ends so; the browsers that wear it put theirs in between or after, but for Brave, which says it another way. */
const isSafari = () => /Version\/[\d.]+ (Mobile\/\w+ )?Safari\/[\d.]+$/.test(navigator.userAgent) && /^Apple/.test(navigator.vendor) && !('brave' in navigator);
const inDanger = () => typeof navigator !== 'undefined' && isSafari() && !fromIcon();
/** Where an icon is the way out of it. Not at an address the game had before: made there it would open that one for good (game/newHome.ts). */
export const safariForgets = () => inDanger() && !window.__home;
/** There the way to the new address comes first, and its players go along by themselves. While the new one takes nobody, or does not answer, their worlds
 *  stay where they are, and a copy is what keeps them. */
let staysHere = false;
if (typeof window !== 'undefined') void window.__home?.then((said) => { staysHere = said?.open !== true; });
export const onlyCopiesKeep = () => inDanger() && staysHere;
/** On a Mac the way out of it is the Dock: only an iPhone's and an iPad's Safari know `standalone`. */
export const byDock = () => safariForgets() && !('standalone' in navigator);

// Kept for this browser: that the title has offered the icon, and how far Safari's players are told.
const OFFERED = 'crafty_home_offered', TOLD = 'crafty_safari_told';
const here = new Map<string, string>();
const said = (key: string) => { try { return here.get(key) ?? localStorage.getItem(key); } catch { return here.get(key) ?? null; } };
const say = (key: string, what: string) => { here.set(key, what); try { localStorage.setItem(key, what); } catch { /* storage blocked: said again next visit */ } };

/** What the title offers the icon for: to keep the worlds, to fill the screen, or not at all. */
export const homeWord = (): 'keep' | 'fill' | null => (safariForgets() && said(TOLD) !== 'offered' ? 'keep' : needsIcon() && !said(OFFERED) ? 'fill' : null);
/** The title has made its offer: closed, opened or passed over for a game, it is not made again. */
export const homeSaid = () => { say(OFFERED, '1'); say(TOLD, 'offered'); };

/** Nothing is up, nobody is about to strike, it is day, and the first night is behind them. */
const calm = (s: GameState) => s.isDay && s.isAlive && settled(s) && !s.panelCovering && !s.missionHere && !s.missionCard && !s.coach && !stance.engaged && !s.fightSize && !s.bossActive && document.visibilityState === 'visible';

/** The world was just saved in play: the moment to say it, if it was never said. */
export function tellOfSafari(s: GameState) {
  if (!calm(s) || !(safariForgets() || onlyCopiesKeep()) || said(TOLD) !== null) return;
  say(TOLD, 'in play');
  s.addNotification?.('notice.safariForgets', 'info');
}
