// list.ts — every mission in the game. A mission is a folder and a line here:
//   run.ts      make<Name>(deps), built on missions/kit.ts; types.ts and the door in missions.ts say what may be asked of it
//   rules.ts    its record, pure: sanitize, step, objective. `done` is the flag the story reads (game/story.ts).
//   scene.tsx   what is drawn while the player is there
//   words.ts    its lines, voices.ts its sounds
//   site.ts     where it stands and plan.ts its rooms, if it is built into the land (missions/sites.ts, missions/stamp.ts);
//               a mission that stands on the land as it is answers for its own place in missions/ward.ts sitesHere
// What a mission gives rides on a press the player already has: a phone has no room for another button.
import type { Mission } from './types.ts';
import { makeBell } from './bell/run.ts';
import { BellFar, BellScene } from './bell/scene.jsx';
import { WORDS as bellWords } from './bell/words.ts';
import { VOICES as bellVoices } from './bell/voices.ts';
import { makeMirror } from './mirror/run.ts';
import { MirrorScene } from './mirror/scene.jsx';
import { MirrorFar } from './mirror/Beacon.tsx';
import { WORDS as mirrorWords } from './mirror/words.ts';
import { VOICES as mirrorVoices } from './mirror/voices.ts';
import { makePup } from './pup/run.ts';
import { PupScene } from './pup/scene.tsx';
import { WORDS as pupWords } from './pup/words.ts';
import { VOICES as pupVoices } from './pup/voices.ts';
import { makeTower } from './tower/run.ts';
import { TowerFar, TowerScene } from './tower/scene.tsx';
import { WORDS as towerWords } from './tower/words.ts';
import { VOICES as towerVoices } from './tower/voices.ts';
import { makeGiant } from './giant/run.ts';
import { GiantFar, GiantScene } from './giant/scene.tsx';
import { WORDS as giantWords } from './giant/words.ts';
import { makeMaps } from './maps/run.ts';
import { MapsScene } from './maps/scene.tsx';
import { WORDS as mapsWords } from './maps/words.ts';
import { VOICES as mapsVoices } from './maps/voices.ts';
import { makeRift } from './rift/run.ts';
import { RiftFar, RiftScene } from './rift/scene.tsx';
import { WORDS as riftWords } from './rift/words.ts';
import { VOICES as riftVoices } from './rift/voices.ts';
import { roadOn } from './lanterns/on.ts';
import { makeRoad } from './lanterns/run.ts';
import { RoadFar, RoadScene } from './lanterns/scene.tsx';
import { WORDS as roadWords } from './lanterns/words.ts';
import { VOICES as roadVoices } from './lanterns/voices.ts';

export const MISSIONS: readonly Mission[] = [
  { id: 'bell', make: makeBell, Scene: BellScene, Far: BellFar, words: bellWords, voices: bellVoices },
  { id: 'mirror', make: makeMirror, Scene: MirrorScene, Far: MirrorFar, words: mirrorWords, voices: mirrorVoices },
  { id: 'pup', make: makePup, Scene: PupScene, words: pupWords, voices: pupVoices },
  { id: 'tower', make: makeTower, Scene: TowerScene, Far: TowerFar, words: towerWords, voices: towerVoices },
  { id: 'maps', make: makeMaps, Scene: MapsScene, words: mapsWords, voices: mapsVoices },
  // No part of the story: it is there from the start and never done.
  { id: 'rift', make: makeRift, Scene: RiftScene, Far: RiftFar, words: riftWords, voices: riftVoices },
  ...(roadOn ? [{ id: 'lanterns', make: makeRoad, Scene: RoadScene, Far: RoadFar, words: roadWords, voices: roadVoices } satisfies Mission] : []),
  { id: 'giant', make: makeGiant, Scene: GiantScene, Far: GiantFar, within: 'maps', words: giantWords },
];
