// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeAll, afterAll, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { useGameStore } from '../../src/store/useGameStore.jsx';
import { setActive } from '../../src/input/inputState.ts';
import { ASPECT_VERBS } from '../../src/input/aspectWheel.js';
import { SPELL_ORDER } from '../../src/input/spellPicker.js';
import TouchControls from '../../src/ui/TouchControls.jsx';
import { GameMethods } from '../../src/GameMethods.ts';
import { vp, VIEWPORTS } from './_touchViewports.js';

GameMethods.hasPower = () => true; // the hook's button too

// NO TWO TOUCH CONTROLS OVERLAP — a PROPERTY over every control the overlay renders, in every viewport below.
//
// WHY (review F1, 2026-10-27). Phase 0c showed the Aspect-ring opener to every touch player, and it sat on the centre
// of the jump button: a fresh player's jump tap opened the ring, and the next tap opened Talents with input off. No
// check could see it — jsdom has no layout, and every gate here asserted that a control EXISTS, never WHERE. The opener
// had overlapped the jump for every player with an Aspect unlocked since X1; 0c only widened who was hit.
//
// WHAT IS MEASURED. The overlay is rendered for real, with EVERYTHING open at once (the Aspect ring and the spell ring are
// independent states, so a player can have both open), ONCE PER VIEWPORT: the spell row's anchor
// depends on the viewport's height (input/useSpellAnchor.js reads window.innerHeight), so each viewport gets its own
// render. Every `[data-touch-btn]` it renders, plus the joystick base (the zone the drawn stick sends the thumb to), is a
// control. Each overlay control's rectangle is computed from the EXACT style
// object React was handed — the CSS strings the browser will evaluate — by a small evaluator below that resolves calc() /
// env(safe-area-inset-*) / max() / min() / % against each viewport. jsdom cannot be used for that: its CSS parser
// rewrites `calc(env(...) + 26px)` into garbage and drops `max(env(...), 7%)` (measured), so the gate reads React's own
// props for each element (`__reactProps$…`) and fails SETUP, loudly, if React stops exposing them.
//
// ONLY WHAT THE EVALUATOR READS MAY POSITION A BOX (round 2, item 5). It reads width / height / left / right / top /
// bottom and nothing else, so a `transform`, `translate`, `margin*`, `inset` or `minWidth` on a control (or a stray key on
// its layer) would move or size a box this gate cannot see. Every style key on a control and on its layer must be in
// CONTROL_KEYS / LAYER_KEYS below, or the gate fails SETUP naming it. The inert keys are inert because box-sizing is
// border-box everywhere (Tailwind's preflight), so border and padding cannot change a box whose width and height are set.
//
// THE PROPERTY, per viewport: no two control rectangles intersect (touching edges is allowed), and every control lies
// inside the safe area. A NEW control joins the property automatically — the universe is whatever the overlay renders,
// and its size is asserted against the registries (so a control the gate cannot place is a red, not a skip).
//
// THE VIEWPORTS. Playwright's own device descriptors (Safari's measured visible viewport, browser chrome included) for
// every iPad and the iPhone classes, both orientations — a source this repo did not author — plus the full-screen
// `viewport-fit=cover` layout (index.html sets it) of a notched iPhone, where env() carries the real insets.
//
// KNOWN_OVERLAPS is the debt this gate inherited, NOT an exemption list: the measured set must EQUAL it, so a new
// overlap is red and a fixed one is red until its row is deleted (it may fall, never rise). Every row predates F1 or is
// arithmetic the layout cannot beat (each is explained where it is declared). F1's pair is not in it.
//
// BLIND SPOTS: this is geometry, not hit-testing (tests/e2e/touch-hold.spec.js's "every control owns its own centre"), and it
// models the overlay alone: the HUD's own pieces, the belt and the Talk prompt among them, are tests/e2e/hud-at-rest.spec.js's.

vi.mock('../../src/input/touchDevice.ts', async (orig) => ({
  ...(await orig()),
  isTouchDevice: () => true,
  isTouchUIMode: () => true,
}));

// ---------------------------------------------------------------------------------------------------------------------
// The CSS length evaluator: exactly the grammar the overlay's inline styles use, and nothing it does not (an unknown
// token throws, so a style the gate cannot read is a failure, never a 0).
// ---------------------------------------------------------------------------------------------------------------------
function tokenize(src) {
  const out = [];
  const re = /\s*(?:(-?\d*\.?\d+)(px|%)?|([a-z-]+)|([()+\-*/,]))/gy;
  let m;
  let at = 0;
  while (at < src.length) {
    re.lastIndex = at;
    m = re.exec(src);
    if (!m || m[0].length === 0) {
      if (/^\s*$/.test(src.slice(at))) break;
      throw new Error(`unreadable CSS at "${src.slice(at)}" in "${src}"`);
    }
    at = re.lastIndex;
    if (m[1] !== undefined) out.push({ k: 'num', v: Number(m[1]), unit: m[2] || '' });
    else if (m[3] !== undefined) out.push({ k: 'id', v: m[3] });
    else out.push({ k: 'op', v: m[4] });
  }
  return out;
}

/** Resolve a CSS length to px. `axis` is the containing block's size along the property (width for left/right/width). */
export function cssPx(value, axis, insets) {
  if (typeof value === 'number') return value; // React appends px to a bare number on these properties
  const toks = tokenize(String(value));
  let i = 0;
  const peek = () => toks[i];
  const take = (v) => {
    const t = toks[i];
    if (!t || (v !== undefined && t.v !== v)) throw new Error(`expected "${v}" at token ${i} in "${value}"`);
    i += 1;
    return t;
  };
  const expr = () => {
    let a = term();
    while (peek() && (peek().v === '+' || peek().v === '-')) {
      const op = take().v;
      const b = term();
      a = op === '+' ? a + b : a - b;
    }
    return a;
  };
  const term = () => {
    let a = factor();
    while (peek() && (peek().v === '*' || peek().v === '/')) {
      const op = take().v;
      const b = factor();
      a = op === '*' ? a * b : a / b;
    }
    return a;
  };
  const args = () => {
    take('(');
    const list = [expr()];
    while (peek() && peek().v === ',') { take(','); list.push(expr()); }
    take(')');
    return list;
  };
  const factor = () => {
    const t = take();
    if (t.k === 'num') return t.unit === '%' ? (t.v / 100) * axis : t.v;
    if (t.v === '(') { const v = expr(); take(')'); return v; }
    if (t.v === 'calc') return args()[0];
    if (t.v === 'max') return Math.max(...args());
    if (t.v === 'min') return Math.min(...args());
    if (t.v === 'env') {
      take('(');
      const name = take();
      const side = /^safe-area-inset-(top|right|bottom|left)$/.exec(name.v);
      if (!side) throw new Error(`unknown env() "${name.v}" in "${value}"`);
      if (peek() && peek().v === ',') { take(','); expr(); } // the fallback: the viewport below always supplies a value
      take(')');
      return insets[side[1]];
    }
    throw new Error(`unknown CSS token "${t.v}" in "${value}"`);
  };
  const v = expr();
  if (i !== toks.length) throw new Error(`trailing CSS in "${value}"`);
  if (!Number.isFinite(v)) throw new Error(`non-finite length from "${value}"`);
  return v;
}

/** The viewport rectangle of an absolutely positioned box in a fixed, inset:0 layer: {x0,y0,x1,y1} in px. */
export function rectOf(style, vp) {
  const { w: W, h: H, insets } = vp;
  if (style.width === undefined || style.height === undefined) throw new Error(`no width/height in ${JSON.stringify(style)}`);
  const w = cssPx(style.width, W, insets);
  const h = cssPx(style.height, H, insets);
  let x0;
  if (style.left !== undefined) x0 = cssPx(style.left, W, insets);
  else if (style.right !== undefined) x0 = W - cssPx(style.right, W, insets) - w;
  else throw new Error(`no left/right in ${JSON.stringify(style)}`);
  let y0;
  if (style.top !== undefined) y0 = cssPx(style.top, H, insets);
  else if (style.bottom !== undefined) y0 = H - cssPx(style.bottom, H, insets) - h;
  else throw new Error(`no top/bottom in ${JSON.stringify(style)}`);
  return { x0, y0, x1: x0 + w, y1: y0 + h };
}

const intersects = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

// ---------------------------------------------------------------------------------------------------------------------
// The viewports
// ---------------------------------------------------------------------------------------------------------------------
// The matrix itself lives in ./_touchViewports.js, shared with chevron-placement-gates (the windup chevrons' frame).

// The debt, measured 2026-10-27 on the F1 layout. Each row is `viewport :: control x control` with its cause; the
// measured set must EQUAL the rows, so a new overlap is red and a fixed one is red until its row is deleted.
//   SE    pre-existing: on a 320px-wide phone the cast and dodge columns reach the joystick base.
const KNOWN_OVERLAPS = [
  ['iPhone SE :: joystick x touch-cast', 'SE'],
  ['iPhone SE :: joystick x touch-dodge', 'SE'],
];

// ---------------------------------------------------------------------------------------------------------------------
// The universe: render the overlay with everything open and read each control's own style object
// ---------------------------------------------------------------------------------------------------------------------
const reactProps = (el) => {
  const key = Object.keys(el).find((k) => k.startsWith('__reactProps$'));
  if (!key) throw new Error('SETUP: React no longer exposes __reactProps$ on DOM nodes — the gate cannot read the style it measures');
  return el[key];
};
const nameOf = (el) => el.getAttribute('data-testid') || el.getAttribute('data-touch-zone') || `aria:${el.getAttribute('aria-label')}`;

// The style keys a control and its layer may carry (round 2, item 5): what the evaluator reads, plus keys that cannot move
// or size a box. Anything else is a SETUP failure naming the key.
const GEOMETRY_KEYS = ['width', 'height', 'left', 'right', 'top', 'bottom'];
const CONTROL_KEYS = new Set([...GEOMETRY_KEYS, 'position', 'background', 'border', 'borderRadius', 'boxShadow', 'opacity',
  'pointerEvents', 'padding']);
const LAYER_KEYS = new Set(['position', 'inset', 'zIndex', 'pointerEvents', 'touchAction', 'WebkitUserSelect', 'userSelect',
  'WebkitTouchCallout']);
function assertReadable(who, style, allowed) {
  for (const k of Object.keys(style)) {
    if (!allowed.has(k)) {
      throw new Error(`SETUP: ${who} carries style "${k}", which the evaluator does not model — it could move or size the box `
        + 'this gate measures. Model it in rectOf, or list it as inert if it cannot.');
    }
  }
}

// The viewport the overlay renders into: input/useSpellAnchor.js reads window.innerHeight.
function setViewport(v) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: v.w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, writable: true, value: v.h });
}

// The spell row's glyphs and their hit-targets: both read one viewport-dependent anchor, so the two layers must agree.
const SPELL_GLYPH_PAIRS = [['touch-spells', 'touch-spells-glyph'], ...SPELL_ORDER.map((id) => [`touch-spell-${id}`, `spell-glyph-${id}`])];
// The right thumb's five buttons and the corner's two: the glyph and the hit-target read one rectangle (ui/thumbCluster.js; AUDIT:ultra-1101:4-ui-3).
const THUMB_GLYPH_PAIRS = ['action', 'cast', 'jump', 'dodge', 'hook', 'bag', 'pause'].map((id) => [`touch-${id}`, `touch-${id}-glyph`]);

/** Every control of the live overlay rendered into `v`, everything open: { controls: [{ name, style }], glyphDrift }. */
function renderUniverse(v) {
  setViewport(v);
  useGameStore.setState({ unlockedTalents: {} });
  setActive(true);
  render(<TouchControls isWorldBuilt />);
  fireEvent.pointerUp(screen.getByTestId('touch-aspects'));
  fireEvent.pointerUp(screen.getByTestId('touch-spells'));
  const controls = [];
  for (const el of document.querySelectorAll('[data-touch-btn], [data-touch-zone]')) {
    const style = reactProps(el).style || {};
    // THE COORDINATE FRAME: each control must be positioned by a fixed, inset:0 layer, or its numbers mean something
    // else. (The hit-targets are children of the overlay root; the joystick base of the glyph surface's root.)
    const parentStyle = reactProps(el.parentElement).style || {};
    if (parentStyle.position !== 'fixed' || !(parentStyle.inset === 0 || parentStyle.inset === '0')) {
      throw new Error(`SETUP: ${nameOf(el)} is not positioned by a fixed inset:0 layer (${JSON.stringify(parentStyle)})`);
    }
    if (style.position !== 'absolute') throw new Error(`SETUP: ${nameOf(el)} is not position:absolute (${style.position})`);
    assertReadable(nameOf(el), style, CONTROL_KEYS);
    assertReadable(`the layer of ${nameOf(el)}`, parentStyle, LAYER_KEYS);
    controls.push({ name: nameOf(el), style });
  }
  const glyphDrift = [];
  for (const [hitId, glyphId] of [...SPELL_GLYPH_PAIRS, ...THUMB_GLYPH_PAIRS]) {
    const hitStyle = reactProps(screen.getByTestId(hitId)).style;
    const glyphStyle = reactProps(screen.getByTestId(glyphId)).style;
    for (const k of GEOMETRY_KEYS) if (hitStyle[k] !== glyphStyle[k]) glyphDrift.push(`${v.name} :: ${glyphId}.${k} ${glyphStyle[k]} vs ${hitStyle[k]}`);
  }
  cleanup();
  setActive(false);
  return { controls, glyphDrift };
}

/** Every viewport's universe: the overlay rendered into it. */
const renderAll = (viewports) => viewports.map((v) => ({ v, ...renderUniverse(v) }));

/** The overlaps (`viewport :: a x b`, names sorted) and the out-of-safe-area controls, over every viewport's universe. */
function measure(universes) {
  const overlaps = [];
  const outside = [];
  let pairs = 0;
  for (const { v, controls } of universes) {
    const rects = controls.map((c) => ({ name: c.name, r: rectOf(c.style, v) }));
    for (const { name, r } of rects) {
      const safe = { x0: v.insets.left, y0: v.insets.top, x1: v.w - v.insets.right, y1: v.h - v.insets.bottom };
      if (r.x0 < safe.x0 || r.y0 < safe.y0 || r.x1 > safe.x1 || r.y1 > safe.y1) outside.push(`${v.name} :: ${name}`);
    }
    for (let a = 0; a < rects.length; a++) {
      for (let b = a + 1; b < rects.length; b++) {
        pairs += 1;
        if (intersects(rects[a].r, rects[b].r)) {
          const [p, q] = [rects[a].name, rects[b].name].sort();
          overlaps.push(`${v.name} :: ${p} x ${q}`);
        }
      }
    }
  }
  return { overlaps: overlaps.sort(), outside: outside.sort(), pairs };
}

const ORIGINAL_VIEWPORT = { name: 'jsdom default', w: window.innerWidth, h: window.innerHeight };
afterEach(() => {
  cleanup();
  setActive(false);
});
afterAll(() => setViewport(ORIGINAL_VIEWPORT));

describe('the evaluator reads the overlay\'s CSS as a browser would', () => {
  const v = { w: 1000, h: 800, insets: { top: 7, right: 11, bottom: 13, left: 17 } };
  it('resolves every form the overlay uses — px, %, calc, env(), max(), a bare number', () => {
    expect(cssPx(52, 1000, v.insets)).toBe(52);
    expect(cssPx('11%', 800, v.insets)).toBeCloseTo(88, 9);
    expect(cssPx('calc(11% + 96px)', 800, v.insets)).toBeCloseTo(184, 9);
    expect(cssPx('calc(50% - 84px + 112px)', 800, v.insets)).toBeCloseTo(428, 9);
    expect(cssPx('calc(env(safe-area-inset-right,0px) + 26px)', 1000, v.insets)).toBe(37);
    expect(cssPx('calc(env(safe-area-inset-top,0px) + 10px)', 800, v.insets)).toBe(17);
    expect(cssPx('max(env(safe-area-inset-left,0px), 7%)', 1000, v.insets)).toBeCloseTo(70, 9); // 7% beats 17 px
    expect(cssPx('max(env(safe-area-inset-left,0px), 7%)', 200, v.insets)).toBe(17); // the inset beats 14 px
  });
  it('places a right/bottom box and a left/top box in viewport coordinates', () => {
    expect(rectOf({ right: 'calc(env(safe-area-inset-right,0px) + 26px)', bottom: '11%', width: 84, height: 84 }, v))
      .toEqual({ x0: 1000 - 37 - 84, y0: 800 - 88 - 84, x1: 1000 - 37, y1: 800 - 88 });
    expect(rectOf({ top: 'calc(50% - 140px)', left: 'calc(env(safe-area-inset-left,0px) + 10px)', width: 46, height: 46 }, v))
      .toEqual({ x0: 27, y0: 260, x1: 73, y1: 306 });
  });
  it('refuses what it cannot read rather than calling it 0', () => {
    expect(() => cssPx('calc(1vh + 2px)', 800, v.insets)).toThrow();
    expect(() => cssPx('env(keyboard-inset-height)', 800, v.insets)).toThrow();
    expect(() => rectOf({ right: 0, bottom: 0, width: 10 }, v)).toThrow();
  });
  it('touching edges is not an overlap; one shared pixel is', () => {
    expect(intersects({ x0: 0, y0: 0, x1: 10, y1: 10 }, { x0: 10, y0: 0, x1: 20, y1: 10 })).toBe(false);
    expect(intersects({ x0: 0, y0: 0, x1: 10, y1: 10 }, { x0: 9, y0: 9, x1: 20, y1: 20 })).toBe(true);
  });
});

describe('F1 — no two touch controls overlap, in any viewport', () => {
  let universes;
  beforeAll(() => {
    universes = renderAll(VIEWPORTS);
  });

  it('the universe is every control the overlay renders with everything open, in every viewport', () => {
    // bag, pause, action, cast, jump, dodge, hook, the Aspect opener, the spell opener; each Aspect sector; each spell sector; and
    // the joystick base.
    const expected = 9 + ASPECT_VERBS.length + SPELL_ORDER.length + 1;
    expect(universes, 'not every viewport was rendered').toHaveLength(VIEWPORTS.length);
    for (const { v, controls } of universes) {
      const names = controls.map((c) => c.name);
      for (const must of ['touch-jump', 'touch-hook', 'touch-aspects', 'touch-spells', 'touch-pause', 'touch-bag', 'joystick']) {
        expect(names, `${v.name}: ${must} is missing from the universe`).toContain(must);
      }
      expect(names).not.toContain('touch-tap-to-play'); // input is live: it is not a control here
      expect(controls, `${v.name}: the universe holds ${controls.length} controls: ${names.join(', ')}`).toHaveLength(expected);
      expect(new Set(names).size, `${v.name}: two controls share a name — the overlap report would be ambiguous`).toBe(expected);
    }
  });

  it('PRESENCE: the instrument sees an overlap when there is one (two copies of the jump)', () => {
    const jump = universes[0].controls.find((c) => c.name === 'touch-jump');
    const { overlaps, pairs } = measure(VIEWPORTS.map((v) => ({ v, controls: [jump, { ...jump, name: 'jump-copy' }] })));
    expect(pairs).toBe(VIEWPORTS.length);
    expect(overlaps).toHaveLength(VIEWPORTS.length);
  });

  it('no two controls intersect in any viewport, beyond the declared debt (which may fall, never rise)', () => {
    const { overlaps, pairs } = measure(universes);
    const n = universes[0].controls.length;
    // THE DENOMINATOR, printed and asserted: a loop that enumerated nothing would report a clean pass.
    console.info(`[touch-layout] ${pairs} control pairs checked (${n} controls x ${VIEWPORTS.length} viewports, one render each); ${overlaps.length} overlap, ${KNOWN_OVERLAPS.length} declared`);
    expect(VIEWPORTS, 'the viewport matrix shrank').toHaveLength(24);
    expect(pairs, 'the gate checked no pair at all').toBeGreaterThan(0);
    expect(pairs, 'not every pair was measured in every viewport').toBe(VIEWPORTS.length * (n * (n - 1)) / 2);
    expect(overlaps, `${overlaps.length} overlapping pairs over ${pairs} checked (${n} controls x ${VIEWPORTS.length} viewports)`)
      .toEqual(KNOWN_OVERLAPS.map(([row]) => row).sort());
  });

  it('no control sits over the bag or the Pause, in any viewport', () => {
    const { overlaps } = measure(universes);
    expect(overlaps.filter((row) => /touch-bag|touch-pause/.test(row))).toEqual([]);
  });

  it('PRESENCE: the matrix places the spell row both ways — on the edge where the stack fits, inward of the bag where it does not', () => {
    const placed = { edge: [], inward: [] };
    for (const { v, controls } of universes) {
      const r = rectOf(controls.find((c) => c.name === 'touch-spells').style, v);
      const inner = v.w - 68 - 46; // the bag (ui/thumbCluster.js TOP_CLUSTER): right 68, 46 px wide
      if (r.x1 === v.w - v.insets.right - 26) placed.edge.push(v.name);
      else if (r.x1 <= inner) placed.inward.push(v.name);
      else throw new Error(`${v.name}: the spell opener is neither on the edge nor inward of the bag (x1 ${r.x1})`);
    }
    expect(placed.inward, 'no viewport exercised the short-landscape placement — the switch is untested here').not.toEqual([]);
    expect(placed.edge, 'no viewport exercised the stacked placement').not.toEqual([]);
    expect(placed.inward.every((name) => /landscape/.test(name)), `a portrait viewport moved the spell row: ${placed.inward}`).toBe(true);
  });

  it('the spell row\'s and the thumb cluster\'s glyphs sit exactly on their hit-targets, in every viewport', () => {
    const compared = universes.length * (SPELL_GLYPH_PAIRS.length + THUMB_GLYPH_PAIRS.length);
    expect(compared, 'no glyph was compared').toBe(VIEWPORTS.length * (1 + SPELL_ORDER.length + 7));
    expect(universes.flatMap((u) => u.glyphDrift)).toEqual([]);
  });

  it('F1 itself is in no viewport, and the debt touches no iPad — the device this game is built for', () => {
    const { overlaps } = measure(universes);
    // Every pair the review named: the opener and the jump, and any ring sector on the jump or the dodge.
    const f1 = overlaps.filter((row) => /touch-aspect/.test(row) && /touch-(jump|dodge)\b/.test(row));
    expect(f1).toEqual([]);
    expect(overlaps.filter((row) => row.startsWith('iPad'))).toEqual([]);
    expect(VIEWPORTS.filter((v) => v.name.startsWith('iPad')), 'the iPad half of the matrix shrank').toHaveLength(10);
  });

  it('no opener is covered by a sector of its own ring (F4: the opener must stay a toggle)', () => {
    const { overlaps } = measure(universes);
    expect(overlaps.filter((row) => /touch-aspect-\w+ x touch-aspects|touch-spell-\w+ x touch-spells/.test(row))).toEqual([]);
  });

  it('every control lies inside the safe area of every viewport', () => {
    const { outside } = measure(universes);
    expect(outside).toEqual([]);
  });
});

// The switch between the two placements is a threshold on the height, and the named viewports land either side of it
// without touching it. So every whole-pixel height from 300 to 480 is rendered at a landscape width: the spell row and
// the top band must never meet, and both must stay inside the viewport, on either side of the switch and at it.
describe('round 2 — the spell row and the top band, swept across every height from 300 to 480 px', () => {
  // DECLARED LIMIT, measured by this sweep: the column is 13% + 266 px tall, so below 306 px of height it does not fit at
  // all — the ASPECT row (its top 0.87H - 208 px) reaches the band, and the spell row (its top 0.87H - 266 px) leaves the
  // top of the screen. No viewport in the matrix is that short — the shortest, Safari on an iPhone SE in landscape, is
  // 320. It may fall, never rise: nothing at all at or above the floor, and below it only those two.
  const ASPECT_ROW_FLOOR_PX = 306;

  it('no height puts the spell row on the bag or the Pause, or off the screen (181 of 181)', () => {
    const sweep = [];
    for (let h = 300; h <= 480; h++) sweep.push(vp(`sweep 900x${h}`, 900, h));
    const universes = renderAll(sweep);
    const { overlaps, outside } = measure(universes);
    const band = /touch-bag|touch-pause/;
    const spellRow = /touch-spell/;
    const heightOf = (row) => Number(/^sweep 900x(\d+) ::/.exec(row)[1]);
    const touching = overlaps.filter((row) => band.test(row) || spellRow.test(row));
    console.info(`[touch-layout] sweep: ${universes.length} heights; ${touching.length} band / spell-row overlaps, all below ${ASPECT_ROW_FLOOR_PX} px`);
    expect(universes, 'the sweep rendered no viewport').toHaveLength(181);
    expect(touching.filter((row) => spellRow.test(row)), 'the spell row met something').toEqual([]);
    expect(touching.filter((row) => heightOf(row) >= ASPECT_ROW_FLOOR_PX), 'the top band met something at a supported height').toEqual([]);
    expect(touching.filter((row) => !/touch-aspect/.test(row)), 'below the floor, something other than the Aspect row met the band').toEqual([]);
    // PRESENCE: the same sweep sees the band being met (by the Aspect row, below its floor), so its zeros above are earned.
    expect(touching.length, 'the sweep saw no overlap with the band at any height — the instrument may be blind').toBeGreaterThan(0);
    const offScreen = outside.filter((row) => spellRow.test(row));
    expect(offScreen.filter((row) => heightOf(row) >= ASPECT_ROW_FLOOR_PX), 'the spell row left the screen at a supported height').toEqual([]);
    expect(outside.filter((row) => !spellRow.test(row)), 'something other than the spell row left the screen').toEqual([]);
    // Its own budget, not the suite's 20 s: 181 full renders took 5.9 s alone and 20.8-22.6 s in a pre-commit full suite
    // at load 100-165 (2026-10-28), which failed the commit with every assertion green. The sweep stays exhaustive.
  }, 90_000);
});
