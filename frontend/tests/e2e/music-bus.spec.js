import { test, expect } from './_fixtures.js';
import { bootDev, startPlayActive } from './_boot.js';

// The soundtrack through the Web Audio graph, in a real engine: each track plays into the shared context through its own gain
// (src/ui/MusicPlayer), and tests/gates/apple-audio-gates.test.jsx runs that on a model. Here the media element and the context are
// wrapped before the page's scripts run, each wrapper calling the real one. A key press must start the day track in a running
// context, and Mute All must pause every track. Every read of the page is bounded, so a page that stops answering names the step.
// Play is entered by the test bridge: from the title's Start the page stopped answering now and then.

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
      .toEqual(['boss.ogg', 'day.mp3', 'fight.ogg', 'night.ogg', 'pirate.ogg', 'temple.ogg']);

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

    // Late is counted in the page's own frames, since a busy machine holds back timers, frames and polls alike. The game pauses
    // a faded track in the first frame past the fade's end, so a pause after the first frame that begins 3 s after Mute All is late.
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
