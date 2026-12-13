// thumbCluster.js — where the right thumb's four buttons sit: the primary, cast, jump and dodge. One rectangle each,
// read by the glyph a player sees (ui/TouchControlsSurface.jsx) and by the hit-target a finger lands on
// (ui/TouchControls.jsx), so the two layers cannot drift apart: they did, and 11 to 40% of each drawn button took no tap
// (AUDIT:ultra-1101:4-ui-3). The glyphs took the hit-targets' rectangles, not the other way: the hit-targets' are the
// ones tests/gates/touch-layout-gates.test.jsx proves clear of every other control in every viewport, and the larger
// glyph rectangles overlapped the Aspect ring and the spell opener. That gate holds the two layers to one rectangle.

const fromRight = (px) => `calc(env(safe-area-inset-right,0px) + ${px}px)`;

/** Each button's rectangle as inline style: its right offset (inside the safe area), bottom and size. */
export const THUMB_CLUSTER = Object.freeze({
  action: Object.freeze({ right: fromRight(26), bottom: '11%', width: 84, height: 84 }),
  cast: Object.freeze({ right: fromRight(124), bottom: '9%', width: 64, height: 64 }),
  dodge: Object.freeze({ right: fromRight(124), bottom: 'calc(9% + 86px)', width: 60, height: 60 }),
  jump: Object.freeze({ right: fromRight(40), bottom: 'calc(11% + 96px)', width: 60, height: 60 }),
});
