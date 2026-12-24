// fullScreen.ts: the whole screen for the game, where the browser gives it. Asked of the browser itself, never guessed from
// its name: the same Chrome or Brave can on a Mac and on Android and cannot on an iPhone, where every browser is WebKit and
// only a video may fill the screen. There the way to it is the home screen icon (ui/HomeScreenPage.tsx).
//
// A finger's press on play takes it; a computer has a button for it (ui/FullScreenButton.tsx), since a mouse player may have
// another window to watch. Leaving it is a player's no, and is remembered until they press the button again.
import { useSyncExternalStore } from 'react';
import { byFinger } from './pointerLock.ts';
import { isTouchDevice } from './touchDevice.ts';
import { isTextEntry } from './textEntry.ts';

const KEY = 'crafty_full_screen';
const page = () => (typeof document === 'undefined' ? null : document);

/** Whether this browser can give a page the whole screen. */
export const canFill = () => !!page()?.fullscreenEnabled && typeof document.documentElement.requestFullscreen === 'function';
export const isFull = () => !!page()?.fullscreenElement;
/** Opened from the home screen or the dock. Never read off `display-mode: fullscreen`: a browser window that fills a Mac's space says that too. */
export const fromIcon = () => typeof window !== 'undefined' && ((navigator as { standalone?: boolean }).standalone === true || !!window.matchMedia?.('(display-mode: standalone)').matches);
/** A phone or a tablet that shows its bars over the game and offers no way to put them away but the icon. */
export const needsIcon = () => isTouchDevice() && !canFill() && !fromIcon();

const said = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const remember = (on: boolean) => { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* storage blocked: it holds for this page */ } answer = on; };
let answer: boolean | null = null;
/** What the player last said of it; null when they never have. */
const choice = () => { if (answer !== null) return answer; const kept = said(); return kept === null ? null : kept === '1'; };

/** Whether play goes full screen: the player's word, else for a finger. A tablet has no mouse to lock, so one with a trackpad
 *  counts as a finger too, and a laptop with a touch screen counts by what pressed. */
const wanted = () => choice() ?? (isTouchDevice() && (byFinger() || typeof document.documentElement.requestPointerLock !== 'function'));

type Keys = { keyboard?: { lock?: (keys: string[]) => Promise<void>; unlock?: () => void } };
let asked = 0;
/** Ask for it, inside a press. Resolves to whether it came. */
async function enter() {
  if (!canFill() || isFull()) return isFull();
  asked++;
  try {
    // Esc is the game's own key. A browser that lends it (Chrome, Edge and Brave by the call, others by the option) still
    // leaves full screen when it is held; one that does not leaves at once, and that counts as leaving.
    await document.documentElement.requestFullscreen({ navigationUI: 'hide', keyboardLock: 'browser' } as FullscreenOptions);
    asked = 0;
    await (navigator as Keys).keyboard?.lock?.(['Escape']).catch(() => {});
    return true;
  } catch { return false; }
}

let leaving = false;
/** The player's own switch, from its button. */
export function setFull(on: boolean) {
  remember(on);
  if (on) { asked = 0; void enter(); return; }
  if (!isFull()) return;
  leaving = true;
  document.exitFullscreen().catch(() => { leaving = false; });
}

/** Play is being entered, inside the press: call it after the mouse is asked for, which the same press must still allow. */
export function fillForPlay() { asked = 0; if (wanted()) void enter(); }

/** How long after it ends the page is asked whether the player is still looking at it. */
const LOOK_MS = 500;

/**
 * Follow it. What ended it decides what is remembered: the player, still here and looking at the game, has left it for good;
 * a file picker, another app or a keyboard only interrupted, and the next touch in play takes it back. `left` is told
 * once a leaving is remembered, `playing` says whether a touch now is play.
 */
export function watchFullScreen({ playing, left }: { playing: () => boolean; left: () => void }) {
  let ending = false;
  const onChange = () => {
    if (isFull() || leaving) { leaving = false; return; }
    (navigator as Keys).keyboard?.unlock?.();
    if (isTextEntry(document.activeElement)) return;
    ending = true; // a finger lifted meanwhile takes nothing back
    setTimeout(() => {
      ending = false;
      if (isFull() || document.visibilityState !== 'visible' || !document.hasFocus()) return;
      remember(false);
      left();
    }, LOOK_MS);
  };
  // Refused twice, it waits for the next press on play.
  const onUp = (e: PointerEvent) => { if (e.pointerType === 'touch' && asked < 2 && !ending && !isFull() && canFill() && playing() && wanted()) void enter(); };
  document.addEventListener('fullscreenchange', onChange);
  window.addEventListener('pointerup', onUp, { capture: true, passive: true });
  return () => { document.removeEventListener('fullscreenchange', onChange); window.removeEventListener('pointerup', onUp, { capture: true }); };
}

const follow = (told: () => void) => { document.addEventListener('fullscreenchange', told); return () => document.removeEventListener('fullscreenchange', told); };
export const useIsFull = () => useSyncExternalStore(follow, isFull, () => false);
