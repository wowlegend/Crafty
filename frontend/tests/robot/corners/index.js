// The corners of the game: short scenes, each about one thing a player can meet, begun from a start made for it (tools.js saveOf), played by the robot's own
// hands in the build players get, and judged by what the game then says of itself. How one is written: docs in the first lines of tools.js, and any
// file beside this one. A scene is { id, proves: [rows of the list of behaviours], does, from (tools.js saveOf, or a function that makes one), hands: who can (all three when left out), limit (seconds of
// real time once it has begun, 90), known (the fault that waits for its fix, or { touch: ... } for some hands: it is told, and red for nobody), async play(player, see, t) }, and one that has the page closed and opened again in its
// middle { reload: true, async after(player, see, t, was) }, `was` being what `play` gave back. reload: 'title' leaves the page
// at the title, for `after` to press; 'leaves' is a scene whose own last press opens the page anew (t.leaves); 'leaves title' is both.
import { powers } from './powers.js';
import { arms } from './arms.js';
import { fight } from './fight.js';
import { foes } from './foes.js';
import { world } from './world.js';
import { missions } from './missions.js';
import { screens } from './screens.js';
import { saves } from './saves.js';
import { lanterns } from './lanterns.js';

export const AREAS = { powers, arms, fight, foes, world, missions, screens, saves, lanterns };
