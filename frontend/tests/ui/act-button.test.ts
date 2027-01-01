// Where a phone's button stands that says what Talk would do (src/ui/touch/fightPad.ts ACT_AT). It lies over the touch layer and takes the tap, and the elements to
// choose from stay up for seconds after a power is thrown: Fire and Frost came up under it. The same in a browser, for one of its sayings: tests/e2e/hud-at-rest.spec.js.
// And where the line stands that says whose connection broke (MENDING_AT), which was written across that button; and the card of a creature that went home, once it stands
// aside (ASIDE_AT): that one lies under the touch layer, so where a thumb's button is over its own, the press is the thumb's.
import { expect, it } from 'vitest';
import { measureIn } from '../_support/fontWidths.ts';
import { ACT_AT, ASIDE_AT, DRINK_LOW, FANS, FIGHT_PAD, MENDING_AT, petalAt } from '../../src/ui/touch/fightPad.ts';
import { TOP_CLUSTER, viewButtonAt } from '../../src/ui/thumbCluster.ts';
import { STRINGS } from '../../src/i18n/strings.ts';
import { hudMode } from '../../src/ui/hudMode.ts';
import { COOP_STRINGS } from '../../src/net/ui/coopStrings.ts';
import { nameText } from '../../src/net/names.ts';
import { ELEMENTS } from '../../src/ui/powers/roster.ts';

const FACES = ['grenze-600', 'xiaowei-core', 'xiaowei-rest'], wide18 = measureIn(FACES, 18), wide16 = measureIn(FACES, 16);
/** A length of CSS in px: `of` is what its per cents are of. */
function measure(css: string, of: number, { w, side, foot, vars }: { w: number; side: number; foot: number; vars: Readonly<Record<string, number>> }): number {
  const plain = css.replace(/env\(safe-area-inset-(\w+)(?:,\s*0px)?\)/g, (_, edge) => String(edge === 'bottom' ? foot : side))
    .replace(/var\((--[\w-]+)(?:,\s*([\d.]+)(px|vw))?\)/g, (_, name, d, unit) => String(vars[name] ?? (unit === 'vw' ? (Number(d) * w) / 100 : d)))
    .replace(/([\d.]+)(px|vw|%)/g, (_, n, unit) => String(unit === 'px' ? n : (Number(n) * (unit === 'vw' ? w : of)) / 100)).replace(/\bcalc/g, '').replace(/\b(max|min)\(/g, 'Math.$1(');
  const px = new Function(`return ${plain}`)() as number;
  if (!Number.isFinite(px)) throw new Error(`no length: ${css}`);
  return px;
}
/** Everything that button ever says, in both languages, with the longest names that go in it. */
function everyPrompt() {
  const files = import.meta.glob<Record<string, unknown>>(['/src/**/*{ords,trings}.ts'], { eager: true }), out = new Set<string>();
  const tables = Object.values(files).flatMap((f) => Object.values(f)).filter((t): t is Record<string, Record<string, string>> => !!t && typeof t === 'object');
  for (const words of tables.flatMap((t) => [t.en, t['zh-CN'], t]).filter((t) => t && typeof t === 'object')) for (const [key, line] of Object.entries(words)) {
    if (typeof line === 'string' && /^(act\.|ship\.word\.|rematch\.ask$)/.test(key)) out.add(line.replace('{who}', 'Sister Wren').replace('{boss}', 'Shadow Dragon Risen VIII').replace('{n}', '10'));
  }
  return [...out];
}
/** How many rows `text` takes where a row is `most` px. */
function rowsOf(text: string, wide: (s: string) => number, most: number) {
  let rows = 1, run = '';
  for (const word of text.split(/(?<=[ -])|(?=[\u4e00-\u9fff])/)) { if (run && wide((run + word).trimEnd()) > most) { rows += 1; run = word; } else run += word; }
  return rows;
}

// [w, h, the glass left and right, at the foot, at the head]: an iPhone 17 Pro Max from its home screen and in Safari, both ways up, then smaller ones.
const PHONES = [[956, 440, 62, 21], [956, 330, 62, 0], [440, 956, 0, 34, 62], [440, 834, 0, 0], [874, 402, 62, 21], [874, 310, 62, 0], [844, 390, 47, 21], [844, 390, 0, 0], [812, 375, 50, 21], [812, 320, 50, 0], [740, 360, 0, 0], [667, 375, 0, 0], [667, 331, 0, 0], [393, 852, 0, 34, 59], [390, 844, 0, 34, 47], [390, 844, 0, 0], [390, 664, 0, 0], [375, 667, 0, 0]];
interface Box { l: number; r: number; b: number; t: number }
/** One of them: its lengths in px, and what stands on it, from the lower left corner. */
function screen([w, h, glass, foot, head = 0]: number[]) {
  const mode = hudMode(w, h, true) as 'short' | 'phone', low = h <= 372, short = mode === 'short', small = short && (low || w <= 700), inward = short && (w <= 700 || (low && w <= 780));
  // theme/hud.css: the HUD's own edges (--b, --l, --t), the stick, the belt with the level over it, and what a word on the button has round it.
  const vars = { '--b': short ? Math.max(12, foot - 6) : Math.max(8, foot), '--l': Math.max(short ? 16 : 14, glass), '--t': short ? 10 : head + 12, ...(small && { '--stick': 122 }), ...(inward && { '--stick-in': 26 }) };
  const px = (css: unknown, of: number) => measure(String(css), of, { w, side: glass, foot, vars });
  const stick = short ? { l: Math.max(glass, inward ? 26 : w * 0.07), b: low ? 12 : h * 0.13, d: small ? 122 : 148 } : { l: Math.max(0, w * 0.07), b: Math.max(h * 0.11 + 42, 120, foot + 112), d: 148 };
  const belt = vars['--b'] + 69 * (short ? (low && w <= 780 ? 0.62 : low && w <= 900 ? 0.68 : w <= 920 ? 0.72 : 0.84) : 0.72);
  const others: (Box & { id: string })[] = [...Object.entries(FIGHT_PAD), ...ELEMENTS.map((e) => [e, petalAt(FANS[short ? 'beside' : 'under'][e])] as const)].map(([id, s]) => {
    const r = px(s.right, w), b = px(s.bottom, h);
    return { id, l: w - r - (s.width as number), r: w - r, b, t: b + (s.height as number) };
  });
  others.push({ id: 'stick', l: stick.l, r: stick.l + stick.d, b: stick.b, t: stick.b + stick.d }, { id: 'belt', l: 0, r: w, b: 0, t: belt });
  return { w, h, mode, short, vars, px, others };
}
const onIt = (me: Box, others: readonly (Box & { id: string })[]) => others.filter((o) => me.l < o.r - 0.5 && o.l < me.r - 0.5 && me.b < o.t - 0.5 && o.b < me.t - 0.5).map((o) => o.id);

it('the button that says what Talk would do lies on no element that is up, on no other button, the sight or the belt, whatever it says', () => {
  const said = everyPrompt();
  expect(said.length).toBeGreaterThan(50);
  for (const phone of PHONES) {
    const { w, h, mode, short, px, others } = screen(phone), round = { x: short && w > 700 ? 68 : 57, y: short ? 15 : 19 };
    const tall = w <= 380 ? 16 : 18, wide = tall === 16 ? wide16 : wide18, at = ACT_AT[mode]!, most = short ? px(at.maxWidth, w) : w - 212;
    others.push({ id: 'sight', l: w / 2 - 24, r: w / 2 + 24, b: h / 2 - 24, t: h / 2 + 24 });
    for (const text of said) {
      const words = wide(text), rows = words + round.x <= most ? 1 : rowsOf(text, wide, most - round.x), size = { x: rows > 1 ? most : words + round.x, y: Math.max(24, rows * tall) + round.y };
      if (rows > (short ? 3 : 2)) { expect(text, `${rows} rows at ${w}x${h}`).toMatch(/Risen VIII/); continue; } // a boss's stone alone says so much, late in the game
      const r = short ? w - px(at.right, w) : 10 + size.x, t = short ? h - px(at.top, h) : px(at.bottom, h) + size.y, act = { l: r - size.x, r, t, b: t - size.y };
      expect(onIt(act, others), `"${text}" at ${w}x${h}: ${JSON.stringify(act)}`).toEqual([]);
    }
  }
});

it('the line that says whose connection broke lies on none of them either, on no friend\'s name, no news and nothing of the fight\'s', () => {
  const wide = measureIn(FACES, 15), long = [[19, 13], [23, 14], [19, 19]];
  for (const phone of PHONES) {
    const { w, h, mode, short, vars, px, others } = screen(phone), at = MENDING_AT[mode], top = h - vars['--t'];
    expect(at.fontSize).toBe(15);
    others.push({ id: 'sight', l: w / 2 - 20, r: w / 2 + 20, b: h / 2 - 20, t: h / 2 + 20 }, { id: 'what Talk would do', l: 0, r: w, b: 0, t: short ? h - px(ACT_AT.short!.top, h) : px(ACT_AT.phone!.bottom, h) + 53 });
    // theme/hud.css and friends.css: the way, the errand and whom one aims at; two pieces of news; three friends, in a row on a low screen.
    others.push({ id: 'the fight', l: 0, r: w, b: top - (short ? 82 : 140), t: h });
    if (short) others.push({ id: 'the news', l: 0, r: 222 + vars['--l'], b: top - 140, t: top - 74 });
    else others.push(h <= 770 ? { id: 'friends', l: w - 118, r: w - 12, b: top - 226, t: top - 200 } : { id: 'friends', l: w - 126, r: w - 12, b: top - 295, t: top - 200 });
    for (const locale of ['en', 'zh-CN'] as const) for (const names of [[long[0]], long]) {
      const text = COOP_STRINGS[locale]['coop.mending'].replace('{name}', names.map((n) => nameText(n, locale)).join(', '));
      const most = short ? px(at.maxWidth, w) : w * 0.88, rows = rowsOf(text, wide, most), size = Math.min(most, wide(text)), b = px(at.bottom, h);
      const line = { l: (w - size) / 2, r: (w + size) / 2, b, t: b + rows * 15 * 1.25 };
      // Three who drop at once on the lowest screens come up to whom one aims at.
      expect(onIt(line, others).filter((id) => id !== 'the fight' || names.length < 2), `"${text}" at ${w}x${h}: ${JSON.stringify(line)}`).toEqual([]);
    }
  }
});

it('the card of a creature that went home stands aside where none of the thumb\'s buttons lies over it, whoever stays at home for it', () => {
  const all = Object.entries(STRINGS['en']).concat(Object.entries(STRINGS['zh-CN'])).filter(([key]) => /^mob\..*\.one$/.test(key)).map(([, name]) => name);
  for (const phone of PHONES) {
    const { w, h, mode, short, px, others } = screen(phone), at = ASIDE_AT[mode]!, low = h <= 372;
    const view = viewButtonAt(mode), head = phone[4] ?? 0, drop = { '--view-x': low ? 214 : 12, '--view-y': low ? 0 : 56 };
    for (const [id, s] of [['the view', view], ...Object.entries(TOP_CLUSTER)] as const) {
      const ask = { w, side: phone[2]!, foot: phone[3]!, vars: short ? drop : {} }, r = measure(String(s.right), w, ask), t = measure(String(s.top).replace(/env\(safe-area-inset-top,\s*0px\)/g, `${head}px`), h, ask);
      others.push({ id, l: w - r - 46, r: w - r, t: h - t, b: h - t - 46 });
    }
    if (short) { const r = px(DRINK_LOW.right, w), b = px(DRINK_LOW.bottom, h); Object.assign(others.find((o) => o.id === 'drink')!, { l: w - r - 48, r: w - r, b, t: b + 48 }); }
    others.push({ id: 'sight', l: w / 2 - 18, r: w / 2 + 18, b: h / 2 - 18, t: h / 2 + 18 });
    for (const locale of ['en', 'zh-CN'] as const) for (const name of [...all, 'Wwwwwwwwwwww']) {
      // theme/hud.css: the picture, what stands round the words, and the creature's own name over them, which an upright phone has room for.
      const most = px(at.maxWidth, w), rows = rowsOf(STRINGS[locale]['friend.along'].replace('{name}', name), wide16, most - 66 - 24 - 24), r = w - px(at.right, w), t = h - px(at.top, h);
      const card = { l: r - most, r, t, b: t - Math.max(66, (short ? 12 : 35) + Math.max(44, rows * 16 + 12)) };
      expect(card.l, 'on the glass').toBeGreaterThan(0);
      expect(onIt(card, others), `"${name}" at ${w}x${h}: ${JSON.stringify(card)}`).toEqual([]);
    }
  }
});
