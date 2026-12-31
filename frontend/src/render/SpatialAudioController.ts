import { useRef, useEffect, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type * as Rapier from '@dimforge/rapier3d-compat';
import { useRapier } from '@react-three/rapier';
import { useSounds } from '../audio/SoundManager.jsx';
import { useGameStore } from '../store/useGameStore.jsx';
import { pickVoice, roomFor, type Bank } from '../audio/voicePick.ts';
import { canSound } from '../audio/audioRecovery.ts';
import { makeEar } from '../audio/glide.ts';
import { inTheDark } from '../world/caves/eyeLight.ts';
import { ROOF_M, easeShelter, feelShelter, shelter, type Shelter } from '../audio/shelter.ts';
import { inCave } from '../audio/biomeAmbience.ts';
import { DROP_WHOLE_M, makeDrips } from '../audio/drips.ts';
import { wallsBetween } from '../audio/wallsBetween.ts';
import { whenMoved } from '../audio/whenMoved.ts';
import { playerPoint } from '../game/playerPoint.ts';
import { movesAbout } from '../game/movingGround.ts';
import { realDelta, worldDelta } from '../game/worldClock.ts';
import { surfaceBlockUnderfoot } from '../world/climate.ts';
import { grownColliders } from '../world/chop.ts';
import type { PlaySpatial } from '../audio/voiceNames.ts';
import type { Point } from '../types/place.ts';

// SpatialAudioController -- bridges the SoundProvider buffers to THREE.PositionalAudio with a cavern
// reverb delay-feedback network, the walls between a sound and the ear (audio/wallsBetween.ts) and an underground low-pass
// muffle. Registers store.playSpatialSound. Draws nothing.

// Seconds between two readings of how much ground muffles a playing sound: up to five rays each, heard through an 80 ms
// glide.
const OCCLUSION_EVERY_SEC = 0.1;
const _dir = new THREE.Vector3();
/** And between two looks at the roof. */
const SHELTER_EVERY_SEC = 0.25;
/** What the SoundProvider gives (SoundManager.jsx): the context is null until the page may sound. */
interface Sounds { audioContext: AudioContext | null; sounds: Bank | null; soundEnabled: boolean; volume: number; getMasterBus?(): AudioNode | null }
/** A sound in the air: where it hangs, and the filter the walls dull it by. */
interface Playing { sound: THREE.PositionalAudio; filterNode: BiquadFilterNode; soundSource: THREE.Object3D; initialVolume: number; readAgainAt: number }

/** Glide `param` to `target`, once: every call queues an event for the audio thread, and most frames change nothing. */
const glide = (param: AudioParam & { crTarget?: number }, target: number, time: number, constant: number) => {
  if (param.crTarget === target) return;
  param.crTarget = target;
  param.setTargetAtTime(target, time, constant);
};

const SpatialAudioController = () => {
  const { camera, scene } = useThree();
  const { audioContext, sounds, soundEnabled, volume, getMasterBus }: Sounds = useSounds();
  const { rapier, world } = useRapier();
  const listenerRef = useRef<THREE.AudioListener | null>(null);
  const filterRef = useRef<BiquadFilterNode | null>(null);
  const wetGainRef = useRef<GainNode | null>(null);
  const activeSpatialSoundsRef = useRef<Playing[]>([]);
  const playerRigidBodyRef = useGameStore(state => state.playerRigidBodyRef);
  const [dripsIn] = useState(makeDrips);
  const sheltered = useRef({ due: 0, to: { roof: 0, deep: 0, rings: 0 } as Shelter });
  /** What is over the player's head. A tree is no roof, nor is a hull or a giant going by. */
  const shelterAt = (ear: Readonly<Point>) => {
    const isRoof = (c: Rapier.Collider) => !c.isSensor() && !grownColliders.has(c.handle) && !movesAbout(c);
    return feelShelter((way) => world.castRay(new rapier.Ray(ear, way), ROOF_M, true, rapier.QueryFilterFlags.ONLY_FIXED, undefined, undefined, playerRigidBodyRef?.current ?? undefined, isRoof)?.timeOfImpact ?? null,
      surfaceBlockUnderfoot(ear.x, ear.z).groundY - ear.y);
  };

  useEffect(() => {
    if (!camera || !audioContext) return;

    // Unify Three.js AudioContext with our SoundManager provider context to avoid connection mismatch crashes
    THREE.AudioContext.setContext(audioContext);

    if (typeof window !== 'undefined') {
      window.__threeScene = scene;
      window.__threeCamera = camera;
    }

    // 1. Create and attach listener to camera
    const listener = whenMoved(makeEar());
    camera.add(listener);
    listenerRef.current = listener;

    // 2. Add global low-pass filter for environmental effects (underground)
    const filter = audioContext.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(20000, audioContext.currentTime);

    // 3. Construct SOTA Cavern Reverb Delay-Feedback Network
    const delayNode = audioContext.createDelay(1.0);
    delayNode.delayTime.setValueAtTime(0.24, audioContext.currentTime);

    const feedbackGain = audioContext.createGain();
    feedbackGain.gain.setValueAtTime(0.35, audioContext.currentTime); // decay multiplier

    const reverbFilter = audioContext.createBiquadFilter();
    reverbFilter.type = 'lowpass';
    reverbFilter.frequency.setValueAtTime(1200, audioContext.currentTime); // damp echoes

    const wetGain = audioContext.createGain();
    wetGain.gain.setValueAtTime(0.0, audioContext.currentTime); // dry to start

    // Connect routing — W1: route the spatial SFX listener through the SHARED master-bus limiter
    // (SoundManager built it on this same ctx, unified at THREE.AudioContext.setContext above), so
    // the in-game mix is limited AND the SFX-volume slider + Mute-All (which drive the bus gain) work.
    // Fallback to destination only if the bus failed to build (never silence).
    const busInput = (getMasterBus && getMasterBus()) || audioContext.destination;
    listener.gain.disconnect();
    listener.gain.connect(filter);
    filter.connect(busInput);

    // Reverb loop path
    filter.connect(delayNode);
    delayNode.connect(reverbFilter);
    reverbFilter.connect(feedbackGain);
    feedbackGain.connect(delayNode);
    feedbackGain.connect(wetGain);
    wetGain.connect(busInput);

    filterRef.current = filter;
    wetGainRef.current = wetGain;

    // 4. Expose spatial trigger globally with lowpass occlusion node allocation
    useGameStore.setState({
      playSpatialSound: (soundName, position, playbackRate = 1, distance = 20, jitter = true) => play(false, soundName, position, playbackRate, distance, jitter),
    });
    function play(waited: boolean, ...[soundName, position, playbackRate = 1, distance = 20, jitter = true]: Parameters<PlaySpatial>) {
      const ear = listenerRef.current;
      if (!soundEnabled || !sounds || !ear || !canSound(audioContext)) return;
      try {
        const [x, y, z] = 'x' in position ? [position.x, position.y, position.z] : position;
        // Past here it is half as loud as beside you, and has a room of its own: a friend's fight across the field never
        // takes the place of the blow that lands on you.
        const { x: ex, y: ey, z: ez } = camera.position;
        const far = Math.hypot(x - ex, y - ey, z - ez) > distance * 1.5;
        const voice = waited || roomFor(audioContext, far ? `${soundName} far` : soundName) ? pickVoice(sounds, soundName) : null;
        if (!voice) return;
        if (voice.soon) { if (!waited) void voice.soon.then(() => play(true, soundName, [x, y, z], playbackRate, distance, jitter)); return; }
        const sound = whenMoved(new THREE.PositionalAudio(ear));
        sound.setBuffer(voice.buffer);
        sound.setRefDistance(distance);
        sound.setRolloffFactor(2); // volume falloff roll
        // +/-7% pitch variation kills the "machine-gun" fatigue of repeated combat/footstep SFX. Stingers/motifs go
        // through non-spatial playSound; a caller can pass jitter=false to pin pitch.
        const pitch = playbackRate * voice.rate;
        const rate = jitter ? pitch * (0.93 + Math.random() * 0.14) : pitch;
        sound.setPlaybackRate(rate);
        sound.setVolume(volume);

        const filterNode = audioContext.createBiquadFilter();
        filterNode.type = 'lowpass';
        filterNode.frequency.setValueAtTime(20000, audioContext.currentTime);
        sound.setFilter(filterNode);

        const soundSource = new THREE.Object3D();
        soundSource.position.set(x, y, z);

        soundSource.add(sound);
        scene.add(soundSource);

        // Set, not left to three: it only ever ramps the panner from where it is, so the first frame of every sound would
        // travel in from the middle of the world, and on a slow machine that frame is the whole of a blow.
        const { panner } = sound;
        if (panner.positionX) {
          panner.positionX.value = x; panner.positionY.value = y; panner.positionZ.value = z;
        } else panner.setPosition(x, y, z);
        sound.play();

        const activeSoundObj = {
          sound,
          filterNode,
          soundSource,
          initialVolume: volume,
          readAgainAt: 0,
        };
        activeSpatialSoundsRef.current.push(activeSoundObj);
      } catch (e) {
        console.warn('Positional Audio failed:', e);
      }
    }

    return () => {
      camera.remove(listener);
      filter.disconnect();
      try {
        delayNode.disconnect();
        reverbFilter.disconnect();
        feedbackGain.disconnect();
        wetGain.disconnect();
      } catch {}
    };
  }, [camera, scene, audioContext, sounds, soundEnabled, volume]);

  // Step 3: Environmental Acoustics Update Loop
  // (Removed a duplicate procedural wind generator that ran here and routed straight to ctx.destination,
  // BYPASSING the master-bus limiter + SFX-volume slider and doubling the SoundManager biome wind bed
  // [SoundManager windBedRef is the single SoT, routed through getMasterBus()].)

  useFrame((_, frameDelta) => {
    if (audioContext && filterRef.current && camera) {
      const s = sheltered.current, dt = realDelta(frameDelta);
      if ((s.due -= dt) <= 0 && world && rapier) {
        s.due = SHELTER_EVERY_SEC;
        s.to = shelterAt(playerPoint(camera.position));
      }
      easeShelter(shelter, s.to, dt);
      // The deeper in the dark, the longer a sound hangs in the rock, and the duller what comes from outside. A mission's hall lights itself
      // and is as deep.
      const deep = Math.max(inTheDark(), shelter.deep), rings = Math.max(inTheDark(), shelter.rings);
      glide(filterRef.current.frequency, 20000 - 13000 * deep, audioContext.currentTime, 0.1);
      if (wetGainRef.current) glide(wetGainRef.current.gain, 0.42 * rings * volume, audioContext.currentTime, 0.1);

      // A mission's hall is as deep, and has its own music.
      const { missionHere, submerged, playSpatialSound } = useGameStore.getState();
      const drop = inCave(shelter) && !submerged && !missionHere ? dripsIn(worldDelta(frameDelta), playerPoint(camera.position)) : null;
      if (drop) playSpatialSound?.('nibble', drop.at, drop.rate, DROP_WHOLE_M);

      // Dynamic recursive raycasting audio occlusion calculations
      const activeSounds = activeSpatialSoundsRef.current;
      const listenerPos = camera.position;

      // Prune dead spatial sounds
      activeSpatialSoundsRef.current = activeSounds.filter(item => {
        if (!item.sound.isPlaying) {
          try {
            item.sound.disconnect();
            item.soundSource.removeFromParent();
          } catch {}
          return false;
        }
        return true;
      });

      // Update spatial filter frequency and gain muffling dynamically based on block intersections
      const time = audioContext.currentTime;
      for (const item of activeSpatialSoundsRef.current) {
        if (time < item.readAgainAt) continue;
        item.readAgainAt = time + OCCLUSION_EVERY_SEC;
        const soundPos = item.soundSource.position;
        const dir = _dir.subVectors(listenerPos, soundPos);
        const dist = dir.length();
        dir.normalize();

        let intersections = 0;
        if (world && rapier) {
          intersections = wallsBetween(rapier, world, soundPos, dir, dist, playerRigidBodyRef?.current);
        }

        let targetSoundFreq = 20000;
        let targetGainFactor = 1.0;

        if (intersections === 1) {
          targetSoundFreq = 3500;
          targetGainFactor = 0.70;
        } else if (intersections === 2) {
          targetSoundFreq = 1200;
          targetGainFactor = 0.45;
        } else if (intersections >= 3) {
          targetSoundFreq = 350;
          targetGainFactor = 0.25;
        }

        glide(item.filterNode.frequency, targetSoundFreq, time, 0.08);

        if (item.sound.gain && item.sound.gain.gain) {
          // W1: per-voice gain carries ONLY the intrinsic loudness x occlusion factor. The master
          // SFX-volume (sfxVolume / Mute-All) is owned by the master-bus input gain this voice routes
          // through (SoundManager:251); re-applying it here would square the slider response.
          const targetVol = item.initialVolume * targetGainFactor;
          glide(item.sound.gain.gain, targetVol, time, 0.08);
        }
      }
    }
  });

  return null;
};

export { SpatialAudioController };
