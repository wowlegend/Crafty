import { describe, it, expect, vi, afterEach } from 'vitest';
import { holdVoice, makeVoicesWhenIdle } from './voiceBank.js';
import { createVoiceMaker } from './voiceMaker.ts';
import { pickVoice } from './voicePick.js';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const maker = (tag) => vi.fn((ctx) => ({ tag, ctx }));

describe('the voice bank', () => {
  it('makes a voice the first time it is asked for, once, on the bank\'s context', () => {
    const bank = {}, make = maker('hit'), other = maker('roar'), ctx = {};
    holdVoice(bank, 'hit', make, ctx);
    holdVoice(bank, 'roar', other, ctx);
    expect(make).not.toHaveBeenCalled();
    expect(Object.keys(bank)).toEqual(['hit', 'roar']);
    expect(pickVoice(bank, 'hit').buffer).toEqual({ tag: 'hit', ctx });
    expect(pickVoice(bank, 'hit').buffer).toBe(bank.hit);
    expect(make).toHaveBeenCalledTimes(1);
    expect(other, 'asking for one voice made another').not.toHaveBeenCalled();
  });

  it('never makes a voice a recorded one replaced', () => {
    vi.useFakeTimers();
    const bank = {}, make = maker('hit'), take = { takes: [{}] };
    holdVoice(bank, 'hit', make, {});
    bank.hit = take;
    makeVoicesWhenIdle(bank);
    vi.runAllTimers();
    expect(bank.hit).toBe(take);
    expect(make).not.toHaveBeenCalled();
  });

  it('makes the rest one an idle moment, goes on past one that throws, and stops when told', () => {
    const waiting = [];
    vi.stubGlobal('requestIdleCallback', (fn) => waiting.push(fn));
    vi.stubGlobal('cancelIdleCallback', () => { waiting.length = 0; });
    const bank = {}, a = maker('a'), b = vi.fn(() => { throw new Error('no buffer'); }), c = maker('c'), d = maker('d');
    for (const [name, make] of Object.entries({ a, b, c, d })) holdVoice(bank, name, make, {});
    const made = () => [a, b, c, d].map((m) => m.mock.calls.length);
    const stop = makeVoicesWhenIdle(bank);
    expect(made()).toEqual([0, 0, 0, 0]);
    waiting.shift()();
    expect(made()).toEqual([1, 0, 0, 0]);
    waiting.shift()();
    waiting.shift()();
    expect(made()).toEqual([1, 1, 1, 0]);
    expect(pickVoice(bank, 'b')).toBeNull();
    stop();
    expect(waiting).toEqual([]);
    expect(bank.d.tag, 'a stopped bank still makes what is asked for').toBe('d');
  });

  it('keeps a recorded take that came before the voice was added', () => {
    const take = { takes: [{}] }, bank = { roar: take };
    holdVoice(bank, 'roar', () => 'synth', null);
    expect(bank.roar).toBe(take);
  });

  it('has the worker make the rest, makes here what it does not know, and drops an answer that comes too late', async () => {
    const waiting = [];
    vi.stubGlobal('requestIdleCallback', (fn) => waiting.push(fn));
    vi.stubGlobal('cancelIdleCallback', () => { waiting.length = 0; });
    const bank = {}, bell = maker('bell'), hum = maker('hum'), roar = maker('roar'), take = { takes: [{}] };
    for (const [name, make] of Object.entries({ bell, hum, roar })) holdVoice(bank, name, make, {});
    const answers = {};
    const there = { make: vi.fn((name) => new Promise((done) => { answers[name] = done; })), stop: vi.fn() };
    const idle = async () => { waiting.shift()(); await Promise.resolve(); };
    const say = async (name, voice) => { answers[name](voice); await Promise.resolve(); };
    makeVoicesWhenIdle(bank, there);
    await idle();
    await say('bell', { tag: 'made there' });
    expect(bank.bell).toEqual({ tag: 'made there' });
    expect(bell, 'the page made it too').not.toHaveBeenCalled();
    await idle();
    await say('hum', null);
    await idle();
    expect(bank.hum.tag).toBe('hum');
    await idle();
    bank.roar = take;
    await say('roar', { tag: 'late' });
    expect(bank.roar).toBe(take);
    await idle();
    expect(there.stop, 'the worker outlived its work').toHaveBeenCalledTimes(1);
  });

  it('makes every voice here where the worker\'s script never comes', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('Worker', class { constructor() { setTimeout(() => this.onerror?.({}), 1); } postMessage() {} terminate() {} });
    const bank = {}, bell = maker('bell'), horn = maker('horn'), ctx = { sampleRate: 48000, state: 'running' };
    holdVoice(bank, 'bell', bell, ctx); holdVoice(bank, 'horn', horn, ctx);
    makeVoicesWhenIdle(bank, createVoiceMaker(ctx));
    await vi.advanceTimersByTimeAsync(40_000);
    expect([bell, horn].map((m) => m.mock.calls.length)).toEqual([1, 1]);
  });
});
