import { useEffect, useRef } from 'react';
import { useGameStore } from '../store/useGameStore.jsx';
import type { GameState } from '../store/gameState.ts';
import { useShallow } from 'zustand/react/shallow';
import { useSounds } from '../audio/SoundManager.jsx';
import { onPageAway, onUserGesture, pageHidden } from '../audio/audioRecovery.ts';
import { glide } from '../audio/glide.ts';
import { AHEAD_M, MUSIC, musicAhead, musicScene, type Track } from '../audio/musicScene.ts';
import { GameMethods } from '../GameMethods.ts';
import { blightHeartSite } from '../world/blightHeart.ts';

// The background music: audio/musicScene.js says which track and how loud, and this crossfades between them.
// musicEnabled-gated; renders nothing.
const VOL = 0.4;
// The crossfade's slope, in level per second: a step of 0.04 every 60 ms.
const FADE_PER_SEC = 0.04 / 0.06;
// Fetched ahead: the hour's own and the fight, which cannot wait for a download. The rest as the player comes near what they are for.
const AHEAD: readonly Track[] = ['day', 'night', 'fight'], LOOK_AHEAD_MS = 4000;
/** So long after the world stands: on a first visit the line is busy with its houses and people until then. */
const AHEAD_MS = 15_000;
/** Eight milliseconds of silence: what a track plays to be allowed to play. */
const SILENCE = `data:audio/wav;base64,UklGRmQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YUAAAA${'CAgI'.repeat(21)}CA`;

/** A track and the gain it sounds through: `target` is where the gain is going, `primed` once a gesture has played it. */
interface Playing { el: HTMLAudioElement; source: MediaElementAudioSourceNode; gain: GainNode; target: number; primed: boolean }

// A refusal is the autoplay policy, which the next gesture answers; anything else is a track that cannot play.
const onPlayError = (e: unknown) => {
  const why = e && typeof e === 'object' && 'name' in e ? e.name : '';
  if (why !== 'NotAllowedError' && why !== 'AbortError') console.warn('Music track failed to play:', e);
};
const playTrack = (t: Playing) => { const p = t.el.play(); if (p) p.catch(onPlayError); };

export default function MusicPlayer() {
  const { track, level, musicVolume, masterMuted } = useGameStore(useShallow((s) => ({
    ...musicScene(s), musicVolume: s.musicVolume ?? 1, masterMuted: s.masterMuted || false,
  })));
  const { musicEnabled, audioContext, getMusicBus } = useSounds();
  const tracksRef = useRef<Record<Track, Playing> | null>(null);
  const wantRef = useRef<Track | null>(null);
  const fadeRef = useRef(0); // the frame that waits for the fade to end

  // The tracks sound through the shared AudioContext, each through its own GainNode, which is where the fade, the
  // music slider and Mute All act. A media element's own volume is not a control on an iPhone: WebKit locks it on a
  // small screen and reads back 1 (HTMLMediaElement::setVolume), so a fade written there would play at full volume and
  // Mute All could not silence it. Each GainNode feeds the speakers beside the effects' master bus and its
  // limiter, through one gain that only a heavy blow moves (audio/masterBus.js `music`), where the media elements' own output went: the levels and the balance are the ones Kevin set.
  useEffect(() => {
    if (!audioContext) return undefined;
    const tracks = {} as Record<Track, Playing>;
    for (const key of Object.keys(MUSIC) as Track[]) {
      const el = new Audio(MUSIC[key]);
      el.loop = true; el.preload = 'none';
      const source = audioContext.createMediaElementSource(el);
      const gain = audioContext.createGain();
      gain.gain.value = 0;
      source.connect(gain); gain.connect(getMusicBus?.() ?? audioContext.destination);
      tracks[key] = { el, source, gain, target: 0, primed: false };
      // An element whose download broke off is silent for good, and does not say it is paused, until it is loaded anew.
      let wait = 4000;
      el.onerror = () => {
        setTimeout(() => {
          if (tracksRef.current !== tracks) return;
          el.load();
          if (wantRef.current === key && tracks[key].target > 0 && !pageHidden()) playTrack(tracks[key]);
        }, wait);
        wait = Math.min(60000, wait * 2);
      };
    }
    tracksRef.current = tracks;
    // A track is as big as the game's code, and one fetched at mount shared the line with it. Until the world stands, a
    // track is fetched only by being played.
    let ahead: ReturnType<typeof setTimeout> | undefined, looks: ReturnType<typeof setInterval> | undefined;
    const fetchAhead = () => {
      const s = useGameStore.getState(), wanted = wantRef.current;
      if (!wanted || !(tracks[wanted].target > 0)) return; // whoever has the music off spends none of a phone's data on it
      const near = s.playerPosition ? musicAhead(s, GameMethods.mission?.nearing(s.playerPosition, AHEAD_M) ?? [], blightHeartSite()) : [];
      for (const key of [...AHEAD, ...near]) if (tracks[key].el.preload !== 'auto') tracks[key].el.preload = 'auto';
    };
    const stream = (s: GameState) => {
      if (s.isSpawnChunkLoaded) ahead = setTimeout(() => { fetchAhead(); looks = setInterval(fetchAhead, LOOK_AHEAD_MS); }, AHEAD_MS);
      return s.isSpawnChunkLoaded;
    };
    let offBuilt = () => {};
    if (!stream(useGameStore.getState())) offBuilt = useGameStore.subscribe((s) => { if (stream(s)) offBuilt(); });
    // A play() refused outside a gesture (iOS, and a first visit in Chrome) is asked for again inside the next one, the
    // Start tap included. The same gesture plays and pauses each other track once, because WebKit lifts an element's
    // gesture restriction when it is played inside one (HTMLMediaElement::play), whatever it plays, so a later dusk or boss
    // crossfade can start its track from a timer. It plays silence: with their own sound the tap asked for all six at once. A permitted play() clears `paused` before it returns and a refused one leaves it set
    // (HTML, the play() method), so an event that carries no activation, a finger's pointerdown, primes nothing.
    // While no track can be heard (music off, Mute All, the slider at 0) a gesture plays no element, as before the tracks
    // went through Web Audio, so nothing decodes for a soundtrack nobody hears; the first gesture with a track wanted
    // primes the rest.
    const offGesture = onUserGesture(() => {
      if (!wantRef.current || tracks[wantRef.current].target === 0) return;
      for (const [key, t] of Object.entries(tracks)) {
        const wanted = key === wantRef.current;
        if (!t.el.paused || (t.primed && !wanted)) continue;
        if (!wanted) t.el.src = SILENCE;
        playTrack(t);
        if (!t.el.paused) t.primed = true;
        if (!wanted) { t.el.pause(); t.el.src = MUSIC[key as Track]; }
      }
    });
    return () => {
      offBuilt();
      clearTimeout(ahead);
      clearInterval(looks);
      offGesture();
      cancelAnimationFrame(fadeRef.current);
      for (const t of Object.values(tracks)) { t.el.pause(); t.source.disconnect(); t.gain.disconnect(); }
      tracksRef.current = null;
    };
  }, [audioContext]);

  // A hidden page plays no music. The stopped context would only mute the element: it would play on unheard, and a phone
  // would show a player for it on its lock screen.
  useEffect(() => onPageAway(
    () => { for (const t of Object.values(tracksRef.current ?? {})) if (!t.el.paused) t.el.pause(); },
    () => {
      const t = wantRef.current && tracksRef.current?.[wantRef.current];
      if (t && t.el.paused && t.target > 0) playTrack(t);
    },
  ), []);

  useEffect(() => {
    const tracks = tracksRef.current;
    if (!tracks || !audioContext) return undefined;
    // M3 #3 S3b: the wanted track's level is the music-volume slider * VOL; Mute All wants no track at all.
    const key = !musicEnabled || masterMuted ? null : track;
    wantRef.current = key;
    if (key && tracks[key].el.paused && !pageHidden()) playTrack(tracks[key]);
    const crossfade = () => {
      // Smooth crossfade: every track's gain ramps from where it is toward its target (VOL * slider for the wanted track, 0
      // for the rest) at FADE_PER_SEC, on the audio clock, so a busy main thread cannot stretch it; once the longest ramp
      // has run, every track whose target is 0 is paused (below).
      const now = audioContext.currentTime;
      let longest = 0;
      for (const [k, t] of Object.entries(tracks)) {
        t.target = k === key ? VOL * musicVolume * level : 0;
        const secs = Math.abs(t.target - t.gain.gain.value) / FADE_PER_SEC;
        glide(t.gain.gain, t.target, now, secs);
        longest = Math.max(longest, secs);
      }
      // Waited for by frames, not a timer: under a 10x CPU throttle a 600 ms timer fired after about 5 s while frames kept
      // coming (Chromium 156). A page that draws no frame is hidden, and plays nothing.
      cancelAnimationFrame(fadeRef.current);
      const due = performance.now() + longest * 1000;
      const onFrame = () => {
        if (performance.now() < due) { fadeRef.current = requestAnimationFrame(onFrame); return; }
        for (const t of Object.values(tracks)) if (t.target === 0 && !t.el.paused) t.el.pause();
      };
      fadeRef.current = requestAnimationFrame(onFrame);
    };
    // One that is still on its way leaves the floor to the music before it until it sounds: a boss's entrance over silence is no entrance.
    const next = key ? tracks[key] : null;
    if (next) next.target = VOL * musicVolume * level;
    if (!next || next.el.readyState >= 3 || !Object.values(tracks).some((t) => t !== next && t.target > 0)) { crossfade(); return undefined; }
    next.el.addEventListener('playing', crossfade, { once: true });
    return () => next.el.removeEventListener('playing', crossfade);
  }, [track, level, musicEnabled, musicVolume, masterMuted, audioContext]);

  return null;
}
