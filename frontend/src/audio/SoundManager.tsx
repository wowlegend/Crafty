import { createContext, useContext, useState, useEffect, useRef, type ReactNode } from 'react';
import { holdVoice, makeVoicesWhenIdle } from './voiceBank.ts';
import { createVoiceMaker } from './voiceMaker.ts';
import { glide } from './glide.ts';
import { steadyNoise } from './noise.ts';
import { createMasterBus } from './masterBus.ts';
import { fightLine } from './fightLine.ts';
import { weaponMoves } from '../game/weapons.ts';
import { BEAST_FORMS } from '../game/beasts.ts';
import { BEAST_ARM } from './bodies.ts';
import { setAudioBridge } from './audioBridge.ts';
import { firstBlow } from '../store/firstBlow.ts';
import { askAgain } from '../utils/askAgain.ts';
import { audioGain } from '../game/audioSettings.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { ambienceAt, gustAt, hears } from './biomeAmbience.ts';
import { shelter } from './shelter.ts';
import { playerPoint } from '../game/playerPoint.ts';
import { skyWeather } from '../render/skyWeather.ts';
import { subscribeEventSounds } from './soundEvents.ts';
import { canSound, installAudioRecovery, wakeContext } from './audioRecovery.ts';
import { tellSilentPad } from './padSilence.ts';
import { pickVoice, breakVoice, placeVoice, roomFor, type Bank } from './voicePick.ts';
import type { PlaySpatial, VoiceName } from './voiceNames.ts';
import { shown } from '../utils/turns.ts';

type Place = Parameters<PlaySpatial>[1];
type Make = Parameters<typeof holdVoice>[2];
interface Bus extends NonNullable<ReturnType<typeof createMasterBus>> { ctx: AudioContext }

const SoundContext = createContext<Sounds | null>(null);

// Voices a lazy chunk adds after boot (the night's, W3-A S1), kept so a bank built later holds them too, and the bank of
// the mounted provider, which takes one at once.
const addedVoices: Record<string, Make> = {};
let liveBank: { hold(name: string, make: Make): void; makeTheRest(): void } | null = null; // while a provider with a context is mounted
// The synth voices come right behind boot, not with it: nothing sounds before the page has been up a moment.
let synth: Readonly<Record<string, Make>> | null = null;
const synthLoad = import('./synthVoices.ts').then((m) => { synth = m.VOICES; }, () => { synth = {}; });

/**
 * Add `voices` ({ name: (ctx) => AudioBuffer }) to the sound bank, for playSound and the spatial voices. A name the bank
 * already holds, shipped or added, is refused, so no chunk can replace a voice. Returns the names it added.
 */
export function registerVoices(voices: Readonly<Record<string, Make>>) {
  const added: string[] = [];
  for (const [name, make] of Object.entries(voices)) {
    if (name in addedVoices || (synth && name in synth)) continue;
    addedVoices[name] = make;
    if (liveBank) liveBank.hold(name, make);
    added.push(name);
  }
  return added;
}

const resting = new Set<string>();
/** Voices heard at one place, with nobody there: they are not made ahead, and what was made of them is let go. */
export function restVoices(names: readonly string[]) {
  for (const name of names) {
    resting.add(name);
    if (name in addedVoices) liveBank?.hold(name, addedVoices[name]);
  }
}
/** Somebody comes there: they are made. */
export function wakeVoices(names: readonly string[]) {
  for (const name of names) resting.delete(name);
  liveBank?.makeTheRest();
}

/** What a component asks of the sound: its switches, the bank, and the way to play one voice. */
export interface Sounds {
  soundEnabled: boolean; setSoundEnabled(on: boolean): void;
  musicEnabled: boolean; setMusicEnabled(on: boolean): void;
  volume: number; setVolume(v: number): void;
  playSound(name: VoiceName, rate?: number): void;
  playBackgroundMusic(): void;
  resumeAudio(): void;
  audioContext: AudioContext | null;
  getMasterBus(): AudioNode | null;
  getMusicBus(): AudioNode | null;
  sounds: Bank;
}

export const useSounds = () => {
  const context = useContext(SoundContext);
  if (!context) {
    throw new Error('useSounds must be used within a SoundProvider');
  }
  return context;
};

// Opening the sound device holds the page, three quarters of a second on a machine that has to start it, so App has it wait
// for the title (openAfterMs). A press comes sooner: Safari opens sound only inside one.
const GESTURES = ['pointerdown', 'keydown'];

/** Between two looks at the air about the player, ms, and how long it takes to become what is seen, seconds. */
const WIND_EVERY_MS = 1000, WIND_GLIDES_S = 1.4;

/** `openAfterMs`: how long the sound device waits; 0 opens it as this mounts. */
export const SoundProvider = ({ children, openAfterMs = 0 }: { children?: ReactNode; openAfterMs?: number }) => {
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [musicEnabled, setMusicEnabled] = useState(true);
  const [volume, setVolume] = useState(0.5);
  // B8: the audio-init effect populates the audioContext + sounds REFS, but the context `value` below reads
  // `.current` at render time — a ref mutation does not re-render, so consumers (SpatialAudioController)
  // saw stale undefined/{} until an UNRELATED re-render (the first hostile spawn, via the music effect) —
  // "spatial audio dead until the first hostile spawns". Flip this once, at the end of the init effect, to
  // re-provide the value with the populated refs immediately.
  const [, setAudioReady] = useState(false);

  // Audio context for sound effects
  const audioContext = useRef<AudioContext | null>(null);
  const sounds = useRef<Bank>({});
  // SFX overhaul: cache for the single master bus + limiter (audio/masterBus.js). Stores { ctx, input }
  // so the bus is rebuilt if the AudioContext is ever swapped, rather than wiring voices into a dead bus.
  const masterBusRef = useRef<Bus | null>(null);
  const recordedFor = useRef<AudioContext | null>(null); // the context the recorded bank was asked for on
  const askVoicesAgain = useRef(0), askFightAgain = useRef(0);
  const fightFor = useRef<AudioContext | null>(null); // the context the fight's own sounds were opened on

  // M3 #3: the SFX master volume slider + the master mute -> the WebAudio master-bus input gain (effect below).
  const sfxVolume = useGameStore(state => state.sfxVolume);
  const masterMuted = useGameStore(state => state.masterMuted);

  const volumeRef = useRef(volume);
  volumeRef.current = volume;

  // The biome's wind: a looping noise voice whose filter and gain follow the ground the player stands on.
  const wind = useRef<{ source: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode; timer: number } | null>(null);

  const stopWind = () => {
    const w = wind.current;
    wind.current = null;
    if (!w || !audioContext.current) return;
    clearInterval(w.timer);
    try {
      const now = audioContext.current.currentTime;
      w.gain.gain.cancelScheduledValues(now);
      w.gain.gain.setValueAtTime(w.gain.gain.value, now);
      w.gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);
    } catch { /* it is cut off below all the same */ }
    setTimeout(() => {
      try { w.source.stop(); } catch { /* it never started */ }
      for (const node of [w.source, w.filter, w.gain]) node.disconnect();
    }, 1600);
  };

  const startWind = () => {
    const ctx = audioContext.current;
    if (!musicEnabled || !ctx) return;
    wakeContext(ctx);
    if (wind.current) return;
    try {
      const now = ctx.currentTime;
      const source = ctx.createBufferSource();
      source.buffer = steadyNoise(ctx, 2.0); source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass'; filter.frequency.setValueAtTime(900, now); filter.Q.setValueAtTime(0.7, now);
      const gain = ctx.createGain(); gain.gain.setValueAtTime(0, now);
      source.connect(filter); filter.connect(gain); gain.connect(getMasterBus() || ctx.destination);
      source.start(now);
      const timer = window.setInterval(() => {
        // The player's own eye: the store's playerPosition is rounded to whole metres (systems/PositionTracker.jsx), which is the
        // next column over once the player is past a block's middle.
        const { gameCamera, submerged } = useGameStore.getState();
        const pp = playerPoint(gameCamera?.position);
        if (!pp) return;
        const amb = ambienceAt(pp.x, pp.z, submerged, shelter), t = ctx.currentTime;
        const blows = amb.label === 'underwater' || amb.label === 'cave' ? 1 : gustAt(t, Math.max(skyWeather.storm, skyWeather.dust, skyWeather.snow));
        const air = masterBusRef.current?.air, hz = hears(submerged);
        if (air && Math.abs(air.frequency.value / hz - 1) > 0.1) glide(air.frequency, hz, t, 0.4); // one came into a land with a sea over it, or left it
        glide(filter.frequency, amb.cutoff, t, WIND_GLIDES_S);
        glide(gain.gain, amb.gain * blows * volumeRef.current, t, WIND_GLIDES_S);
      }, WIND_EVERY_MS);
      wind.current = { source, filter, gain, timer };
    } catch (e) {
      console.warn('Error starting the wind:', e);
    }
  };

  useEffect(() => {
    if (musicEnabled) {
      if (audioContext.current) startWind();
    } else {
      stopWind();
    }
  }, [musicEnabled]);

  // M3 #3: the SFX-volume slider drives the live master-bus input gain (the WebAudio mix point all SFX
  // route through). Applies whenever the slider changes; getMasterBus seeds a freshly-created bus too.
  useEffect(() => {
    const bus = masterBusRef.current?.input;
    if (bus && bus.gain) bus.gain.value = audioGain(sfxVolume, masterMuted);
  }, [sfxVolume, masterMuted]);

  // Under water every sound but the music, which stands beside the bus, comes through the water (audio/masterBus.js).
  // Listened for and not drawn from: this stands over the whole game, and a swimmer crosses the surface again and again.
  useEffect(() => useGameStore.subscribe(({ submerged }, was) => {
    const bus = masterBusRef.current;
    if (submerged !== was.submerged && bus?.air) glide(bus.air.frequency, hears(submerged), bus.ctx.currentTime, submerged ? 0.12 : 0.25);
  }), []);

  useEffect(() => () => { stopWind(); clearTimeout(askVoicesAgain.current); clearTimeout(askFightAgain.current); recordedFor.current = fightFor.current = null; }, []);

  useEffect(() => {
    if (openAfterMs === 0) return startAudio();
    let end: (() => void) | null = null;
    const begin = () => { waiting(); end = startAudio(); };
    const id = window.setTimeout(begin, openAfterMs);
    const waiting = () => { clearTimeout(id); for (const on of GESTURES) window.removeEventListener(on, begin, true); };
    for (const on of GESTURES) window.addEventListener(on, begin, true);
    return () => { waiting(); end?.(); };
  }, []);

  function startAudio() {
    try {
      audioContext.current = new (window.AudioContext || window.webkitAudioContext)();
    } catch (error) {
      console.warn('Web Audio API not supported:', error);
    }

    generateSounds();
    const ctx = audioContext.current;
    const voices = sounds.current;
    let stopMaking = () => {};
    const maker = ctx && typeof Worker === 'function' ? createVoiceMaker(ctx) : null;
    const makeTheRest = () => { stopMaking(); stopMaking = makeVoicesWhenIdle(voices, maker, (name) => resting.has(name)); };
    const bank = ctx ? { hold: (name: string, make: Make) => { holdVoice(voices, name, make, ctx); makeTheRest(); }, makeTheRest } : null;
    liveBank = bank;
    const holdSynth = () => {
      if (ctx) for (const [name, make] of Object.entries(synth ?? {})) holdVoice(voices, name, make, ctx);
      makeTheRest();
    };
    if (ctx && synth) holdSynth();
    else if (ctx) synthLoad.then(() => { if (liveBank === bank) holdSynth(); });
    // W4-T9b: publish the shared ctx + master-bus input so the WeatherSystem can route its storm bed
    // through the same limiter (null-safe: getMasterBus() returns null if the ctx failed to init).
    const world = getMasterBus(), bus = masterBusRef.current;
    setAudioBridge(audioContext.current, world, bus ? [bus.limiter, bus.music] : []);
    // B8: re-provide the context value now that audioContext.current + sounds.current are populated (refs
    // don't re-render) — so consumers get the real context immediately, not after the first hostile spawn.
    setAudioReady(true);
    // It stops while the page is hidden, and comes back after that or after the platform stopped it (iOS: a call, Siri).
    const uninstallRecovery = installAudioRecovery(() => audioContext.current);
    const endPadWatch = tellSilentPad(() => audioContext.current);
    return () => {
      uninstallRecovery?.();
      endPadWatch();
      stopMaking();
      maker?.stop();
      if (liveBank === bank) liveBank = null;
    };
  }

  // SFX overhaul Slice 2: lazily build ONE master bus + limiter on the shared ctx and route every voice
  // (music pad/arp + every SFX) through it, so the SUMMED mix is limited before the speakers instead of
  // each voice hitting destination directly (which let peaks sum + clip when many sounds fired at once).
  // Returns the bus's WORLD node (or null if there's no ctx -> callers fall back to destination so audio
  // is never silenced). Rebuilt if the ctx is swapped.
  const getMasterBus = () => {
    if (!audioContext.current) return null;
    if (!masterBusRef.current || masterBusRef.current.ctx !== audioContext.current) {
      const bus = createMasterBus(audioContext.current);
      masterBusRef.current = bus ? { ctx: audioContext.current, ...bus } : null;
      // M3 #3: a freshly-created bus picks up the current SFX-volume + master-mute setting immediately.
      if (masterBusRef.current?.input?.gain) {
        const st = useGameStore.getState();
        masterBusRef.current.input.gain.value = audioGain(st.sfxVolume, st.masterMuted);
      }
    }
    return masterBusRef.current ? masterBusRef.current.world : null;
  };
  /** Where the soundtrack goes (ui/MusicPlayer.jsx): past the limiter, through the gain a heavy blow dips. */
  const getMusicBus = () => { getMasterBus(); return masterBusRef.current?.music ?? null; };

  const generateSounds = () => {
    if (!audioContext.current) return;
    for (const [name, make] of Object.entries(addedVoices)) holdVoice(sounds.current, name, make, audioContext.current);
  };



  // THE ASPECT-VERB SFX COMMENTS THAT USED TO SIT HERE ARE GONE (2026-08-12).
  //
  // A header reading "NEW: Attack sound generation functions" stood above roughly thirty lines
  // describing eight voices — WILDHEART, VOIDHAND, HURL, SLAM, ANVIL, SOULBIND, the four ELEMANCER
  // elements — with ZERO functions between any of them. The voices had been extracted to the synth
  // modules; only their commentary stayed, so this file documented an API it no longer contained and a
  // reader looking for those generators found paragraphs promising them.

  const playSound = (soundName: VoiceName, playbackRate = 1, waited = false) => {
    const ctx = audioContext.current;
    const voice = soundEnabled && canSound(ctx) && (waited || roomFor(ctx, soundName)) ? pickVoice(sounds.current, soundName) : null;
    if (!voice || !ctx) return;
    if (voice.soon) { if (!waited) void voice.soon.then(() => playSound(soundName, playbackRate, true)); return; }

    try {
      const source = ctx.createBufferSource();
      const gainNode = ctx.createGain();

      source.buffer = voice.buffer;
      source.playbackRate.value = playbackRate * voice.rate;
      gainNode.gain.value = volume;

      source.connect(gainNode);
      gainNode.connect(getMasterBus() || ctx.destination);

      source.start();
    } catch (error) {
      console.warn('Error playing sound:', error);
    }
  };

  // The bus events that have a sound (audio/soundEvents.js): the level-up, the reward and the victory stings. Keyed on
  // the two states playSound reads, so the subscribed function always plays at the current setting.
  useEffect(() => subscribeEventSounds(playSound), [soundEnabled, volume]);

  // SFX overhaul Slice 3: resume the AudioContext on the entry gesture, INDEPENDENT of music. Browsers
  // suspend a fresh ctx until a user gesture; the music-start paths resume it but early-return when music
  // is off -- so without this a music-off player kept a suspended ctx and ALL SFX were silently dropped.
  // Idempotent (acts only on a context that is not running) -> safe to call on every gesture.
  const resumeAudio = () => {
    wakeContext(audioContext.current);
    primeRecordedVoices();
    openFight();
  };
  const wantsRecorded = () => !/[?&]sfx=synth(?:&|$)/.test(window.location.search);

  // The recorded bank comes after the first gesture and the world's first picture: its megabyte would share the line with that. `?sfx=synth`
  // keeps the synth voices, to hear one against the other. Without it no creature cries out, so it is asked for until it comes.
  const primeRecordedVoices = (wait = 5000) => {
    const ctx = audioContext.current;
    if (!ctx || recordedFor.current === ctx || !wantsRecorded()) return;
    recordedFor.current = ctx;
    shown().then(() => import('./recordedVoices.ts'))
      .then(async ({ loadRecordedVoices: load }) => {
        const takes = await load(ctx, sounds.current);
        if (takes > 0) void firstBlow().then(() => askAgain(async () => { if (!await load(ctx, sounds.current, { rest: true })) throw new Error('bankLater.bin did not come'); })).catch((e) => console.warn(e));
        return takes;
      })
      .catch(() => 0)
      .then((takes) => {
        if (takes > 0 || recordedFor.current !== ctx) return;
        askVoicesAgain.current = window.setTimeout(() => { recordedFor.current = null; primeRecordedVoices(Math.min(60000, wait * 2)); }, wait);
      });
  };

  // Asked for until it comes, as the other bank is: until then a fight sounds as it did before.
  const openFight = (wait = 5000) => {
    const ctx = audioContext.current;
    if (!ctx || fightFor.current === ctx || !wantsRecorded()) return;
    getMasterBus();
    if (!masterBusRef.current) return;
    const { input, world, music } = masterBusRef.current;
    fightFor.current = ctx;
    shown().then(() => import('./fightAudio.ts'))
      .then((m) => m.openFightAudio({ ctx, out: input, music: music.gain, world: world.gain }, {
        ear: () => useGameStore.getState().gameCamera?.position.toArray() ?? null,
        health: () => useGameStore.getState().maxHealth,
      }))
      .catch(() => {
        if (fightFor.current !== ctx) return;
        fightFor.current = null;
        clearTimeout(askFightAgain.current);
        askFightAgain.current = window.setTimeout(() => openFight(Math.min(60000, wait * 2)), wait);
      });
  };

  const playBackgroundMusic = () => {
    startWind();
  };

  const value: Sounds = {
    soundEnabled,
    setSoundEnabled,
    musicEnabled,
    setMusicEnabled,
    volume,
    setVolume,
    playSound,
    playBackgroundMusic,
    resumeAudio,
    audioContext: audioContext.current,
    getMasterBus,
    getMusicBus,
    sounds: sounds.current
  };

  return (
    <SoundContext.Provider value={value}>
      {children}
    </SoundContext.Provider>
  );
};

// A purse of coins lands over half a second: the run climbs, and two in one frame are one clink.
const coinRun = { at: -Infinity, n: 0 };
const COIN_GAP_MS = 35, COIN_RUN_MS = 450;

// The wisps of one kill, and of the next if it is soon, climb a scale that has no wrong note, and hold at its top.
const wispRun = { at: -Infinity, n: 0 };
const WISP_GAP_MS = 45, WISP_RUN_MS = 1100, SCALE = [0, 2, 4, 7, 9];
function wispStep(): number | null {
  const now = performance.now(), since = now - wispRun.at;
  if (since < WISP_GAP_MS) return null;
  wispRun.n = since < WISP_RUN_MS ? Math.min(wispRun.n + 1, 11) : 0;
  wispRun.at = now;
  return 2 ** (Math.floor(wispRun.n / 5) + SCALE[wispRun.n % 5] / 12);
}

// Sound effect hooks for different actions
export const useGameSounds = () => {
  const { playSound } = useSounds();
  const playCoin = () => {
    const now = performance.now(), since = now - coinRun.at;
    if (since < COIN_GAP_MS) return;
    coinRun.n = since < COIN_RUN_MS ? Math.min(coinRun.n + 1, 9) : 0;
    coinRun.at = now;
    playSound('coin', 2 ** (coinRun.n / 12));
  };
  const spatialTrigger = useGameStore(state => state.playSpatialSound);

  return {
    // `block` is the block's name or its engine id.
    playBlockPlace: (pos: Place | null | undefined, block: string | number) => {
      if (spatialTrigger && pos) spatialTrigger(placeVoice(block), pos);
      else playSound(placeVoice(block));
    },
    playBlockBreak: (pos: Place | null | undefined, block: string | number) => {
      if (spatialTrigger && pos) spatialTrigger(breakVoice(block), pos);
      else playSound(breakVoice(block));
    },
    playPickup: () => playSound('pickup'),
    playWisp: () => { const rate = wispStep(); if (rate) playSound('wisp', rate); }, // a wisp of experience breathed in
    playCraft: () => playSound('craft'),
    playHeartbeat: () => playSound('heartbeat'), // low-health danger pulse (HeartbeatAudio)
    playSiegeHorn: () => playSound('siegeHorn'), // day->night transition sting (DayNightAudio)
    playBloodHorn: () => playSound('bloodHorn'), // ... on the night of a blood moon (night/voices.js)
    playCoin, // a coin lands in the purse, each of a run a step higher than the last
    playDawnChime: () => playSound('dawnChime'), // night->day transition sting (DayNightAudio)
    // Combat sounds
    playSwing: (heavy?: boolean) => {
      const { equipment, beastFormActive, activeBeastForm: beast } = useGameStore.getState(), moves = weaponMoves(equipment?.weapon);
      const landsIn = heavy ? moves.heavy.landMs : moves.landMs;
      if (fightLine.hear && beastFormActive && beast) fightLine.hear.swing(BEAST_ARM[beast], 'light', null, BEAST_FORMS[beast].landMs || null);
      else if (fightLine.hear) fightLine.hear.swing(moves.style, heavy ? 'charged' : 'light', null, landsIn || null);
      else playSound(heavy ? 'swing:heavy' : 'swing', 0.93 + Math.random() * 0.14);
    },
    playHit: () => { if (!fightLine.hear) playSound('hit:flesh', 0.93 + Math.random() * 0.14); }, // the fight's own voices tell a wound from a blow (fightAudio.ts)
    playDefeat: () => playSound('defeat'),
    // UI foley (panel open/close) — subtle menu chrome responsiveness
    playUIOpen: () => playSound('uiOpen'),
    playUIClose: () => playSound('uiClose')
  };
};