// The e2e walk in place-clear-of-player.spec.js tells a void-fall reset from a long step by the count this init script
// keeps. Run here against a stand-in window and console: it says nothing about whether the game still logs the warning
// (tests/gates/player-placement-gates.test.jsx counts it on the real Player), only that the count follows it.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { installVoidResetCount } from '../e2e/_voidReset.js';

describe('installVoidResetCount', () => {
  let saved;
  let seen;
  beforeEach(() => {
    saved = { window: globalThis.window, warn: console.warn };
    seen = [];
    globalThis.window = {};
    console.warn = (...args) => { seen.push(args); };
  });
  afterEach(() => {
    globalThis.window = saved.window;
    console.warn = saved.warn;
  });

  it('starts at nought and counts each reset warning', () => {
    installVoidResetCount();
    expect(window.__e2eVoidResets).toBe(0);
    console.warn('Player fell into void; teleporting to safety.');
    console.warn('Player fell into void; teleporting to safety.');
    expect(window.__e2eVoidResets).toBe(2);
  });

  it('counts no other warning, and passes every warning on', () => {
    installVoidResetCount();
    console.warn('THREE.WebGLRenderer: context lost');
    console.warn({ not: 'a string' });
    console.warn('Player fell into void; teleporting to safety.', 7);
    expect(window.__e2eVoidResets).toBe(1);
    expect(seen.map((a) => a.length)).toEqual([1, 1, 2]);
  });

  it('keeps counting under a later wrapper that calls it, as the app\'s log capture does', () => {
    installVoidResetCount();
    const inner = console.warn;
    console.warn = (...args) => { inner(...args); };
    console.warn('Player fell into void; teleporting to safety.');
    expect(window.__e2eVoidResets).toBe(1);
  });
});
