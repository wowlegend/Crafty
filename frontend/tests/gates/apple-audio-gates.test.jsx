// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createElement } from 'react';
import { render, act, cleanup, screen } from '@testing-library/react';
import { installIosDocument } from '../_support/iosDocument.js';
import { whenLoaded } from '../_support/whenLoaded.js';
import { SoundProvider, useSounds } from '../../src/audio/SoundManager';
import MusicPlayer from '../../src/ui/MusicPlayer';
import { MenuSystem } from '../../src/ui/MenuSystem.jsx';
import { useGameStore } from '../../src/store/useGameStore';
import { FROZEN_CLOCK_MS } from '../../src/audio/audioRecovery.js';

// The title's 3D backdrop is an R3F canvas that MenuSystem loads lazily; jsdom has no WebGL or ResizeObserver, and
// whether its chunk resolved inside a case depended on the machine's load (one full-suite run rendered it and threw).

/**
 * APPLE AUDIO, ON AN iOS DOCUMENT (deep audit 2026-10-30, lane L10; AUDIT:silent:ios-audiocontext-interrupted-never-resumed
 * and AUDIT:silent:ios-music-refused-play-swallowed-and-unmutable).
 *
 * The real SoundProvider, the real MusicPlayer and the real title menu run on tests/_support/iosDocument.js: no Pointer
 * Lock, a context that starts suspended and can be left 'interrupted' or frozen, and media elements that refuse play()
 * outside a gesture, with an iPhone's locked volume. A tap is the event sequence a finger sends, and only the dispatch
 * of an activation event counts as the gesture.
 *
 * The context half: once the platform stops the context (an app switch, a call, Siri), the next tap, the page coming
 * back, or the game's own entry paths bring it back to a running clock, with music on or off.
 *
 * The hidden half: while nobody sees the page its context is stopped and every track paused, a sound asked for meanwhile
 * is dropped, and all of it goes on when the page is shown.
 *
 * The music half: a track is playing after the Start tap, the music slider sets its level, every track is paused
 * within 1 s of Mute All and comes back on unmute, and a dusk crossfade starts the night track from a timer. While no
 * track can be heard (music off, the slider at 0) a tap asks no track to play.
 *
 * Not covered here: what a real iPhone or iPad does. The fixture models WebKit's source and three open WebKit bugs; the
 * lived proof is Kevin's device run (registry REVIEW:l1:ios-device-run). Nor what Chromium's
 * createMediaElementSource does: jsdom has no Web Audio, so the route the tracks take is the fixture's.
 *
 * Mutation-Proof: see the commit trailer.
 */

let ios;
let api;
function Probe() { api = useSounds(); return null; }

const advance = async (ms) => { await act(async () => { vi.advanceTimersByTime(ms); await Promise.resolve(); }); };
const clockMoves = async (ctx) => { const t = ctx.currentTime; await advance(50); return ctx.currentTime > t; };

beforeEach(() => {
  vi.useFakeTimers();
  useGameStore.setState({
    isDay: true, bossActive: false, musicVolume: 1, masterMuted: false, gameStarted: false, isAlive: true,
    requestPointerLock: null,
  });
});
afterEach(() => {
  cleanup();
  ios?.restore();
  ios = null;
  vi.useRealTimers();
});

describe('the audio context comes back after the platform stops it', () => {
  async function enterRunning() {
    ios = installIosDocument({ device: 'iphone' });
    render(createElement(SoundProvider, null, createElement(Probe)));
    const ctx = ios.ctx;
    expect(ctx, 'SETUP: the SoundProvider made no AudioContext').toBeTruthy();
    expect(ctx.state, 'SETUP: a fresh context on iOS starts suspended').toBe('suspended');
    // The entry path App takes on the Start tap (App.jsx resumes on the active gate's rising edge).
    ios.gesture(() => api.resumeAudio());
    expect(ctx.state, 'SETUP: the entry gesture did not start the context').toBe('running');
    expect(await clockMoves(ctx), 'SETUP: a running context whose clock does not move').toBe(true);
    return ctx;
  }

  it('a suspended context is only resumed: nothing asks it to suspend first', async () => {
    const ctx = await enterRunning();
    expect(ctx.calls.filter((c) => c === 'resume').length, 'SETUP: the entry never called resume()').toBeGreaterThan(0);
    act(() => ios.tap(document.body));
    expect(ctx.calls, 'a context that was only suspended was asked to suspend again before it started').not.toContain('suspend');
  });

  it('an interrupted context is running again after the next tap', async () => {
    const ctx = await enterRunning();
    ctx.interrupt();
    expect(ctx.state).toBe('interrupted');
    act(() => ios.tap(document.body));
    expect(ctx.state, `a tap left the context ${ctx.state}: every sound effect stays silent (calls ${ctx.calls})`).toBe('running');
    expect(await clockMoves(ctx), 'running, but its clock is not moving').toBe(true);
  });

  it('the game\'s own resume paths recover an interrupted context, not only a suspended one', async () => {
    const ctx = await enterRunning();
    ctx.interrupt();
    ios.gesture(() => api.resumeAudio());
    expect(ctx.state, `resumeAudio() left the context ${ctx.state}`).toBe('running');
    ctx.interrupt();
    ios.gesture(() => api.playBackgroundMusic());
    expect(ctx.state, `playBackgroundMusic() left the context ${ctx.state}`).toBe('running');
  });

  it('returning to the page recovers it without a tap, by visibilitychange and by pageshow', async () => {
    const ctx = await enterRunning();
    ctx.interrupt();
    act(() => { ios.setVisible(false); });
    act(() => { ios.setVisible(true); });
    expect(ctx.state, `coming back to the page left the context ${ctx.state}`).toBe('running');
    ctx.interrupt();
    act(() => ios.pageshow());
    expect(ctx.state, `pageshow (a back-forward cache restore) left the context ${ctx.state}`).toBe('running');
  });

  it('a context that says it runs while its clock stands still is restarted after a return', async () => {
    const ctx = await enterRunning();
    ctx.freeze();
    expect(await clockMoves(ctx), 'SETUP: freeze() did not stop the clock').toBe(false);
    act(() => ios.pageshow());
    await advance(FROZEN_CLOCK_MS + 100);
    expect(ctx.state).toBe('running');
    expect(await clockMoves(ctx), 'a context reporting running with a stopped clock was not restarted on return').toBe(true);
    const stops = ctx.calls.filter((c) => c === 'suspend').length;
    act(() => ios.pageshow());
    await advance(FROZEN_CLOCK_MS + 100);
    expect(ctx.calls.filter((c) => c === 'suspend').length, 'a healthy context was restarted').toBe(stops);
  });

  it('with music off, a tap still recovers the context, so sound effects do not depend on music', async () => {
    const ctx = await enterRunning();
    act(() => api.setMusicEnabled(false));
    ctx.interrupt();
    act(() => ios.tap(document.body));
    expect(ctx.state, `with music off a tap left the context ${ctx.state}`).toBe('running');
  });
});

const PANELS_CLOSED = {
  showInventory: false, showForge: false, showBuildingTools: false, showSettings: false,
  showChestInterface: false, showTradingInterface: false, showWorldManager: false, showCredits: false, showQuestLog: false,
};
const NOOP = () => {};
function titleMenu() {
  return createElement(MenuSystem, {
    showAchievements: false, setShowAchievements: NOOP, showPowers: false, setShowPowers: NOOP,
    showStats: false, setShowStats: NOOP, isPointerLocked: false, setIsPointerLocked: vi.fn(),
    gameState: { ...PANELS_CLOSED, gameStarted: false, isAlive: true, requestPointerLock: undefined },
  });
}

function bootGame(device) {
  ios = installIosDocument({ device });
  useGameStore.setState(PANELS_CLOSED);
  render(createElement(SoundProvider, null, createElement(Probe), createElement(MusicPlayer), titleMenu()));
  const tracks = ios.audios;
  expect(tracks.length, 'SETUP: the MusicPlayer made no tracks').toBeGreaterThan(3);
  return tracks;
}
const name = (el) => el.src.split('/').pop();
const track = (tracks, file) => tracks.find((el) => name(el) === file);
const playing = (tracks) => tracks.filter((el) => !el.paused).map(name);
const state = (tracks) => tracks.map((el) => `${name(el)} paused=${el.paused} audible=${ios.audible(el).toFixed(2)}`).join(' | ');

describe.each(['iphone', 'ipad'])('the soundtrack on an %s', (device) => {
  it('a track is playing after the Start tap, though the platform stopped it at boot', async () => {
    const tracks = bootGame(device);
    await advance(1000);
    const day = track(tracks, 'day.mp3');
    // An iPhone refuses the boot play(); an iPad lets a silent element start and pauses it at its first audible volume.
    expect(day.refused + day.autoPaused, `SETUP: the platform let the day track play before a gesture — ${state(tracks)}`)
      .toBeGreaterThan(0);
    expect(playing(tracks), 'SETUP: a track plays before any gesture').toEqual([]);
    act(() => ios.tap(screen.getByRole('button', { name: /start adventure/i })));
    expect(useGameStore.getState().gameStarted, 'SETUP: the Start tap did not start the run').toBe(true);
    await advance(1000);
    expect(playing(tracks), `no track is playing after Start: ${state(tracks)}`).toEqual(['day.mp3']);
    expect(ios.audible(day), `the day track plays but reaches the speakers at 0: ${state(tracks)}`).toBeGreaterThan(0);
    // The other tracks are allowed to play from here on, and none of them was downloaded for it.
    const others = tracks.filter((el) => el !== day);
    expect(others.flatMap((el) => el.asked).filter((src) => !src.startsWith('data:'))).toEqual([]);
    expect(others.every((el) => /\.(mp3|ogg)$/.test(el.src)), state(tracks)).toBe(true);
  });
});

describe('the soundtrack obeys the music slider and Mute All on an iPhone, whose media volume is locked', () => {
  async function startedAt(volume) {
    const tracks = bootGame('iphone');
    useGameStore.setState({ musicVolume: volume });
    act(() => ios.tap(screen.getByRole('button', { name: /start adventure/i })));
    await advance(2000);
    const day = track(tracks, 'day.mp3');
    expect(playing(tracks), `SETUP: no track playing after Start: ${state(tracks)}`).toEqual(['day.mp3']);
    return { tracks, day };
  }

  // WebKit main can let an iPhone's boot play() through (deep audit row 34), so a track can be playing before any tap.
  async function playingOnAPermissivePlatform() {
    const tracks = bootGame('iphone');
    ios.unlockMedia();
    act(() => ios.tap(document.body));
    act(() => ios.gesture(() => useGameStore.getState().setMusicVolume(1)));
    act(() => ios.gesture(() => useGameStore.getState().setMusicVolume(0.9)));
    await advance(2000);
    const day = track(tracks, 'day.mp3');
    expect(playing(tracks), `SETUP: ${state(tracks)}`).toEqual(['day.mp3']);
    return { tracks, day };
  }

  it('the music slider sets the level the track reaches the speakers at', async () => {
    const { tracks, day } = await playingOnAPermissivePlatform();
    const full = ios.audible(day);
    const slider = useGameStore.getState().musicVolume;
    expect(full, `SETUP: ${state(tracks)}`).toBeGreaterThan(0);
    act(() => ios.gesture(() => useGameStore.getState().setMusicVolume(0.5)));
    await advance(2000);
    expect(ios.audible(day) / full, `the slider from ${slider} to 0.5 took the track from ${full} to ${ios.audible(day)}`)
      .toBeCloseTo(0.5 / slider, 2);
  });

  it('every track is paused within 1 s of Mute All, after a fade, and the track comes back on unmute', async () => {
    const { tracks, day } = await startedAt(1);
    expect(ios.audible(day), `SETUP: ${state(tracks)}`).toBeGreaterThan(0);
    const ctx = ios.ctx;
    const mutedAt = ctx.currentTime;
    act(() => ios.gesture(() => useGameStore.getState().setMasterMuted(true)));
    // A crossfade, not a cut: the day track's gain ramps to 0 over more than a quarter second of audio time.
    const ramp = day.routedBy.outputs[0].gain.ramps.at(-1);
    expect(ramp?.to, `the day track's gain was not ramped to 0 on Mute All: ${JSON.stringify(ramp)}`).toBe(0);
    expect(ramp.at - mutedAt, `Mute All cut the track instead of fading it: ${JSON.stringify(ramp)}`).toBeGreaterThan(0.25);
    await advance(100);
    expect(day.paused, 'Mute All paused the day track before its fade had run').toBe(false);
    await advance(900);
    expect(playing(tracks), `1 s after Mute All: ${state(tracks)}`).toEqual([]);
    expect(tracks.map((el) => ios.audible(el)), 'a muted track still reaches the speakers').toEqual(tracks.map(() => 0));
    act(() => ios.gesture(() => useGameStore.getState().setMasterMuted(false)));
    await advance(2000);
    expect(playing(tracks), `after unmute: ${state(tracks)}`).toEqual(['day.mp3']);
    expect(ios.audible(day), `after unmute: ${state(tracks)}`).toBeGreaterThan(0);
  });

  it('on a busy main thread that runs frames but holds timers back, Mute All still pauses every track within 1 s', async () => {
    const { tracks, day } = await startedAt(1);
    expect(ios.audible(day), `SETUP: ${state(tracks)}`).toBeGreaterThan(0);
    // Chromium under load: a 600 ms timer set by Mute All fired after ~5 s while frames kept coming (a 10x CPU throttle,
    // music-bus.spec.js). Every timer set from here on runs 5 s late; frames still run on time.
    const onTime = globalThis.setTimeout;
    globalThis.setTimeout = (fn, ms, ...args) => onTime(fn, (ms ?? 0) + 5000, ...args);
    try {
      act(() => ios.gesture(() => useGameStore.getState().setMasterMuted(true)));
      await advance(1000);
      expect(playing(tracks), `1 s after Mute All, with every timer held back: ${state(tracks)}`).toEqual([]);
    } finally {
      globalThis.setTimeout = onTime;
    }
  });

  it('after the Start tap, dusk starts the night track from a timer, with no tap', async () => {
    const { tracks } = await startedAt(1);
    act(() => useGameStore.setState({ isDay: false }));
    await advance(2000);
    const night = track(tracks, 'night.ogg');
    expect(playing(tracks), `2 s after dusk: ${state(tracks)}`).toEqual(['night.ogg']);
    expect(ios.audible(night), `2 s after dusk: ${state(tracks)}`).toBeGreaterThan(0);
  });

  it('on a platform that let the track play before any tap, Mute All still pauses every track within 1 s', async () => {
    const { tracks, day } = await playingOnAPermissivePlatform();
    expect(ios.audible(day), `SETUP: ${state(tracks)}`).toBeGreaterThan(0);
    act(() => ios.gesture(() => useGameStore.getState().setMasterMuted(true)));
    await advance(1000);
    expect(playing(tracks), `1 s after Mute All: ${state(tracks)}`).toEqual([]);
    expect(tracks.map((el) => ios.audible(el)), 'a muted track still reaches the speakers').toEqual(tracks.map(() => 0));
  });

  it('with the music slider at 0, a tap plays no track again, and raising the slider brings the day track back', async () => {
    const { tracks, day } = await startedAt(1);
    act(() => ios.gesture(() => useGameStore.getState().setMusicVolume(0)));
    await advance(2000);
    expect(playing(tracks), `SETUP: the slider at 0 left a track playing: ${state(tracks)}`).toEqual([]);
    const plays = tracks.map((el) => el.plays);
    act(() => ios.tap(document.body));
    await advance(1000);
    expect(playing(tracks), `a tap with the slider at 0 played a track nobody can hear: ${state(tracks)}`).toEqual([]);
    expect(tracks.map((el) => el.plays), `a tap with the slider at 0 asked a track to play: ${state(tracks)}`).toEqual(plays);
    act(() => ios.gesture(() => useGameStore.getState().setMusicVolume(0.5)));
    await advance(2000);
    expect(playing(tracks), `the slider raised to 0.5: ${state(tracks)}`).toEqual(['day.mp3']);
    expect(ios.audible(day), `the slider raised to 0.5: ${state(tracks)}`).toBeGreaterThan(0);
  });

  it('no music is fetched ahead while none can be heard, and it is soon after one can', async () => {
    const tracks = bootGame('iphone'), ahead = () => tracks.filter((el) => el.preload === 'auto').map(name);
    act(() => useGameStore.setState({ musicVolume: 0, isSpawnChunkLoaded: true }));
    await advance(60_000);
    expect(ahead()).toEqual([]);
    act(() => useGameStore.getState().setMusicVolume(0.5));
    await advance(4000);
    expect(ahead()).toEqual(['day.mp3', 'night.ogg', 'fight.ogg']);
  });

  it('with music off, the Start tap asks no track to play; with music on again, the next tap starts the day track', async () => {
    const tracks = bootGame('iphone');
    act(() => api.setMusicEnabled(false));
    await advance(1000);
    const plays = tracks.map((el) => el.plays);
    act(() => ios.tap(screen.getByRole('button', { name: /start adventure/i })));
    expect(useGameStore.getState().gameStarted, 'SETUP: the Start tap did not start the run').toBe(true);
    await advance(1000);
    expect(tracks.map((el) => el.plays), `with music off the Start tap asked a track to play: ${state(tracks)}`).toEqual(plays);
    act(() => api.setMusicEnabled(true));
    act(() => ios.tap(document.body));
    await advance(2000);
    expect(playing(tracks), `music on again, then a tap: ${state(tracks)}`).toEqual(['day.mp3']);
  });
});

describe('the recorded sounds', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('the fight\'s own is asked for again when the server fails once', async () => {
    ios = installIosDocument({ device: 'iphone' });
    const asked = vi.fn(async () => ({ ok: false }));
    vi.stubGlobal('fetch', (url) => (String(url).includes('fight') ? asked() : Promise.resolve({ ok: false })));
    render(createElement(SoundProvider, null, createElement(Probe)));
    ios.gesture(() => api.resumeAudio());
    expect(await whenLoaded(() => asked.mock.calls.length)).toBe(1);
    await advance(5000);
    await act(() => vi.dynamicImportSettled());
    expect(asked, 'one failed download leaves every fight with the old thin sounds').toHaveBeenCalledTimes(2);
  });

  it('a download that fails is tried again until it comes, and then no more', async () => {
    const { default: manifest } = await import('../../src/audio/sfxManifest.json');
    await vi.dynamicImportSettled(); // the cases before asked for their banks too, and are answered before this one listens
    ios = installIosDocument({ device: 'iphone' });
    const asked = vi.fn(async () => (asked.mock.calls.length < 3 ? { ok: false } : { ok: true, arrayBuffer: async () => new ArrayBuffer(manifest.bytes) }));
    vi.stubGlobal('fetch', (url) => (String(url).includes('bank') ? asked() : Promise.resolve({ ok: false }))); // the fight's own sounds are another file
    render(createElement(SoundProvider, null, createElement(Probe)));
    ios.ctx.decodeAudioData = async () => ios.ctx.createBuffer(1, 1, 44100);
    ios.gesture(() => api.resumeAudio());
    expect(await whenLoaded(() => asked.mock.calls.length)).toBe(1);
    expect(api.sounds['hurt:pig']?.takes, 'SETUP: a failed download filled the bank').toBeUndefined();
    for (let s = 0; s < 60 && !api.sounds['hurt:pig']?.takes; s++) { await advance(1000); await act(() => vi.dynamicImportSettled()); }
    expect(api.sounds['hurt:pig']?.takes, 'one failed download leaves the creatures dumb all session').toBeTruthy();
    expect(asked).toHaveBeenCalledTimes(3);
    await advance(120000);
    ios.gesture(() => api.resumeAudio());
    await advance(1000);
    expect(asked, 'the bank came, and is asked for again').toHaveBeenCalledTimes(3);
  });
});

describe('the first tap', () => {
  it('makes its own sound, and none of what the storm behind the title would have sounded while nobody pressed', async () => {
    ios = installIosDocument({ device: 'iphone' });
    render(createElement(SoundProvider, null, createElement(Probe)));
    expect(await whenLoaded(() => api.sounds.heartbeat), 'SETUP: the synth voices are not in').toBeTruthy();
    const made = vi.spyOn(ios.ctx, 'createBufferSource');
    for (let i = 0; i < 20; i++) { api.playSound('heartbeat'); await advance(4000); }
    expect(made).not.toHaveBeenCalled();
    ios.gesture(() => api.playSound('heartbeat'));
    expect(made).toHaveBeenCalledTimes(1);
  });
});

describe('a page nobody sees makes no sound', () => {
  async function inPlay() {
    const tracks = bootGame('iphone');
    act(() => ios.tap(screen.getByRole('button', { name: /start adventure/i })));
    await advance(2000);
    expect(playing(tracks), `SETUP: ${state(tracks)}`).toEqual(['day.mp3']);
    return tracks;
  }
  const leave = () => act(() => ios.setVisible(false));
  const comeBack = () => act(() => ios.setVisible(true));

  it('another tab, another app or a locked phone stops the music and everything else, and coming back brings both on', async () => {
    const tracks = await inPlay();
    leave();
    expect(playing(tracks), 'a track plays on in a hidden page').toEqual([]);
    expect(ios.ctx.state, 'the wind, the storm and every effect play on in a hidden page').toBe('suspended');
    expect(await clockMoves(ios.ctx)).toBe(false);
    comeBack();
    expect(playing(tracks), state(tracks)).toEqual(['day.mp3']);
    expect(await clockMoves(ios.ctx), 'the page came back without its sound').toBe(true);
    expect(ios.audible(track(tracks, 'day.mp3')), state(tracks)).toBeGreaterThan(0);
  });

  it('a call that came while the page was hidden does not keep it silent', async () => {
    const tracks = await inPlay();
    leave();
    ios.ctx.interrupt();
    comeBack();
    expect(await clockMoves(ios.ctx), 'the context stayed interrupted').toBe(true);
    expect(playing(tracks)).toEqual(['day.mp3']);
  });

  it('what changed meanwhile is what plays: one track, the hour\'s own; none when it was muted', async () => {
    const tracks = await inPlay();
    leave();
    act(() => useGameStore.setState({ isDay: false }));
    act(() => ios.gesture(() => api.resumeAudio())); // the world finished building behind another tab
    await advance(1000);
    expect(playing(tracks), 'dusk started a track in a hidden page').toEqual([]);
    expect(ios.ctx.state, 'the game woke its sound in a hidden page').toBe('suspended');
    comeBack();
    await advance(1000);
    expect(playing(tracks), state(tracks)).toEqual(['night.ogg']);
    leave();
    act(() => useGameStore.getState().setMasterMuted(true));
    comeBack();
    await advance(1000);
    expect(playing(tracks), state(tracks)).toEqual([]);
  });

  it('a heartbeat that ticked on in a hidden page is not saved up and struck all at once on the return', async () => {
    await inPlay();
    expect(await whenLoaded(() => api.sounds.heartbeat), 'SETUP: the synth voices are not in').toBeTruthy();
    const made = vi.spyOn(ios.ctx, 'createBufferSource');
    api.playSound('heartbeat');
    expect(made, 'SETUP: the heartbeat makes no source even in view').toHaveBeenCalledTimes(1);
    leave();
    for (let i = 0; i < 60; i++) api.playSound('heartbeat');
    ios.ctx.slow = 60_000; // iOS may leave it stopped until the next tap
    comeBack();
    for (let i = 0; i < 60; i++) { api.playSound('heartbeat'); await advance(500); }
    expect(made).toHaveBeenCalledTimes(1);
  });

  it('a page left again before its sound had come back stays silent; shown while it still wakes, it has the hour\'s music', async () => {
    const tracks = await inPlay();
    leave();
    ios.ctx.slow = 200;
    comeBack();
    await advance(50);
    leave();
    await advance(1000);
    expect(ios.ctx.state, 'the wind blows on in a page nobody sees').toBe('suspended');
    comeBack();
    act(() => useGameStore.setState({ isDay: false }));
    await advance(1500);
    expect(await clockMoves(ios.ctx)).toBe(true);
    expect(playing(tracks), state(tracks)).toEqual(['night.ogg']);
  });
});

describe('the soundtrack on a bad line', () => {
  it('a track whose download broke off plays again once the line is back', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const tracks = bootGame('iphone');
    act(() => ios.tap(screen.getByRole('button', { name: /start adventure/i })));
    await advance(2000);
    const day = track(tracks, 'day.mp3');
    expect(ios.audible(day), `SETUP: ${state(tracks)}`).toBeGreaterThan(0);
    act(() => day.breakOff());
    await advance(1000);
    expect(ios.audible(day), 'SETUP: the broken track still sounds').toBe(0);
    await advance(20000);
    expect(ios.audible(day), `the music is gone until a reload: ${state(tracks)}`).toBeGreaterThan(0);
    expect(playing(tracks)).toEqual(['day.mp3']);
    vi.restoreAllMocks();
  });

  it('a boss\'s music that is still on its way leaves the floor to what plays, and takes it when it sounds', async () => {
    const tracks = bootGame('iphone');
    act(() => ios.tap(screen.getByRole('button', { name: /start adventure/i })));
    await advance(2000);
    const [day, boss] = [track(tracks, 'day.mp3'), track(tracks, 'boss.mp3')];
    boss.late();
    act(() => useGameStore.setState({ dragonHere: true }));
    await advance(3000);
    expect(ios.audible(day), 'silence where the entrance should be').toBeGreaterThan(0.3);
    act(() => boss.sounds());
    await advance(2000);
    expect([ios.audible(day), ios.audible(boss) > 0.3]).toEqual([0, true]);
  });
});
