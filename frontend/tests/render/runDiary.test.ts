import { describe, it, expect } from 'vitest';
import { createDiary, keptRuns, suddenEnds, trimmed, DIARY_KEY, KEPT } from '../../src/render/runDiary.ts';
import type { Facts, Run } from '../../src/render/runDiary.ts';
import { diaryText, runWords } from '../../src/ui/menu/runText.ts';
import { mergeStrings } from '../../src/night/nightStrings.js';
import { MENU_STRINGS } from '../../src/i18n/menuStrings.js';
import { tIn } from '../../src/i18n/i18n.js';

mergeStrings(MENU_STRINGS);

const FACTS: Facts = { ceiling: 'high', speed: 412.7, renderer: 'WebGPU (apple)', canvas: [1912, 880], dpr: 2, screen: [440, 956, 3], touch: true, cap: 60 };
const NOON = new Date(2026, 11, 23, 12, 0).getTime();
const box = (): Storage => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } } as unknown as Storage; };

/** A page of the game on `storage`: `play` draws frames of `ms` for `seconds`, on the play clock and the wall's. */
function page(storage: Storage | undefined, from = NOON) {
  let wall = from, now = 5000, lost = 0;
  const diary = createDiary({ storage: () => storage, facts: () => FACTS, losses: () => lost, wall: () => wall });
  return {
    diary,
    lose: () => { lost += 1; },
    play(ms: number, seconds: number, tier: 'low' | 'med' | 'high' = 'high') {
      for (let left = seconds * 1000; left > 0; left -= ms) { now += ms; wall += ms; diary.drawn(now, tier); }
    },
    /** Away behind a panel, the title or another tab. */
    away(ms: number) { diary.rest(); wall += ms; now += ms; },
    paused(ms: number, tier: 'low' | 'med' | 'high' = 'high') { wall += ms; diary.drawn(now, tier); },
  };
}
const kept = (s: Storage): Run[] => JSON.parse(s.getItem(DIARY_KEY) ?? '[]');
const reader = (locale = 'en', now = NOON) => ({ t: (k: string, v?: Record<string, unknown>) => tIn(locale, k, v), locale, now });

describe('what a visit is told as', () => {
  it('the average, the slowest frame in a hundred, the worst and when it came', () => {
    const p = page(box());
    p.play(16, 60);
    p.play(400, 0.4);
    p.play(40, 4); // 100 frames of some 7600: the slowest hundredth is among them
    p.play(16, 60);
    const [run] = p.diary.runs();
    expect(run.frames).toBeGreaterThan(7000);
    expect(run.avg).toBeCloseTo(run.played / run.frames, 1);
    expect(run.p99).toBeGreaterThanOrEqual(40);
    expect(run.p99).toBeLessThan(41);
    expect([run.worst, run.worstAt, run.long]).toEqual([400, 60, 1]);
  });

  it('counts no pause, no panel and no sleep as a frame, or as time played', () => {
    const p = page(box());
    p.play(16, 8);
    p.away(9000);
    p.play(16, 8);
    p.paused(60_000);
    p.play(16, 8);
    p.play(45_000, 1); // the lid was shut and nothing said so
    const [run] = p.diary.runs();
    expect(run.worst).toBe(16);
    expect(Math.round(run.played / 1000)).toBe(24);
  });

  it('a device that slows as it warms shows it, one that holds does not, and a short visit does not say', () => {
    const hot = page(box()), cool = page(box()), brief = page(box());
    hot.play(16, 400); hot.play(25, 400);
    cool.play(16, 800);
    brief.play(16, 200);
    expect(hot.diary.runs()[0]).toMatchObject({ early: 16, late: 25 });
    expect(runWords(hot.diary.runs()[0], reader()).says).toContain('It slowed down: 16.0 ms a frame in the first minutes, 25.0 ms in the last.');
    expect(runWords(cool.diary.runs()[0], reader()).says).toContain('No slowdown over time.');
    expect(runWords(brief.diary.runs()[0], reader()).says).toContain('Too short to tell if it slows down.');
  });

  it('names the picture it opened on and each change with its time, not the one behind the title', () => {
    const p = page(box());
    p.play(16, 125, 'high');
    p.play(16, 10, 'med');
    expect(p.diary.runs()[0]).toMatchObject({ tier: 'high', moves: [['med', 125]] });
    const { head, says } = runWords(p.diary.runs()[0], reader());
    expect(head).toBe('Today 12:00 PM, 2 min');
    expect(says.join(' ')).toContain('Picture: High, Medium from 2:05. WebGPU (apple).');
  });

  it('reads in Chinese, and by its day', () => {
    const p = page(box());
    p.play(16, 125);
    const { head, says } = runWords(p.diary.runs()[0], reader('zh-CN', NOON + 86400000));
    expect(head).toMatch(/^昨天 .+，2 分钟$/);
    expect(says.join(' ').replace('WebGPU (apple)', '')).not.toMatch(/[a-z]{3}|\{/);
    expect(runWords(p.diary.runs()[0], reader('en', NOON + 3 * 86400000)).head).toMatch(/^Dec 23 12:00/);
  });
});

describe('what goes wrong', () => {
  it('keeps the count and the last few errors, short, without what follows an address', () => {
    const p = page(box());
    p.play(16, 65);
    for (let i = 0; i < 3; i++) p.diary.trouble('Uncaught TypeError: a is null');
    p.diary.trouble('ResizeObserver loop completed with undelivered notifications.');
    for (const c of 'bcd') p.diary.trouble(`${c}${'x'.repeat(500)}`);
    const [run] = p.diary.runs();
    expect(run.errors).toBe(6);
    expect(run.said.map(([what]) => what[0]).join('')).toBe('bcd');
    expect(run.said.every(([what, at]) => what.length <= 140 && at === 65)).toBe(true);
    expect(trimmed('Uncaught Error: no https://a.app/x.js?join=SECRET#k (at blob:https://a.app/1?b)')).toBe('Error: no https://a.app/x.js (at blob:https://a.app/1)');
  });

  it('writes a visit that failed before it could be played, and none for a look at the title', () => {
    const quiet = box(), broken = box();
    page(quiet).diary.keep(true);
    expect(quiet.getItem(DIARY_KEY)).toBeNull();
    const p = page(broken);
    p.lose();
    p.diary.keep(true);
    expect(kept(broken)).toMatchObject([{ losses: 1, frames: 0 }]);
    expect(runWords(kept(broken)[0], reader()).says.join(' ')).not.toMatch(/NaN|Infinity|Picture/);
  });

  it('a page that vanished without closing is told as one, the open page and a closed one are not', () => {
    const s = box(), gone = page(s), shut = page(s, NOON + 1e6), open = page(s, NOON + 2e6);
    gone.play(16, 30); gone.diary.keep(false);
    shut.play(16, 30); shut.diary.keep(false); shut.diary.keep(true);
    open.play(16, 30); open.diary.keep(false);
    expect(open.diary.runs().map((r) => r.closed)).toEqual([true, true, false]);
  });

  it('a window left open beside this one is no sudden end, until it stops writing', () => {
    const s = box(), beside = page(s), here = page(s, NOON + 1);
    beside.play(16, 30); beside.diary.keep(false);
    beside.away(60_000); beside.diary.keep(false); // nothing new to say, but still there
    here.away(95_000);
    expect(here.diary.runs().map((r) => r.closed)).toEqual([true]);
    expect(suddenEnds(kept(s), NOON + 95_000)).toEqual([]);
    here.away(20_000);
    expect(here.diary.runs().map((r) => r.closed)).toEqual([false]);
    expect(suddenEnds(kept(s), NOON + 115_000)).toHaveLength(1);
  });
});

describe('what is kept', () => {
  it('is the last visits, and a long one outlives a string of reloads', () => {
    const s = box();
    for (let i = 0; i < 14; i++) { const p = page(s, NOON + i * 1e7); p.play(20, i === 2 ? 300 : 10); p.diary.keep(true); }
    const runs = kept(s);
    expect(runs.length).toBe(KEPT);
    expect(runs[0].played).toBeGreaterThan(290_000);
    expect(runs.at(-1)?.start).toBe(NOON + 13e7 + 20);
    expect(s.getItem(DIARY_KEY)?.length).toBeLessThan(6000);
  });

  it('a long time away opens a new visit; a short one goes on with the same', () => {
    const s = box(), p = page(s);
    p.play(16, 10); p.away(60_000); p.play(16, 10); p.diary.keep(true);
    expect(kept(s).length).toBe(1);
    p.away(3 * 3600_000); p.play(16, 10); p.diary.keep(false);
    expect(kept(s).map((r) => Math.round(r.played / 1000))).toEqual([20, 10]);
  });

  it('blocked, full or broken storage stops nothing, and this page still knows its own visit', () => {
    const blocked = createDiary({ storage: () => { throw new Error('SecurityError'); }, facts: () => FACTS, losses: () => 0 });
    blocked.drawn(0, 'low');
    for (let i = 1; i < 400; i++) blocked.drawn(i * 16, 'low');
    blocked.keep(true);
    expect(blocked.runs().length).toBe(1);
    for (const bad of ['{', '{"a":1}', '[null,3,{"start":1}]', '"x"']) {
      const s = box();
      s.setItem(DIARY_KEY, bad);
      expect(page(s).diary.runs(), bad).toEqual([]);
    }
  });

  it('copies out as plain text with the device, the limit and each error on its own line', () => {
    const p = page(box());
    p.play(20, 100);
    p.diary.trouble('RangeError: too deep');
    const text = diaryText(p.diary.runs(), 'Safari 26.3 on iOS', reader());
    expect(text.split('\n')).toEqual([
      'The Last Fire: how it ran', 'Safari 26.3 on iOS', '', 'Today 12:00 PM, 2 min',
      '20.0 ms a frame (50 a second), slowest 1% 20 ms, worst 20 ms at 0:00. Picture: High. WebGPU (apple). Too short to tell if it slows down. Errors: 1.',
      'Drawn at 1912 x 880 (pixel ratio 2.00) on a 440 x 956 screen (pixel ratio 3), touch.',
      'Frame limit: 60 FPS. Best picture for this card: High. Card speed: 413.', '1:40 RangeError: too deep',
    ]);
  });
});

describe('a page that was ended without a word', () => {
  it('behind another app: since when, what it held, and how soon it was played again; not one that came back, or that said that it goes', () => {
    const s = box(), stays = page(s), goes = page(s, NOON + 1e6), dies = page(s, NOON + 2e6);
    for (const p of [stays, goes, dies]) { p.play(16, 60); p.diary.keep(true, true); p.away(20_000); p.diary.keep(true, true); }
    stays.diary.keep(false); stays.diary.keep(true);
    goes.diary.keep(true);
    expect(kept(s).map((r) => r.hidden).filter(Boolean)).toEqual([NOON + 2e6 + 60_000]);
    const next = page(s, NOON + 2e6 + 105_000);
    next.play(16, 10);
    const runs = next.diary.runs().map((r) => ({ ...r, doing: 'night, 410 MB on the card' }));
    expect(runs.filter((r) => runWords(r, reader()).says.some((w) => w.includes('out of sight'))).map((r) => r.hidden)).toEqual([NOON + 2e6 + 60_000]);
    expect(diaryText(runs, 'Safari', reader())).toMatch(/410 MB on the card\nplayed again 45 s after it was hidden/);
    expect(suddenEnds(kept(s), NOON + 1e7)).toEqual([expect.stringContaining('went out of sight at')]);
  });

  it('leaves what was going on for the speed test to show, and one that was closed leaves nothing', () => {
    const storage = box();
    const over = page(storage);
    over.play(16, 60); over.diary.keep(true);
    const diary = createDiary({ storage: () => storage, facts: () => FACTS, losses: () => 0, doing: () => 'night, 9 foes near', wall: () => NOON + 1e6 });
    for (let i = 0; i < 600; i++) diary.drawn(1000 + i * 16, 'med');
    diary.keep(false);
    const ends = suddenEnds(keptRuns(() => storage));
    expect(ends).toHaveLength(1);
    expect(ends[0]).toMatch(/after 10 s, picture med, graphics lost 0, errors 0, night, 9 foes near$/);
  });
});
