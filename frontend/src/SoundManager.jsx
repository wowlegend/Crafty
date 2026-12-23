import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { VOICES, makeNoise } from './audio/synthVoices';
import { holdVoice, makeVoicesWhenIdle } from './audio/voiceBank';
import { createMasterBus } from './audio/masterBus';
import { setAudioBridge } from './audio/audioBridge';
import { audioGain } from './game/audioSettings';
import { DAY_CHORDS, NIGHT_CHORDS, BOSS_CHORDS, arpeggiatorBpm } from './audio/musicTheory';
import { useGameStore } from './store/useGameStore';
import { ambienceAt } from './audio/biomeAmbience.js';
import { subscribeEventSounds } from './audio/soundEvents.js';
import { installAudioRecovery, wakeContext } from './audio/audioRecovery.js';
import { pickVoice, breakVoice, placeVoice } from './audio/voicePick.js';
import { isCaptureMode } from './devtest/captureMode';

// Procedural music gain. 0 = the synthPad chords + arpeggiator are MUTED (Kevin disliked the procedural
// music) in favour of the ElevenLabs tracks played by ui/MusicPlayer.jsx. The biome-ambience wind bed is a
// SEPARATE node (windBedRef) and is unaffected. Set to 1 to restore the procedural music.
const PROC_MUSIC_GAIN = 0;

const SoundContext = createContext();

// Voices a lazy chunk adds after boot (the night's, W3-A S1), kept so a bank built later holds them too, and the bank of
// the mounted provider, which takes one at once.
const addedVoices = {};
let liveBank = null; // { hold } while a provider with a context is mounted

/**
 * Add `voices` ({ name: (ctx) => AudioBuffer }) to the sound bank, for playSound and the spatial voices. A name the bank
 * already holds, shipped or added, is refused, so no chunk can replace a voice. Returns the names it added.
 */
export function registerVoices(voices) {
  const added = [];
  for (const [name, make] of Object.entries(voices)) {
    if (name in VOICES || name in addedVoices) continue;
    addedVoices[name] = make;
    if (liveBank) liveBank.hold(name, make);
    added.push(name);
  }
  return added;
}

export const useSounds = () => {
  const context = useContext(SoundContext);
  if (!context) {
    throw new Error('useSounds must be used within a SoundProvider');
  }
  return context;
};

export const SoundProvider = ({ children }) => {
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
  const audioContext = useRef(null);
  const sounds = useRef({});
  // SFX overhaul: cache for the single master bus + limiter (audio/masterBus.js). Stores { ctx, input }
  // so the bus is rebuilt if the AudioContext is ever swapped, rather than wiring voices into a dead bus.
  const masterBusRef = useRef(null);
  const recordedFor = useRef(null); // the context the recorded bank was asked for on

  // Subscribe reactively to hostile counts and boss state for dynamic soundtrack scaling
  const activeHostiles = useGameStore(state => state.activeHostilesCount) || 0;
  const bossActive = useGameStore(state => state.bossActive) || false;
  // M3 #3: the SFX master volume slider + the master mute -> the WebAudio master-bus input gain (effect below).
  const sfxVolume = useGameStore(state => state.sfxVolume ?? 1);
  const masterMuted = useGameStore(state => state.masterMuted || false);

  const arpeggiatorRef = useRef({
    timer: null,
    nextNoteTime: 0.0,
    noteIndex: 0,
    masterGain: null,
    active: false,
    fadeTimer: null
  });

  const synthPadRef = useRef({
    oscillators: [],
    filter: null,
    lfo: null,
    lfoGain: null,
    masterGain: null,
    active: false,
    timer: null
  });

  // Biome-ambient wind bed: a looping noise voice whose filter/gain track the player's biome
  // (ambienceAt at the camera: the column the player stands in -> biomeAmbience). Lives + dies with the synthPad.
  const windBedRef = useRef({ source: null, filter: null, gain: null, active: false });

  const stopSynthPad = () => {
    const pad = synthPadRef.current;
    if (!pad.active || !audioContext.current) return;

    try {
      const now = audioContext.current.currentTime;
      if (pad.masterGain) {
        pad.masterGain.gain.cancelScheduledValues(now);
        pad.masterGain.gain.setValueAtTime(pad.masterGain.gain.value, now);
        pad.masterGain.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
      }

      // Fade the biome-ambient wind bed out with the pad (disconnected in the setTimeout below).
      const wb = windBedRef.current;
      if (wb.active && wb.gain) {
        wb.gain.gain.cancelScheduledValues(now);
        wb.gain.gain.setValueAtTime(wb.gain.gain.value, now);
        wb.gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);
      }

      if (pad.timer) {
        clearInterval(pad.timer);
        pad.timer = null;
      }

      // CAPTURE THE NODES NOW, not in 1600ms. Everything below this block nulls pad.filter, pad.lfoGain
      // and pad.masterGain synchronously, so the deferred callback used to read `pad.lfoGain.disconnect()`
      // and `pad.filter.disconnect()` off fields that had been null for a second and a half: both threw
      // TypeError straight into an empty catch, and those two nodes were NEVER disconnected. masterGain
      // was already captured this way, which is the tell -- one node was handled correctly and its two
      // neighbours were not. A leaked filter and LFO gain per pad stop is a slow audio-graph leak that
      // nothing reports, because the catch that hides it is the same catch that would have shown it.
      const oscsToStop = [...pad.oscillators, pad.lfo].filter(Boolean);
      const nodesToDisconnect = [pad.lfoGain, pad.filter, pad.masterGain].filter(Boolean);
      const wbSource = wb.source;
      const wbNodes = [wb.filter, wb.gain].filter(Boolean);

      setTimeout(() => {
        oscsToStop.forEach(osc => {
          try { osc.stop(); } catch {}
          try { osc.disconnect(); } catch {}
        });
        nodesToDisconnect.forEach(node => { try { node.disconnect(); } catch {} });
        try { if (wbSource) { wbSource.stop(); wbSource.disconnect(); } } catch {}
        wbNodes.forEach(node => { try { node.disconnect(); } catch {} });
      }, 1600);
    } catch (e) {
      console.warn('Error stopping synth pad:', e);
    }

    pad.oscillators = [];
    pad.filter = null;
    pad.lfo = null;
    pad.lfoGain = null;
    pad.masterGain = null;
    pad.active = false;
    windBedRef.current = { source: null, filter: null, gain: null, active: false };
  };

  const startSynthPad = () => {
    if (!musicEnabled || !audioContext.current) return;

    wakeContext(audioContext.current);

    const pad = synthPadRef.current;
    if (pad.active) return;

    try {
      const now = audioContext.current.currentTime;

      // 1. Create nodes
      pad.masterGain = audioContext.current.createGain();
      pad.masterGain.gain.setValueAtTime(0, now);
      pad.masterGain.gain.linearRampToValueAtTime(0.22 * volume * PROC_MUSIC_GAIN, now + 2.0);

      pad.filter = audioContext.current.createBiquadFilter();
      pad.filter.type = 'lowpass';
      pad.filter.frequency.setValueAtTime(750, now);
      pad.filter.Q.setValueAtTime(5.0, now);

      pad.lfo = audioContext.current.createOscillator();
      pad.lfo.type = 'sine';
      pad.lfo.frequency.setValueAtTime(0.08, now);

      pad.lfoGain = audioContext.current.createGain();
      pad.lfoGain.gain.setValueAtTime(320, now);

      // 2. Connect LFO to Filter
      pad.lfo.connect(pad.lfoGain);
      pad.lfoGain.connect(pad.filter.frequency);

      // 3. Create 4 voice oscillators referencing global mood chords
      const isBoss = useGameStore.getState().bossActive;
      const isDay = useGameStore.getState().isDay;
      const currentProg = isBoss ? BOSS_CHORDS : (isDay ? DAY_CHORDS : NIGHT_CHORDS);
      const startingChord = currentProg[0];

      for (let i = 0; i < 4; i++) {
        const osc = audioContext.current.createOscillator();
        osc.type = (i % 2 === 0) ? 'triangle' : 'sawtooth';
        osc.frequency.setValueAtTime(startingChord[i], now);

        const vGain = audioContext.current.createGain();
        const baseVolume = (osc.type === 'sawtooth') ? 0.06 : 0.12;
        vGain.gain.setValueAtTime(baseVolume, now);

        osc.connect(vGain);
        vGain.connect(pad.filter);

        pad.oscillators.push(osc);
      }

      pad.filter.connect(pad.masterGain);
      pad.masterGain.connect(getMasterBus() || audioContext.current.destination);

      pad.lfo.start(now);
      pad.oscillators.forEach(osc => osc.start(now));
      pad.active = true;

      // Biome-ambient wind bed: a looping noise voice; its filter/gain track the player's biome
      // (ramped in the step loop below). A subtle under-layer beneath the music.
      const wb = windBedRef.current;
      const noiseBuf = makeNoise(audioContext.current, 2.0);
      wb.source = audioContext.current.createBufferSource();
      wb.source.buffer = noiseBuf; wb.source.loop = true;
      wb.filter = audioContext.current.createBiquadFilter();
      wb.filter.type = 'bandpass'; wb.filter.frequency.setValueAtTime(900, now); wb.filter.Q.setValueAtTime(0.7, now);
      wb.gain = audioContext.current.createGain(); wb.gain.gain.setValueAtTime(0, now);
      wb.source.connect(wb.filter); wb.filter.connect(wb.gain); wb.gain.connect(getMasterBus() || audioContext.current.destination);
      wb.source.start(now); wb.active = true;

      // 4. Step-Scheduler loop
      let step = 0;
      pad.timer = setInterval(() => {
        if (!audioContext.current) return;
        step++;

        const freshState = useGameStore.getState();
        const loopBoss = freshState.bossActive;
        const loopDay = freshState.isDay;
        const prog = loopBoss ? BOSS_CHORDS : (loopDay ? DAY_CHORDS : NIGHT_CHORDS);
        const nextChord = prog[step % prog.length];
        
        const changeTime = audioContext.current.currentTime;
        nextChord.forEach((freq, idx) => {
          if (pad.oscillators[idx]) {
            pad.oscillators[idx].frequency.cancelScheduledValues(changeTime);
            pad.oscillators[idx].frequency.setValueAtTime(pad.oscillators[idx].frequency.value, changeTime);
            pad.oscillators[idx].frequency.exponentialRampToValueAtTime(freq, changeTime + 3.5);
          }
        });

        // Biome-ambient: ramp the wind bed toward the player's current-biome character.
        const wb2 = windBedRef.current;
        if (wb2.active && wb2.filter) {
          // The camera, as the footsteps read it: the store's playerPosition is rounded to whole metres
          // (systems/PositionTracker.jsx), which is the next column over once the player is past a block's middle.
          const pp = freshState.gameCamera?.position || freshState.playerPosition || { x: 0, z: 0 };
          const amb = ambienceAt(pp.x, pp.z);
          wb2.filter.frequency.linearRampToValueAtTime(amb.cutoff, changeTime + 2.0);
          wb2.gain.gain.linearRampToValueAtTime(amb.gain * volume, changeTime + 2.0);
        }
      }, 8000);

    } catch (e) {
      console.warn('Error starting synth pad:', e);
    }
  };

  useEffect(() => {
    if (musicEnabled) {
      if (audioContext.current) startSynthPad();
    } else {
      stopSynthPad();
    }
  }, [musicEnabled]);

  // M3 #3: the SFX-volume slider drives the live master-bus input gain (the WebAudio mix point all SFX
  // route through). Applies whenever the slider changes; getMasterBus seeds a freshly-created bus too.
  useEffect(() => {
    const bus = masterBusRef.current?.input;
    if (bus && bus.gain) bus.gain.value = audioGain(sfxVolume, masterMuted);
  }, [sfxVolume, masterMuted]);

  useEffect(() => {
    if (synthPadRef.current.masterGain && synthPadRef.current.active && audioContext.current) {
      const now = audioContext.current.currentTime;
      synthPadRef.current.masterGain.gain.cancelScheduledValues(now);
      synthPadRef.current.masterGain.gain.setValueAtTime(synthPadRef.current.masterGain.gain.value, now);
      synthPadRef.current.masterGain.gain.linearRampToValueAtTime(0.22 * volume * PROC_MUSIC_GAIN, now + 0.5);
    }
  }, [volume]);

  const getArpeggiatorBpm = () => {
    const s = useGameStore.getState();
    return arpeggiatorBpm(s.bossActive, s.activeHostilesCount || 0);
  };

  const stopArpeggiator = () => {
    const arp = arpeggiatorRef.current;
    if (!arp.active) return;
    
    if (arp.timer) {
      clearInterval(arp.timer);
      arp.timer = null;
    }
    
    if (arp.masterGain && audioContext.current) {
      try {
        const now = audioContext.current.currentTime;
        arp.masterGain.gain.cancelScheduledValues(now);
        arp.masterGain.gain.setValueAtTime(arp.masterGain.gain.value, now);
        arp.masterGain.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
      } catch {}
      // disconnect + null after the fade so the gain node doesn't leak on the master bus on
      // stop/unmount (review #13); next startArpeggiator recreates it (mirrors stopSynthPad).
      const gainToDisconnect = arp.masterGain;
      setTimeout(() => { try { gainToDisconnect.disconnect(); } catch {} }, 1100);
      arp.masterGain = null;
    }

    arp.active = false;
  };

  const startArpeggiator = () => {
    if (!musicEnabled || !audioContext.current) return;

    wakeContext(audioContext.current);

    const arp = arpeggiatorRef.current;
    if (arp.active) return;

    try {
      const now = audioContext.current.currentTime;
      if (!arp.masterGain) {
        arp.masterGain = audioContext.current.createGain();
        arp.masterGain.connect(getMasterBus() || audioContext.current.destination);
      }
      arp.masterGain.gain.cancelScheduledValues(now);
      arp.masterGain.gain.setValueAtTime(0, now);
      arp.masterGain.gain.linearRampToValueAtTime(0.75 * volume * PROC_MUSIC_GAIN, now + 1.2);

      arp.nextNoteTime = now + 0.05;
      arp.noteIndex = 0;
      arp.active = true;

      // Ahead-of-time scheduler tick loop (checks note queue every 25ms)
      arp.timer = setInterval(() => {
        if (!audioContext.current || !arp.active) return;

        const currentBpm = getArpeggiatorBpm();
        const secondsPerBeat = 60.0 / currentBpm;
        const stepDuration = secondsPerBeat / 4; // 16th notes progression

        const scheduleAheadTime = 0.1; // schedule 100ms in advance
        const ctxTime = audioContext.current.currentTime;

        while (arp.nextNoteTime < ctxTime + scheduleAheadTime) {
          const playTime = arp.nextNoteTime;
          
          const isBoss = useGameStore.getState().bossActive;
          const isDay = useGameStore.getState().isDay;
          const currentProg = isBoss ? BOSS_CHORDS : (isDay ? DAY_CHORDS : NIGHT_CHORDS);
          
          // Rotate chord divisions every 16 steps
          const chordIndex = Math.floor(arp.noteIndex / 16) % currentProg.length;
          const chord = currentProg[chordIndex] || currentProg[0];
          
          // Evolving 16th pluck patterns representing dynamic danger
          const pattern = [0, 2, 1, 3, 2, 1, 3, 1];
          const noteFreq = chord[pattern[arp.noteIndex % pattern.length]];

          // Tri-oscillator synthesised plucked timbre
          const osc = audioContext.current.createOscillator();
          const noteGain = audioContext.current.createGain();
          const filter = audioContext.current.createBiquadFilter();

          osc.type = 'triangle';
          osc.frequency.setValueAtTime(noteFreq, playTime);

          noteGain.gain.setValueAtTime(0, playTime);
          noteGain.gain.linearRampToValueAtTime(0.24, playTime + 0.005);
          noteGain.gain.exponentialRampToValueAtTime(0.001, playTime + 0.16);

          filter.type = 'bandpass';
          filter.frequency.setValueAtTime(900 + (Math.sin(arp.noteIndex * 0.5) * 200), playTime);
          filter.frequency.exponentialRampToValueAtTime(280, playTime + 0.14);
          filter.Q.setValueAtTime(4.0, playTime);

          osc.connect(filter);
          filter.connect(noteGain);
          noteGain.connect(arp.masterGain);

          osc.start(playTime);
          osc.stop(playTime + 0.28);

          const cachedOsc = osc;
          const cachedFilter = filter;
          const cachedGain = noteGain;
          setTimeout(() => {
            try {
              cachedOsc.disconnect();
              cachedFilter.disconnect();
              cachedGain.disconnect();
            } catch {}
          }, 400);

          arp.nextNoteTime += stepDuration;
          arp.noteIndex = (arp.noteIndex + 1) % 64;
        }
      }, 25);
    } catch(e) {
      console.warn('Error starting arpeggiator:', e);
    }
  };

  // Dynamic arpeggiator scaling hook reacting to hostile tally
  useEffect(() => {
    if (!audioContext.current) return;

    if (musicEnabled && (activeHostiles > 0 || bossActive)) {
      if (arpeggiatorRef.current.fadeTimer) {
        clearTimeout(arpeggiatorRef.current.fadeTimer);
        arpeggiatorRef.current.fadeTimer = null;
      }
      
      if (!arpeggiatorRef.current.active) {
        startArpeggiator();
      } else {
        try {
          const now = audioContext.current.currentTime;
          arpeggiatorRef.current.masterGain.gain.cancelScheduledValues(now);
          arpeggiatorRef.current.masterGain.gain.setValueAtTime(arpeggiatorRef.current.masterGain.gain.value, now);
          arpeggiatorRef.current.masterGain.gain.linearRampToValueAtTime(0.75 * volume * PROC_MUSIC_GAIN, now + 0.5);
        } catch {}
      }
    } else {
      if (arpeggiatorRef.current.active && arpeggiatorRef.current.masterGain) {
        try {
          const now = audioContext.current.currentTime;
          arpeggiatorRef.current.masterGain.gain.cancelScheduledValues(now);
          arpeggiatorRef.current.masterGain.gain.setValueAtTime(arpeggiatorRef.current.masterGain.gain.value, now);
          arpeggiatorRef.current.masterGain.gain.linearRampToValueAtTime(0.0, now + 1.8);
          
          if (arpeggiatorRef.current.fadeTimer) {
            clearTimeout(arpeggiatorRef.current.fadeTimer);
          }
          
          arpeggiatorRef.current.fadeTimer = setTimeout(() => {
            stopArpeggiator();
          }, 2000);
        } catch {
          stopArpeggiator();
        }
      }
    }
  }, [activeHostiles, bossActive, musicEnabled, volume]);

  useEffect(() => {
    return () => {
      stopSynthPad();
      stopArpeggiator();
      if (arpeggiatorRef.current.fadeTimer) clearTimeout(arpeggiatorRef.current.fadeTimer);
    };
  }, []);

  useEffect(() => {
    // Initialize Web Audio API
    try {
      audioContext.current = new (window.AudioContext || window.webkitAudioContext)();
    } catch (error) {
      console.warn('Web Audio API not supported:', error);
    }

    generateSounds();
    const ctx = audioContext.current;
    const voices = sounds.current;
    let stopMaking = ctx ? makeVoicesWhenIdle(voices) : () => {};
    const bank = ctx ? {
      hold: (name, make) => {
        holdVoice(voices, name, make, ctx);
        stopMaking();
        stopMaking = makeVoicesWhenIdle(voices);
      },
    } : null;
    liveBank = bank;
    // W4-T9b: publish the shared ctx + master-bus input so the WeatherSystem can route its storm bed
    // through the same limiter (null-safe: getMasterBus() returns null if the ctx failed to init).
    setAudioBridge(audioContext.current, getMasterBus());
    // B8: re-provide the context value now that audioContext.current + sounds.current are populated (refs
    // don't re-render) — so consumers get the real context immediately, not after the first hostile spawn.
    setAudioReady(true);
    // A context the platform stopped (iOS: an app switch, a call, Siri) comes back on the next gesture or page return.
    const uninstallRecovery = installAudioRecovery(() => audioContext.current);
    return () => {
      uninstallRecovery?.();
      stopMaking();
      if (liveBank === bank) liveBank = null;
    };
  }, []);

  // SFX overhaul Slice 2: lazily build ONE master bus + limiter on the shared ctx and route every voice
  // (music pad/arp + every SFX) through it, so the SUMMED mix is limited before the speakers instead of
  // each voice hitting destination directly (which let peaks sum + clip when many sounds fired at once).
  // Returns the bus INPUT node (or null if there's no ctx -> callers fall back to destination so audio
  // is never silenced). Rebuilt if the ctx is swapped.
  const getMasterBus = () => {
    if (!audioContext.current) return null;
    if (!masterBusRef.current || masterBusRef.current.ctx !== audioContext.current) {
      const bus = createMasterBus(audioContext.current);
      masterBusRef.current = bus ? { ctx: audioContext.current, input: bus.input } : null;
      // M3 #3: a freshly-created bus picks up the current SFX-volume + master-mute setting immediately.
      if (masterBusRef.current?.input?.gain) {
        const st = useGameStore.getState();
        masterBusRef.current.input.gain.value = audioGain(st.sfxVolume ?? 1, st.masterMuted || false);
      }
    }
    return masterBusRef.current ? masterBusRef.current.input : null;
  };

  const generateSounds = () => {
    if (!audioContext.current) return;
    // S3-M1: the voice bank lives in audio/synthVoices.js — one registry, one loop — with any a chunk has added.
    for (const [name, make] of [...Object.entries(VOICES), ...Object.entries(addedVoices)]) {
      holdVoice(sounds.current, name, make, audioContext.current);
    }
  };



  // THE ASPECT-VERB SFX COMMENTS THAT USED TO SIT HERE ARE GONE (2026-08-12).
  //
  // A header reading "NEW: Attack sound generation functions" stood above roughly thirty lines
  // describing eight voices — WILDHEART, VOIDHAND, HURL, SLAM, ANVIL, SOULBIND, the four ELEMANCER
  // elements — with ZERO functions between any of them. The voices had been extracted to the synth
  // modules; only their commentary stayed, so this file documented an API it no longer contained and a
  // reader looking for those generators found paragraphs promising them.

  const playSound = (soundName, playbackRate = 1) => {
    const voice = soundEnabled && audioContext.current ? pickVoice(sounds.current, soundName) : null;
    if (!voice) return;

    try {
      const source = audioContext.current.createBufferSource();
      const gainNode = audioContext.current.createGain();

      source.buffer = voice.buffer;
      source.playbackRate.value = playbackRate * voice.rate;
      gainNode.gain.value = volume;

      source.connect(gainNode);
      gainNode.connect(getMasterBus() || audioContext.current.destination);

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
  // Idempotent (acts only on a context that is not running) -> safe to call on every gesture; capture-safe (no ctx
  // in capture -> no-op).
  const resumeAudio = () => {
    wakeContext(audioContext.current);
    primeRecordedVoices();
  };

  // The recorded bank comes with the first gesture, so boot and the title carry none of its half megabyte. `?sfx=synth`
  // keeps the synth voices, to hear one against the other.
  const primeRecordedVoices = () => {
    const ctx = audioContext.current;
    if (!ctx || recordedFor.current === ctx || isCaptureMode() || /[?&]sfx=synth(?:&|$)/.test(window.location.search)) return;
    recordedFor.current = ctx;
    import('./audio/recordedVoices.js')
      .then((m) => m.loadRecordedVoices(ctx, sounds.current))
      .catch(() => { /* the synth voices play on */ });
  };

  const playBackgroundMusic = () => {
    startSynthPad();
  };

  const value = {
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
    sounds: sounds.current
  };

  return (
    <SoundContext.Provider value={value}>
      {children}
    </SoundContext.Provider>
  );
};

// Sound effect hooks for different actions
export const useGameSounds = () => {
  const { playSound } = useSounds();
  const spatialTrigger = useGameStore(state => state.playSpatialSound);

  return {
    // `block` is the block's name or its engine id.
    playBlockPlace: (pos, block) => {
      if (spatialTrigger && pos) spatialTrigger(placeVoice(block), pos);
      else playSound(placeVoice(block));
    },
    playBlockBreak: (pos, block) => {
      if (spatialTrigger && pos) spatialTrigger(breakVoice(block), pos);
      else playSound(breakVoice(block));
    },
    playPickup: () => playSound('pickup'),
    playCraft: () => playSound('craft'),
    playHeartbeat: () => playSound('heartbeat'), // low-health danger pulse (HeartbeatAudio)
    playSiegeHorn: () => playSound('siegeHorn'), // day->night transition sting (DayNightAudio)
    playDawnChime: () => playSound('dawnChime'), // night->day transition sting (DayNightAudio)
    // Combat sounds
    playSwing: (heavy) => playSound(heavy ? 'swing:heavy' : 'swing', 0.93 + Math.random() * 0.14),
    playHit: () => playSound('hit:flesh', 0.93 + Math.random() * 0.14),
    playDefeat: () => playSound('defeat'),
    // Enhanced magic sounds
    playMagicCast: () => playSound('magicCast', 0.9 + Math.random() * 0.2),
    playMagicHit: () => playSound('magicHit', 0.8 + Math.random() * 0.4),
    playMagicExplosion: () => playSound('magicExplosion', 0.9 + Math.random() * 0.2),
    // UI foley (panel open/close) — subtle menu chrome responsiveness
    playUIOpen: () => playSound('uiOpen'),
    playUIClose: () => playSound('uiClose')
  };
};