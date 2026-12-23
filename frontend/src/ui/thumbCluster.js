// thumbCluster.js — where the right thumb's buttons sit: the primary, the power (`cast`), jump, dodge, the binding and the full fire (`awaken`). One rectangle each,
// read by the glyph a player sees (ui/TouchControlsSurface.jsx) and by the hit-target a finger lands on
// (ui/TouchControls.jsx), so the two layers cannot drift apart: they did, and 11 to 40% of each drawn button took no tap
// (AUDIT:ultra-1101:4-ui-3). The glyphs took the hit-targets' rectangles, not the other way: the hit-targets' are the
// ones tests/gates/touch-layout-gates.test.jsx proves clear of every other control in every viewport. That gate holds the two layers to one rectangle.

const fromRight = (px) => `calc(env(safe-area-inset-right,0px) + ${px}px)`;

/** Each button's rectangle as inline style: its right offset (inside the safe area), bottom and size. */
export const THUMB_CLUSTER = Object.freeze({
  action: Object.freeze({ right: fromRight(26), bottom: '11%', width: 84, height: 84 }),
  cast: Object.freeze({ right: fromRight(124), bottom: '9%', width: 64, height: 64 }),
  dodge: Object.freeze({ right: fromRight(124), bottom: 'calc(9% + 86px)', width: 60, height: 60 }),
  jump: Object.freeze({ right: fromRight(40), bottom: 'calc(11% + 96px)', width: 60, height: 60 }),
  bind: Object.freeze({ right: fromRight(26), bottom: 'calc(13% + 156px)', width: 52, height: 52 }),
  awaken: Object.freeze({ right: fromRight(104), bottom: 'calc(9% + 149px)', width: 72, height: 72 }),
});

const TOP = 'max(env(safe-area-inset-top,0px), 12px)';
/** The buttons of the top right corner, out of the thumbs' way: the bag, the pause and the fight's view. */
export const TOP_CLUSTER = Object.freeze({
  pause: Object.freeze({ right: fromRight(12), top: TOP, width: 46, height: 46 }),
  bag: Object.freeze({ right: fromRight(68), top: TOP, width: 46, height: 46 }),
  view: Object.freeze({ right: fromRight(12), top: `calc(${TOP} + 56px)`, width: 46, height: 46 }),
});
/** The hook's button, for a player who owns one: beside the cast where the screen is wide enough to leave the joystick
 *  clear, above the binding on a phone held upright. */
export const HOOK_BUTTON = Object.freeze({
  wide: Object.freeze({ right: fromRight(200), bottom: 'calc(9% + 34px)', width: 60, height: 60 }),
  tall: Object.freeze({ right: fromRight(26), bottom: 'calc(13% + 274px)', width: 56, height: 56 }),
});
const HOOK_WIDE_W = 500;
export const hookButtonAt = (viewportW) => (viewportW >= HOOK_WIDE_W ? HOOK_BUTTON.wide : HOOK_BUTTON.tall);
