// touchOwnership.ts: whether a touch is a control's or the game's. The game hears every touch on the page (ui/TouchControls.tsx); one that begins on a
// button, on a page over the world, or on a part of the HUD that says it is pressed (`data-hud-interactive`) is theirs, and the rest walk and look.
const OWN_THEIR_TOUCHES = 'button, [role="button"], [aria-modal="true"], [data-hud-interactive]';

/** Whether `target` is, or lies in, something that takes its own touches. A text node has no `closest`. */
export const ownsTouch = (target: EventTarget | null | undefined): boolean => !!(target as Element | null | undefined)?.closest?.(OWN_THEIR_TOUCHES);
