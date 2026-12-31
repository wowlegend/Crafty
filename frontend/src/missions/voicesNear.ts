// voicesNear.ts: a mission's voices are made as somebody comes to it, and let go once nobody is there. Each is seconds of sound: all of
// them, made ahead on every visit, held 14 MB of a phone's memory for what most visits never hear.
import { restVoices, wakeVoices } from '../audio/SoundManager.tsx';
import type { VoiceName } from '../audio/voiceNames.ts';

/** What is played away from its own mission too, by the pup, a power, a weapon, a mend, a ring, a tree, the giant, the map in the
 *  hand or a place that calls from afar: made with the rest of the game's. A voice at rest that is asked for is heard all the same, but the page makes it, and that
 *  holds a frame. */
const ANYWHERE: ReadonlySet<string> = new Set<VoiceName>([
  'stormHowl', 'pupYip', 'pupGrew', 'sunFlash', 'riftRise', 'glassRing', 'stoneRoll', 'stoneLand', 'mapPiece', 'parchment', 'owlCall', 'tinWhistle',
  'tideBell', 'greatBell', 'toll', 'clang', 'crustCrack', 'towerCalls',
]);
/** So far ahead of where a place wakes its voices are asked for, some seconds' run; and so much further off they are let go. */
const AHEAD_M = 40, LEAVE_M = 60;

/** Voices, and how far the nearest player is from waking the place they are heard at, metres. */
interface Place { voices: Readonly<Record<string, unknown>>; off(): number }

/** Call it before the voices are registered; what it answers is called a few times a second. */
export function makeVoicesNear(places: readonly Place[]): () => void {
  const sets = places.map(({ voices, off }) => ({ off, names: Object.keys(voices).filter((name) => !ANYWHERE.has(name)), awake: false }));
  for (const { names } of sets) restVoices(names);
  return () => {
    for (const s of sets) {
      const near = s.off() < AHEAD_M + (s.awake ? LEAVE_M : 0);
      if (near === s.awake) continue;
      s.awake = near;
      if (near) wakeVoices(s.names); else restVoices(s.names);
    }
  };
}
