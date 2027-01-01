import { describe, expect, test } from 'vitest';
import { small, worthKeeping } from './frame.ts';
import { painted } from './paint.ts';
import { pdf } from './pdf.ts';
import { tale, type Journey, type Moment } from './tale.ts';
import { BOOK_WORDS } from './words.ts';
import { isTheDawn, type Morning } from '../shop/offers.ts';

const t = ((key: string, v: Record<string, string | number> = {}) => ((BOOK_WORDS.en as Record<string, string>)[key] ?? key).replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? `{${k}}`))) as never;
const journey = (more: Partial<Journey> = {}): Journey => ({ hero: 'Brave Fox', world: 'Foxholm', nights: 3, felled: 12, kindled: true, won: false, missions: [], marks: [], company: [], ...more });
const moment = (key: string, night: number, more: Partial<Moment> = {}): Moment => ({ key, night, day: true, at: night, pic: true, ...more });

describe('the storybook', () => {
  test('tells what happened in its order, and says nothing of what did not', () => {
    const pages = tale(journey({ missions: ['mirror', 'bell'] }), [moment('kindle', 0, { day: false }), moment('dawn.1', 1), moment('mission.mirror', 2), moment('dawn.3', 3), moment('cat', 1)], t);
    const told = pages.filter((p) => p.kind === 'chapter').map((p) => p.pic ?? p.scene);
    expect(told).toEqual(['kindle', 'dawn.1', 'cat', 'mission.bell', 'mission.mirror', 'dawn.3']);
    expect(pages.at(0)).toMatchObject({ kind: 'cover', title: 'The Tale of Brave Fox' });
    expect(pages.at(-1)!.kind).toBe('end');
    expect(JSON.stringify(pages)).not.toMatch(/\{\w+\}/);
    expect(tale(journey({ nights: 100 }), [], t).filter((p) => p.scene?.startsWith('dawn')).map((p) => p.title).slice(-2)).toEqual(['Fifty nights', 'A hundred nights']);
  });
  test('is a book on the first evening too, and with no picture a place is painted', () => {
    const pages = tale(journey({ nights: 0, felled: 0, world: null }), [], t);
    expect(pages.map((p) => p.kind)).toEqual(['cover', 'verse', 'chapter', 'end']);
    expect(pages[2]).toMatchObject({ scene: 'kindle' });
    expect(pages.at(-1)!.lines).toEqual([]);
  });
  test('puts the greatest picture there is on the cover', () => {
    expect(tale(journey(), [moment('kindle', 0), moment('fly', 2), moment('dawn.3', 3), moment('mission.dragon', 4, { pic: false })], t)[0]!.pic).toBe('fly');
  });
});

describe('a picture for it', () => {
  const frame = (w: number, h: number, of: (x: number, y: number) => [number, number, number], row = w, blueFirst = true) => {
    const px = new Uint8Array(row * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b] = of(x, y), o = (y * row + x) * 4; px.set(blueFirst ? [b, g, r, 255] : [r, g, b, 255], o); }
    return { bytes: px.buffer, width: w, height: h, row, blueFirst };
  };
  test('comes off the card the right way round, past the padding of its rows, and smaller', () => {
    const it = small(frame(8, 4, (x) => (x < 4 ? [200, 10, 0] : [0, 10, 200]), 16), 4);
    expect([it.w, it.h]).toEqual([4, 2]);
    expect([...it.rgba.slice(0, 4)]).toEqual([200, 10, 0, 255]);
    expect([...it.rgba.slice(12, 16)]).toEqual([0, 10, 200, 255]);
  });
  test('is not kept of a card that handed over nothing', () => {
    expect(worthKeeping(small(frame(200, 100, () => [0, 0, 0])))).toBe(false);
    expect(worthKeeping(small(frame(200, 100, (x, y) => [x, y * 2, 60])))).toBe(true);
  });
  test('is painted the same each time, and covers the sheet', () => {
    const { rgba, w, h } = small(frame(240, 150, (x, y) => (Math.hypot(x - 120, y - 80) < 30 ? [240, 160, 40] : [30, 50, 90])));
    const one = painted(rgba, w, h, 3), two = painted(rgba, w, h, 3);
    expect(one.n).toBeGreaterThan(300);
    expect(one.strokes).toEqual(two.strokes);
    expect(one.strokes.every(Number.isFinite)).toBe(true);
  });
});

test('the PDF finds every object where its table says it is, and holds the words', () => {
  const jpeg = Uint8Array.from([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]), file = pdf([{ jpeg, w: 1600, h: 2080, words: 'The last fire\n(a “spark”)' }, { jpeg, w: 1600, h: 2080, words: '最后的火' }], 'The Tale of Brave Fox');
  const text = new TextDecoder('latin1').decode(file), from = Number(/startxref\n(\d+)/.exec(text)![1]), rows = text.slice(from).split('\n').slice(3).filter((l) => / n $/.test(l));
  expect(text.startsWith('%PDF-1.7')).toBe(true);
  rows.forEach((l, i) => { expect(text.slice(Number(l.slice(0, 10))).startsWith(`${i + 1} 0 obj`)).toBe(true); });
  expect(rows.length).toBe(4 + 2 * 3);
  expect(text).toContain('(\\(a "spark"\\))');
  expect(text).toContain('/Count 2');
});

test('the pack is shown at one dawn only, and never after a loss, to a child’s hero or in another’s world', () => {
  const m: Morning = { night: 3, open: true, owns: [], told: false, ownStory: true, child: false, lit: true, lost: false };
  expect(isTheDawn(m)).toBe(true);
  for (const no of [{ night: 2 }, { night: 9 }, { open: false }, { owns: ['founder'] }, { told: true }, { ownStory: false }, { child: true }, { lit: false }, { lost: true }]) expect(isTheDawn({ ...m, ...no })).toBe(false);
});
