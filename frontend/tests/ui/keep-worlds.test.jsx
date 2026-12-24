// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Blob as PageBlob } from 'node:buffer';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { whenDrawn } from '../_support/whenLoaded.js';
import { writeWorld } from '../../src/game/worldSaves.ts';
import { buildSaveData } from '../../src/game/saveSchema.ts';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ', MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) ';
const SAFARI = { phone: `${IPHONE}Version/26.3 Mobile/15E148 Safari/604.1`, mac: `${MAC}Version/26.3 Safari/605.1.15` };
/** This page in another browser. An iPhone and an iPad know `standalone`; a Mac does not. */
function inBrowser(userAgent, { vendor = 'Apple Computer, Inc.', brave = false, standalone, dock = false } = {}) {
  vi.stubGlobal('navigator', { userAgent, vendor, maxTouchPoints: standalone === undefined ? 0 : 5, ...(brave && { brave: {} }), ...(standalone !== undefined && { standalone }) });
  vi.stubGlobal('matchMedia', (q) => ({ matches: dock && q.includes('standalone'), addEventListener() {}, removeEventListener() {} }));
}
/** A page of its own: what the last one said is in the storage and nowhere else. */
const page = async () => { vi.resetModules(); return { ...await import('../../src/ui/keepWorlds.ts'), ...await import('../../src/game/stanceState.ts') }; };
beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.__home = undefined; });

describe('who is told that Safari deletes what nobody came back to', () => {
  it.each([
    ['Safari on an iPhone', SAFARI.phone, { standalone: false }],
    ['Safari on an iPad, which calls itself a Mac', SAFARI.mac, { standalone: false }],
    ['Safari on a Mac', SAFARI.mac, {}],
  ])('%s', async (_, ua, how) => { inBrowser(ua, how); expect((await page()).safariForgets()).toBe(true); });
  it.each([
    ['the icon on an iPhone', SAFARI.phone, { standalone: true }],
    ['the Dock on a Mac', SAFARI.mac, { dock: true }],
    ['Chrome on an iPhone', `${IPHONE}CriOS/143.0.7499.92 Mobile/15E148 Safari/604.1`, { standalone: false }],
    ['Edge on an iPhone', `${IPHONE}Version/18.0 EdgiOS/143.0.3650.75 Mobile/15E148 Safari/604.1`, { standalone: false }],
    ['Firefox on an iPhone', `${IPHONE}FxiOS/146.0 Mobile/15E148 Safari/605.1.15`, { standalone: false }],
    ['DuckDuckGo on an iPhone', `${IPHONE}Version/18.6 Mobile/15E148 Safari/604.1 Ddg/18.6`, { standalone: false }],
    ['Brave on an iPhone', SAFARI.phone, { standalone: false, brave: true }],
    ['Chrome on a Mac', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36', { vendor: 'Google Inc.' }],
  ])('not %s', async (_, ua, how) => { inBrowser(ua, how); expect((await page()).safariForgets()).toBe(false); });
  // While the new address takes nobody everybody plays at the old one, and nobody there was told.
  it.each([['takes nobody', { open: false }, true], ['does not answer', null, true], ['takes them along', { open: true }, false]])('at an address the game had before, while the new one %s: never by an icon, which would stay there', async (_, answer, told) => {
    inBrowser(SAFARI.phone, { standalone: false });
    window.__home = Promise.resolve(answer);
    const p = await page(), said = vi.fn();
    await window.__home;
    p.tellOfSafari({ isDay: true, isAlive: true, questSpine: { index: 3 }, addNotification: said });
    expect([p.safariForgets(), p.onlyCopiesKeep(), said.mock.calls.length]).toEqual([false, told, told ? 1 : 0]);
    inBrowser(SAFARI.phone, { standalone: true });
    expect(p.onlyCopiesKeep(), 'the icon is out of its reach').toBe(false);
  });
});

it('is said once in play, in a quiet moment of the day after the first night; then the title offers the way once', async () => {
  inBrowser(SAFARI.phone, { standalone: false });
  let p = await page();
  const said = vi.fn(), quiet = { isDay: true, isAlive: true, questSpine: { index: 3 }, addNotification: said };
  for (const loud of [{ isDay: false }, { questSpine: { index: 1 } }, { fightSize: 2 }, { bossActive: true }, { missionHere: 'bell' }, { panelCovering: true }]) p.tellOfSafari({ ...quiet, ...loud });
  p.stance.engaged = true;
  p.tellOfSafari(quiet);
  p.stance.engaged = false;
  expect(said).not.toHaveBeenCalled();
  p.tellOfSafari(quiet);
  p.tellOfSafari(quiet);
  expect(said.mock.calls).toEqual([['notice.safariForgets', 'info']]);

  p = await page();
  p.tellOfSafari(quiet);
  expect(said).toHaveBeenCalledTimes(1);
  expect(p.homeWord()).toBe('keep');
  p.homeSaid();
  p = await page();
  p.tellOfSafari(quiet);
  expect([said.mock.calls.length, p.homeWord()]).toEqual([1, null]);
});

it('who put the full screen offer away before is still told of their worlds, once', async () => {
  localStorage.setItem('crafty_home_offered', '1');
  inBrowser(`${IPHONE}CriOS/143.0.7499.92 Mobile/15E148 Safari/604.1`, { standalone: false });
  expect((await page()).homeWord()).toBeNull();
  inBrowser(SAFARI.phone, { standalone: false });
  expect((await page()).homeWord()).toBe('keep');
});

describe('the way out of it', () => {
  const worlds = async () => {
    await page();
    const { useGameStore } = await import('../../src/store/useGameStore.tsx');
    writeWorld('local_1', { name: 'Foxholm', is_owner: true, saved_at: '2026-12-20T10:00:00Z' }, buildSaveData({ ...useGameStore.getInitialState(), level: 9 }, { position: { x: 0, y: 40, z: 0 } }));
    const how = vi.fn(), { WorldManager, HomeScreenPage } = await import('../../src/ui/panels/panelBundle.ts');
    render(<WorldManager onClose={() => {}} onOpenHomeScreen={how} />);
    return { how, HomeScreenPage };
  };
  it('stands on the Worlds page in Safari, and by the Dock the worlds are copied by hand', async () => {
    inBrowser(SAFARI.mac);
    vi.stubGlobal('Blob', PageBlob); // jsdom's has no stream
    const { how, HomeScreenPage } = await worlds();
    expect(screen.getByTestId('worlds-safari').textContent).toMatch(/a week, Safari can delete your worlds.*your Dock/);
    fireEvent.click(screen.getByTestId('worlds-safari-how'));
    expect(how).toHaveBeenCalledTimes(1);
    cleanup();
    render(<HomeScreenPage onClose={() => {}} />);
    await whenDrawn(() => screen.queryByTestId('home-copy'), () => act(async () => {}));
    expect([...document.querySelectorAll('.home-step b')].map((b) => b.textContent)).toEqual(['1Copy your worlds', '2Add to Dock', '3Open it from the Dock']);
    expect(location.hash, 'the Dock opens the address in the manifest').toBe('');
  });
  it('is a copy where an icon is none', async () => {
    inBrowser(SAFARI.phone, { standalone: false });
    vi.stubGlobal('Blob', PageBlob);
    window.__home = Promise.resolve({ open: false });
    await worlds();
    expect(screen.getByTestId('worlds-safari').textContent).toMatch(/Safari can delete your worlds.*saves it as a file/);
    expect(screen.queryByTestId('worlds-safari-how')).toBeNull();
    fireEvent.click(screen.getByTestId('world-take-local_1'));
    expect(screen.queryByTestId('world-keep-file')).not.toBeNull();
  });
  it('is no word to anybody else', async () => {
    inBrowser(SAFARI.phone, { standalone: true });
    await worlds();
    expect(screen.queryByTestId('worlds-safari')).toBeNull();
  });
});
