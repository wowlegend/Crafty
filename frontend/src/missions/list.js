// list.js — every mission in the game. A mission is a folder and a line here:
//   run.js      make<Name>(deps), built on missions/kit.js: what missions.js asks of it (middle and tick are the only two it
//               must have; frame, away, holds, goal, mark, use, swing, struckBySpell, bellAhead, waterFace, riseAt, clang,
//               killed when it needs them)
//   rules.js    its record, pure: sanitize, step, objective. `done` is the flag the story reads (missions/story.js).
//   scene.jsx   what is drawn while the player is there
//   words.js    its lines, voices.js its sounds
//   site.js     where it stands and plan.js its rooms, if it is built into the land (missions/sites.js, missions/stamp.js);
//               a mission that stands on the land as it is answers for its own place in missions/ward.js sitesHere
import { makeBell } from './bell/run.js';
import { BellScene } from './bell/scene.jsx';
import { WORDS as bellWords } from './bell/words.js';
import { VOICES as bellVoices } from './bell/voices.js';
import { makeMirror } from './mirror/run.js';
import { MirrorScene } from './mirror/scene.jsx';
import { WORDS as mirrorWords } from './mirror/words.js';
import { VOICES as mirrorVoices } from './mirror/voices.js';

export const MISSIONS = Object.freeze([
  { id: 'bell', make: makeBell, Scene: BellScene, words: bellWords, voices: bellVoices },
  { id: 'mirror', make: makeMirror, Scene: MirrorScene, words: mirrorWords, voices: mirrorVoices },
]);
