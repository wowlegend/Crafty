/**
 * Every sound the game can ask for, by name. A name that is not here plays nothing, and nothing else would say so: the player
 * just never hears it. The names are read off the banks, so a new voice needs no entry here; a new bank is one import.
 */
import type { Place } from '../types/place.ts';
import type { DROP_VOICES } from '../drops/voices.ts';
import type { FISHING_VOICES } from '../fishing/voices.ts';
import type { BLOOD_VOICES, NIGHT_VOICES } from '../night/voices.js';
import type { LORD_VOICES } from '../night/lords/voices.ts';
import type { MISSION_VOICES } from '../missions/voices.js';
import type { VOICES as bell } from '../missions/bell/voices.ts';
import type { VOICES as mirror } from '../missions/mirror/voices.ts';
import type { VOICES as pup } from '../missions/pup/voices.ts';
import type { VOICES as tower } from '../missions/tower/voices.ts';
import type { VOICES as maps } from '../missions/maps/voices.ts';
import type { VOICES as rift } from '../missions/rift/voices.ts';
import type { VOICES as lanterns } from '../missions/lanterns/voices.ts';
import type { STAR_VOICES, VOICES as secrets } from '../missions/secrets/voices.ts';
import type { VOICES as ship } from '../ship/voices.ts';
import type { TRAVEL_VOICES } from '../travel/voices.js';
import type { TREAD_VOICES } from '../scatter/voices.ts';
import type { ANIMAL_VOICES } from '../pets/voices.ts';
import type { VOICES } from './synthVoices.js';
import type recorded from './sfxManifest.json';
import type later from './sfxManifestLater.json';

type Synth = keyof typeof VOICES;
type Recorded = keyof typeof recorded.voices | keyof typeof later.voices;
type Added = keyof typeof NIGHT_VOICES | keyof typeof LORD_VOICES | keyof typeof BLOOD_VOICES | keyof typeof MISSION_VOICES | keyof typeof TRAVEL_VOICES | keyof typeof FISHING_VOICES | keyof typeof DROP_VOICES | keyof typeof ANIMAL_VOICES | keyof typeof TREAD_VOICES
  | keyof typeof bell | keyof typeof mirror | keyof typeof pup | keyof typeof tower | keyof typeof maps | keyof typeof ship | keyof typeof rift | keyof typeof lanterns | keyof typeof secrets | keyof typeof STAR_VOICES;

/** What it is made of, or who makes it: one with no take of its own plays the voice before the colon (voicePick.ts pickVoice). */
type Of = 'footstep' | 'land' | 'hit' | 'blockBreak' | 'blockPlace' | 'aggroGrowl';

export type VoiceName = Synth | Recorded | Added | `${Of}:${string}`;
export type PlaySpatial = (name: VoiceName, at: Place, rate?: number, distance?: number, jitter?: boolean) => void;
