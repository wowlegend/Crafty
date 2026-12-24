import { createContext, useContext, useState, useEffect, useRef, type ReactNode } from 'react';
import { holdVoice, makeVoicesWhenIdle } from './voiceBank.ts';
import { createVoiceMaker } from './voiceMaker.ts';
import { glide } from './glide.ts';
import { steadyNoise } from './noise.ts';
import { createMasterBus, AIR_HZ, UNDER_WATER_HZ } from './masterBus.ts';
import { fightLine } from './fightLine.ts';
import { weaponMoves } from '../game/weapons.ts';
import { setAudioBridge } from './audioBridge.ts';
import { audioGain } from '../game/audioSettings.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { ambienceAt } from './biomeAmbience.ts';
import { subscribeEventSounds } from './soundEvents.ts';
import { canSound, installAudioRecovery, wakeContext } from './audioRecovery.ts';
import { pickVoice, breakVoice, placeVoice, roomFor, type Bank } from './voicePick.ts';
import type { PlaySpatial, VoiceName } from './voiceNames.ts';
import { shown } from '../utils/turns.ts';

type Place = Parameters<PlaySpatial>[1];
type Make = Parameters<typeof holdVoice>[2];
interface Bus extends ReturnType<typeof createMasterBus> { ctx: AudioContext }

const SoundContext = createContext<Sounds | null>(null);

// Voices a lazy chunk adds after boot, kept so that a bank built later holds them too.
const addedVoices: Record<string, Make> = {};
let liveBank: { hold(name: string, make: Make): void; makeTheRest(): void } | null = null; // while a provider with a context is mounted
// They come right behind boot, not with it: nothing sounds before the page has been up a moment.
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

/** What a component asks of the sound: the bank, and the way to play one voice. */
export interface Sounds {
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

/** How loud a voice starts, before the sliders. */
export const VOICE_LEVEL = 0.5;
/** The wind's share of its noise: a murmur under the music. */
const WIND_LEVEL = 0.03;

/** `openAfterMs`: how long the sound device waits; 0 opens it as this mounts. */
export const SoundProvider = ({ children, openAfterMs = 0 }: { children?: ReactNode; openAfterMs?: number }) => {
  // Set once the context and the bank stand: they are refs, and whoever reads them from the context's value would go on with
  // what they were at the first draw.
  const [, setAudioReady] = useState(false);

  const audioContext = useRef<AudioContext | null>(null);
  const sounds = useRef<Bank>({});
  const masterBusRef = useRef<Bus | null>(null);
  const recordedFor = useRef<AudioContext | null>(null); // the context the recorded bank was asked for on
  const askVoicesAgain = useRef(0), askFightAgain = useRef(0);
  const fightFor = useRef<AudioContext | null>(null); // the context the fight's own sounds were opened on

  const sfxVolume = useGameStore(state => state.sfxVolume);
  const masterMuted = useGameStore(state => state.masterMuted);

  // The biome's wind: a looping noise voice whose filter and gain follow the ground the player stands on.
  const wind = useRef<{ source: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode; timer: number } | null>(null);

  const stopWind = () => {
    const w = wind.current;
    wind.current = null;
    if (!w) return;
    clearInterval(w.timer);
    w.source.stop();
  };

  const startWind = () => {
    const ctx = audioContext.current;
    if (!ctx) return;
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
        // The camera, as the footsteps read it: the store's playerPosition is rounded to whole metres.
        const { gameCamera, playerPosition } = useGameStore.getState();
        const pp = gameCamera?.position || playerPosition || { x: 0, z: 0 };
        const amb = ambienceAt(pp.x, pp.z);
        const t = ctx.currentTime;
        glide(filter.frequency, amb.cutoff, t, 2);
        glide(gain.gain, amb.gain * WIND_LEVEL, t, 2);
      }, 8000);
      wind.current = { source, filter, gain, timer };
    } catch (e) {
      console.warn('Error starting the wind:', e);
    }
  };

  useEffect(() => {
    if (masterBusRef.current) masterBusRef.current.input.gain.value = audioGain(sfxVolume, masterMuted);
  }, [sfxVolume, masterMuted]);

  // Under water every sound but the music, which stands beside the bus, comes through the water (audio/masterBus.ts).
  // Listened for and not drawn from: this stands over the whole game, and a swimmer crosses the surface again and again.
  useEffect(() => useGameStore.subscribe(({ submerged }, was) => {
    const bus = masterBusRef.current;
    if (submerged !== was.submerged && bus?.air) glide(bus.air.frequency, submerged ? UNDER_WATER_HZ : AIR_HZ, bus.ctx.currentTime, submerged ? 0.12 : 0.25);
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
    let ctx: AudioContext;
    try {
      ctx = audioContext.current = new AudioContext();
    } catch (error) { // a machine with no way to sound
      console.warn('No sound:', error);
      return () => {};
    }
    const voices = sounds.current;
    for (const [name, make] of Object.entries(addedVoices)) holdVoice(voices, name, make, ctx);
    let stopMaking = () => {};
    const maker = typeof Worker === 'function' ? createVoiceMaker(ctx) : null;
    const makeTheRest = () => { stopMaking(); stopMaking = makeVoicesWhenIdle(voices, maker, (name) => resting.has(name)); };
    const bank = { hold: (name: string, make: Make) => { holdVoice(voices, name, make, ctx); makeTheRest(); }, makeTheRest };
    liveBank = bank;
    const holdSynth = () => {
      for (const [name, make] of Object.entries(synth ?? {})) holdVoice(voices, name, make, ctx);
      makeTheRest();
    };
    if (synth) holdSynth();
    else synthLoad.then(() => { if (liveBank === bank) holdSynth(); });
    setAudioBridge(ctx, getMasterBus());
    setAudioReady(true);
    // It stops while the page is hidden, and comes back after that or after the platform stopped it (iOS: a call, Siri).
    const uninstallRecovery = installAudioRecovery(() => audioContext.current);
    return () => {
      uninstallRecovery();
      stopMaking();
      maker?.stop();
      if (liveBank === bank) liveBank = null;
    };
  }

  /** Where every sound but the fight's and the music goes in. Null while there is no sound at all. */
  const getMasterBus = () => {
    const ctx = audioContext.current;
    if (!ctx) return null;
    if (masterBusRef.current?.ctx !== ctx) {
      masterBusRef.current = { ctx, ...createMasterBus(ctx) };
      const st = useGameStore.getState();
      masterBusRef.current.input.gain.value = audioGain(st.sfxVolume, st.masterMuted);
    }
    return masterBusRef.current.world;
  };
  /** Where the soundtrack goes (ui/MusicPlayer.tsx): past the limiter, through the gain a heavy blow dips. */
  const getMusicBus = () => { getMasterBus(); return masterBusRef.current?.music ?? null; };

  const playSound = (soundName: VoiceName, playbackRate = 1, waited = false) => {
    const ctx = audioContext.current;
    const voice = canSound(ctx) && (waited || roomFor(ctx, soundName)) ? pickVoice(sounds.current, soundName) : null;
    if (!voice || !ctx) return;
    if (voice.soon) { if (!waited) void voice.soon.then(() => playSound(soundName, playbackRate, true)); return; }

    try {
      const source = ctx.createBufferSource();
      const gainNode = ctx.createGain();

      source.buffer = voice.buffer;
      source.playbackRate.value = playbackRate * voice.rate;
      gainNode.gain.value = VOICE_LEVEL;

      source.connect(gainNode);
      gainNode.connect(getMasterBus() || ctx.destination);

      source.start();
    } catch (error) {
      console.warn('Error playing sound:', error);
    }
  };

  // The bus events that have a sound: the level-up, the reward and the victory stings.
  useEffect(() => subscribeEventSounds(playSound), []);

  // On a gesture: a fresh context is suspended until one. Harmless on every one after.
  const resumeAudio = () => {
    wakeContext(audioContext.current);
    primeRecordedVoices();
    openFight();
  };

  // The recorded bank comes after the first gesture and the world's first picture: its megabyte would share the line with that.
  // Without it nobody cries out and all else sounds plain, so it is asked for until it comes.
  const primeRecordedVoices = (wait = 5000) => {
    const ctx = audioContext.current;
    if (!ctx || recordedFor.current === ctx) return;
    recordedFor.current = ctx;
    shown().then(() => import('./recordedVoices.ts'))
      .then((m) => m.loadRecordedVoices(ctx, sounds.current))
      .catch(() => 0)
      .then((takes) => {
        if (takes > 0 || recordedFor.current !== ctx) return;
        askVoicesAgain.current = window.setTimeout(() => { recordedFor.current = null; primeRecordedVoices(Math.min(60000, wait * 2)); }, wait);
      });
  };

  // Asked for until it comes, as the other bank is: until then a fight has the plainer sounds of that one.
  const openFight = (wait = 5000) => {
    const ctx = audioContext.current;
    if (!ctx || fightFor.current === ctx) return;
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

  const value: Sounds = {
    playSound,
    playBackgroundMusic: startWind,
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
    playBloodHorn: () => playSound('bloodHorn'), // ... on the night of a blood moon (night/voices.ts)
    playCoin, // a coin lands in the purse, each of a run a step higher than the last
    playDawnChime: () => playSound('dawnChime'), // night->day transition sting (DayNightAudio)
    // Combat sounds
    playSwing: (heavy?: boolean) => {
      const moves = weaponMoves(useGameStore.getState().equipment?.weapon);
      const landsIn = heavy ? moves.heavy.landMs : moves.landMs;
      if (fightLine.hear) fightLine.hear.swing(moves.style, heavy ? 'charged' : 'light', null, landsIn || null);
      else playSound(heavy ? 'swing:heavy' : 'swing', 0.93 + Math.random() * 0.14);
    },
    playHit: () => playSound('hit:flesh', 0.93 + Math.random() * 0.14),
    playDefeat: () => playSound('defeat'),
    // UI foley (panel open/close) — subtle menu chrome responsiveness
    playUIOpen: () => playSound('uiOpen'),
    playUIClose: () => playSound('uiClose')
  };
};