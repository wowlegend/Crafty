// list.ts — every mission in the game. A mission is a folder and a line here:
//   run.js      make<Name>(deps), built on missions/kit.js; types.ts and the door in missions.js say what may be asked of it
//   rules.js    its record, pure: sanitize, step, objective. `done` is the flag the story reads (missions/story.js).
//   scene.jsx   what is drawn while the player is there
//   words.ts    its lines, voices.ts its sounds
//   site.ts     where it stands and plan.js its rooms, if it is built into the land (missions/sites.js, missions/stamp.js);
//               a mission that stands on the land as it is answers for its own place in missions/ward.js sitesHere
import type { Mission } from './types.ts';
import { makeBell } from './bell/run.js';
import { BellScene } from './bell/scene.jsx';
import { WORDS as bellWords } from './bell/words.ts';
import { VOICES as bellVoices } from './bell/voices.ts';
import { makeMirror } from './mirror/run.js';
import { MirrorScene } from './mirror/scene.jsx';
import { WORDS as mirrorWords } from './mirror/words.ts';
import { VOICES as mirrorVoices } from './mirror/voices.ts';
import { makePup } from './pup/run.ts';
import { PupScene } from './pup/scene.tsx';
import { WORDS as pupWords } from './pup/words.ts';
import { VOICES as pupVoices } from './pup/voices.ts';

export const MISSIONS: readonly Mission[] = [
  { id: 'bell', make: makeBell, Scene: BellScene, words: bellWords, voices: bellVoices },
  { id: 'mirror', make: makeMirror, Scene: MirrorScene, words: mirrorWords, voices: mirrorVoices },
  { id: 'pup', make: makePup, Scene: PupScene, words: pupWords, voices: pupVoices },
];
