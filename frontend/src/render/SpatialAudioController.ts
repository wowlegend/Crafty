import { useRef, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useRapier } from '@react-three/rapier';
import { useSounds, VOICE_LEVEL } from '../audio/SoundManager.jsx';
import { useGameStore } from '../store/useGameStore.jsx';
import { pickVoice, roomFor } from '../audio/voicePick.ts';
import { canSound } from '../audio/audioRecovery.ts';
import { inTheDark } from '../world/caves/eyeLight.ts';
import { wallsBetween } from '../audio/wallsBetween.ts';
import type { PlaySpatial } from '../audio/voiceNames.ts';

// SpatialAudioController.ts: the sounds that stand somewhere in the world (store.playSpatialSound), heard from the camera through
// the walls between (audio/wallsBetween.ts), and with the ring of a cavern under ground. Draws nothing.

/** Seconds between two readings of how much ground muffles a playing sound: up to five rays each, heard through an 80 ms glide. */
const OCCLUSION_EVERY_SEC = 0.1;
const _dir = new THREE.Vector3();
/** What the walls between leave of a sound, by how many faces of them there are: its treble, Hz, and its loudness. */
const THROUGH = [[20000, 1], [3500, 0.7], [1200, 0.45], [350, 0.25]] as const;
/** A sound in the air: where it hangs, and the filter the walls dull it by. */
interface Playing { sound: THREE.PositionalAudio; filterNode: BiquadFilterNode; soundSource: THREE.Object3D; readAgainAt: number }

/** Glide `param` to `target`, once: every call queues an event for the audio thread, and most frames change nothing. */
const glide = (param: AudioParam & { crTarget?: number }, target: number, time: number, constant: number) => {
  if (param.crTarget === target) return;
  param.crTarget = target;
  param.setTargetAtTime(target, time, constant);
};

const SpatialAudioController = () => {
  const { camera, scene } = useThree();
  const { audioContext, sounds, getMasterBus } = useSounds();
  const { rapier, world } = useRapier();
  const listenerRef = useRef<THREE.AudioListener | null>(null);
  const filterRef = useRef<BiquadFilterNode | null>(null);
  const wetGainRef = useRef<GainNode | null>(null);
  const activeSpatialSoundsRef = useRef<Playing[]>([]);
  const playerRigidBodyRef = useGameStore(state => state.playerRigidBodyRef);

  useEffect(() => {
    if (!audioContext) return;
    // three makes its own nodes on the context that plays them.
    THREE.AudioContext.setContext(audioContext);
    const listener = new THREE.AudioListener();
    camera.add(listener);
    listenerRef.current = listener;

    // The deeper under ground, the duller what comes from outside.
    const filter = audioContext.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(20000, audioContext.currentTime);

    // The cavern: an echo that comes round again, darker each time.
    const delayNode = audioContext.createDelay(1.0);
    delayNode.delayTime.setValueAtTime(0.24, audioContext.currentTime);
    const feedbackGain = audioContext.createGain();
    feedbackGain.gain.setValueAtTime(0.35, audioContext.currentTime);
    const reverbFilter = audioContext.createBiquadFilter();
    reverbFilter.type = 'lowpass';
    reverbFilter.frequency.setValueAtTime(1200, audioContext.currentTime);
    const wetGain = audioContext.createGain();
    wetGain.gain.setValueAtTime(0.0, audioContext.currentTime);

    // Into the shared bus and not three's own way out, or the sliders and the limiter would not hold it.
    const busInput = getMasterBus() ?? audioContext.destination;
    listener.gain.disconnect();
    listener.gain.connect(filter);
    filter.connect(busInput);
    filter.connect(delayNode);
    delayNode.connect(reverbFilter);
    reverbFilter.connect(feedbackGain);
    feedbackGain.connect(delayNode);
    feedbackGain.connect(wetGain);
    wetGain.connect(busInput);

    filterRef.current = filter;
    wetGainRef.current = wetGain;

    useGameStore.setState({
      playSpatialSound: (soundName, position, playbackRate = 1, distance = 20, jitter = true) => play(false, soundName, position, playbackRate, distance, jitter),
    });
    function play(waited: boolean, ...[soundName, position, playbackRate = 1, distance = 20, jitter = true]: Parameters<PlaySpatial>) {
      const ear = listenerRef.current;
      if (!ear || !canSound(audioContext)) return;
      try {
        const [x, y, z] = 'x' in position ? [position.x, position.y, position.z] : position;
        // Past here it is half as loud as beside you, and has a room of its own: a friend's fight across the field never
        // takes the place of the blow that lands on you.
        const { x: ex, y: ey, z: ez } = camera.position;
        const far = Math.hypot(x - ex, y - ey, z - ez) > distance * 1.5;
        const voice = waited || roomFor(audioContext, far ? `${soundName} far` : soundName) ? pickVoice(sounds, soundName) : null;
        if (!voice) return;
        if (voice.soon) { if (!waited) void voice.soon.then(() => play(true, soundName, [x, y, z], playbackRate, distance, jitter)); return; }
        const sound = new THREE.PositionalAudio(ear);
        sound.setBuffer(voice.buffer);
        sound.setRefDistance(distance);
        sound.setRolloffFactor(2);
        // A little higher or lower each time, or a row of blows sounds like a machine.
        sound.setPlaybackRate(playbackRate * voice.rate * (jitter ? 0.93 + Math.random() * 0.14 : 1));
        sound.setVolume(VOICE_LEVEL);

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
        panner.positionX.value = x; panner.positionY.value = y; panner.positionZ.value = z;
        sound.play();
        activeSpatialSoundsRef.current.push({ sound, filterNode, soundSource, readAgainAt: 0 });
      } catch (e) {
        console.warn('Positional Audio failed:', e);
      }
    }

    return () => {
      camera.remove(listener);
      filter.disconnect();
      delayNode.disconnect();
      reverbFilter.disconnect();
      feedbackGain.disconnect();
      wetGain.disconnect();
    };
  }, [camera, scene, audioContext, sounds]);

  useFrame(() => {
    if (!audioContext || !filterRef.current) return;
    const time = audioContext.currentTime;
    const deep = inTheDark();
    glide(filterRef.current.frequency, 20000 - 13000 * deep, time, 0.1);
    if (wetGainRef.current) glide(wetGainRef.current.gain, 0.42 * deep * VOICE_LEVEL, time, 0.1);

    activeSpatialSoundsRef.current = activeSpatialSoundsRef.current.filter(({ sound, soundSource }) => {
      if (sound.isPlaying) return true;
      try { sound.disconnect(); } catch { /* it never started */ }
      soundSource.removeFromParent();
      return false;
    });

    for (const item of activeSpatialSoundsRef.current) {
      if (time < item.readAgainAt) continue;
      item.readAgainAt = time + OCCLUSION_EVERY_SEC;
      const from = item.soundSource.position;
      const dir = _dir.subVectors(camera.position, from), dist = dir.length();
      const faces = wallsBetween(rapier, world, from, dir.normalize(), dist, playerRigidBodyRef?.current);
      const [treble, loud] = THROUGH[Math.min(faces, THROUGH.length - 1)];
      glide(item.filterNode.frequency, treble, time, 0.08);
      glide(item.sound.gain.gain, VOICE_LEVEL * loud, time, 0.08);
    }
  });

  return null;
};

export { SpatialAudioController };
