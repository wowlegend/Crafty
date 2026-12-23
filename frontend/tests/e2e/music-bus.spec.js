import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';

// THE SOUNDTRACK THROUGH THE WEB AUDIO GRAPH, IN A REAL ENGINE (deep audit 2026-10-30, lane L10).
//
// src/ui/MusicPlayer.jsx routes each of its tracks through the shared AudioContext (createMediaElementSource, then a
// GainNode each), so its fade, the music slider and Mute All act on a gain an iPhone cannot lock. jsdom has no Web
// Audio, so tests/gates/apple-audio-gates.test.jsx runs that route on a model; this runs it in Chromium. Before any
// script on the page, the media element, the context and createMediaElementSource are wrapped so the spec can see them,
// and each wrapper calls the real one (oxlint.config.ts bans a stub here). The spec enters play the way the suite does
// (_boot.js startPlayActive: the `low` tier, the input gate held), stops the day track at its start, makes one
// trusted key press (F2, which the game binds to nothing; a keydown carries user activation), and reads that the day
// track plays through a running context and its clock advances, that Mute All pauses every track and that unmute
// brings the day track back. Every read of the page is bounded, so a page that stops answering fails naming the step
// rather than at the test's budget.
//
// Entered from the title instead (a trusted click on Start Adventure), its page stopped answering on two of its first
// three CI runs. Dispatched runs with the music route switched off stopped answering too, once before any click, with
// the runner's memory climbing until it was shut down (DECISIONS 2026-10-31 items 302 and 306, registry
// REVIEW:l10:music-e2e-title-hang), so the title entry stays out of this spec; the Start tap is
// tests/gates/apple-audio-gates.test.jsx's, on the real title menu.
//
// WHAT THIS DOES NOT CHECK: WebKit or iOS (CI runs Chromium only; the device run is Kevin's, registry
// REVIEW:l1:ios-device-run); what reaches the speakers (Playwright's Chromium runs with its audio
// muted, so the level is read from the model in the jsdom gate); the 1 s bound on Mute All, which the jsdom gate holds
// on a fake clock, where this allows 3 s for a loaded runner; the title's Start, which the jsdom gate drives; the
// gesture's context recovery, since the context already runs before the key press here.

/** A page read that fails naming its step when the page stops answering, instead of hanging to the test's budget. */
async function read(page, step, fn, ms = 15000) {
  let timer;
  const stalled = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`the page did not answer within ${ms} ms at: ${step}`)), ms);
  });
  try { return await Promise.race([page.evaluate(fn), stalled]); } finally { clearTimeout(timer); }
}

function probeMusic() {
  const probe = { audios: [], routes: 0, routeCtx: null, mutedAt: null, frames: [] };
  window.__musicProbe = probe;
  // The start time of every frame after Mute All, the page's own measure of how far it has got.
  const onFrame = (ts) => {
    if (probe.mutedAt !== null && probe.frames.length < 10000) probe.frames.push(ts);
    requestAnimationFrame(onFrame);
  };
  requestAnimationFrame(onFrame);
  const RealAudio = window.Audio;
  window.Audio = class ProbedAudio extends RealAudio {
    constructor(...args) { super(...args); probe.audios.push(this); }

    pause() { super.pause(); this.pausedAt = performance.now(); }
  };
  const route = AudioContext.prototype.createMediaElementSource;
  AudioContext.prototype.createMediaElementSource = function probedRoute(el) {
    probe.routes += 1;
    probe.routeCtx = this;
    return route.call(this, el);
  };
}

/** In the page: every track and the context the tracks are routed through, for every failure message. */
function musicState() {
  const p = window.__musicProbe;
  return {
    routes: p.routes,
    ctx: p.routeCtx?.state ?? null,
    mp3: document.createElement('audio').canPlayType('audio/mpeg'),
    tracks: p.audios.map((a) => ({
      src: a.src.split('/').pop(), paused: a.paused, t: Math.round(a.currentTime * 100) / 100, error: a.error?.code ?? null,
    })),
    muted: window.useGameStore.getState().masterMuted,
  };
}

const dayPlaying = () => {
  const p = window.__musicProbe;
  const day = p.audios.find((a) => a.src.endsWith('/music/day.mp3'));
  return !!day && !day.paused && day.currentTime > 0.25 && p.routeCtx?.state === 'running';
};

test.describe('the soundtrack in Chromium', () => {
  test.use({ lean: 'blind' });

  test('plays through the Web Audio graph after a gesture, and Mute All pauses every track', async ({ page }) => {
    test.setTimeout(240000);
    await page.addInitScript(probeMusic);
    await bootDev(page);
    const state = (step) => read(page, step, musicState);
    await page.waitForFunction(() => { const p = window.__musicProbe; return p.routes > 0 && p.routes === p.audios.length; }, null, { timeout: 30000, polling: 250 })
      .catch(async (e) => { throw new Error(`the tracks were never all routed into the context: ${JSON.stringify(await state('routes'))} — ${e.message}`); });
    expect((await state('the tracks')).tracks.map((t) => t.src).sort(), 'SETUP: the tracks the MusicPlayer made')
      .toEqual(['boss.mp3', 'day.mp3', 'fight.ogg', 'night.ogg', 'pirate.ogg', 'temple.ogg']);

    await startPlayActive(page);
    // The day track may play already: Playwright runs every evaluate as a user gesture, so a page it has read may start
    // sound on its own (whether one had been read by then used to decide this spec). So the spec stops the track itself,
    // as a browser that refused it would have, and the key press must bring it back.
    const before = await read(page, 'stopping the day track', () => {
      const day = window.__musicProbe.audios.find((a) => a.src.endsWith('/music/day.mp3'));
      day.pause();
      day.currentTime = 0;
      return { paused: day.paused, t: day.currentTime };
    });
    expect(before.paused, `SETUP: the day track is stopped before the key press: ${JSON.stringify(before)}`).toBe(true);
    await page.keyboard.press('F2');
    await page.waitForFunction(dayPlaying, null, { timeout: 30000, polling: 250 })
      .catch(async (e) => { throw new Error(`the day track is not playing through a running context after a key press: ${JSON.stringify(await state('after the key press'))} — ${e.message}`); });

    // The 3 s is read on the page's own clock, from when Mute All was set to when each track was paused, and it is
    // counted in frames: a busy runner (CI's SwiftShader, or a CPU throttle) holds back the page's timers, its frames and
    // Playwright's polls alike, so neither a poll on the runner's clock nor a wall-clock bound in the page could tell a
    // late pause from a slow page (registry REVIEW:e2e-flakes:music-bus-mute-all-wait). The game pauses a faded track in
    // the first frame past the fade's end, so a pause after the first frame that begins 3 s after Mute All is a late one.
    // The wait below only bounds how long the page may take to answer; the assertion after it is the bound.
    await read(page, 'Mute All', () => {
      window.__musicProbe.mutedAt = performance.now();
      window.useGameStore.getState().setMasterMuted(true);
    });
    await page.waitForFunction(() => window.__musicProbe.audios.every((a) => a.paused), null, { timeout: 15000, polling: 100 })
      .catch(async (e) => { throw new Error(`a track never paused after Mute All: ${JSON.stringify(await state('after Mute All'))} — ${e.message}`); });
    const muted = await read(page, 'the pause times', () => {
      const p = window.__musicProbe;
      const since = (t) => Math.round(t - p.mutedAt);
      const pauses = p.audios.map((a) => ({
        src: a.src.split('/').pop(), ms: a.pausedAt === undefined || a.pausedAt < p.mutedAt ? 0 : since(a.pausedAt),
      }));
      const last = Math.max(...pauses.map((t) => t.ms));
      return { pauses, frames: p.frames.map(since).filter((ms) => ms >= 3000 && ms < last) };
    });
    expect(muted.pauses.filter((t) => t.src === 'day.mp3' && t.ms > 0).length, `SETUP: Mute All paused no playing day track: ${JSON.stringify(muted)}`)
      .toBe(1);
    expect(muted.frames.length, `a track was still playing a whole frame past 3 s after Mute All (ms after it): ${JSON.stringify(muted)}`)
      .toBeLessThanOrEqual(1);

    await read(page, 'unmute', () => window.useGameStore.getState().setMasterMuted(false));
    await page.waitForFunction(dayPlaying, null, { timeout: 10000, polling: 250 })
      .catch(async (e) => { throw new Error(`the day track did not come back after unmute: ${JSON.stringify(await state('after unmute'))} — ${e.message}`); });
  });
});
