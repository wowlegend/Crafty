// The robot's journey, in order: each leg starts where the one before it ended. A leg is { name, does, limit (seconds of real
// time), play(player, see) }; it throws, through player.fail, at the first thing a player could not get past. A mission's leg
// is tests/robot/missions/<id>.js and a line here.
import { title, firstFight, firstErrand, mineAndForge, nightAtHearth, glide } from './opening.js';
import { death, dragon, powers, shrine } from './world.js';
import { bell } from '../missions/bell.js';
import { mirror } from '../missions/mirror.js';
import { pup } from '../missions/pup.js';
import { tower } from '../missions/tower.js';
import { maps } from '../missions/maps.js';
import { giant } from '../missions/giant.js';
import { anything } from './anything.js';
import { caps } from './caps.js';
import { cave } from './cave.js';
import { haul } from './haul.js';
import { hold } from './hold.js';
import { bow } from './bow.js';
import { gyre } from './gyre.js';
import { hotspring } from './hotspring.js';
import { wreck } from './wreck.js';
import { grotto } from './grotto.js';
import { rocks } from './rocks.js';
import { bay } from './bay.js';
import { law } from './law.js';
import { loft } from './loft.js';
import { whale } from './whale.js';
import { star } from './star.js';
import { works } from './works.js';

export const LEGS = [
  title,
  firstFight,
  firstErrand,
  mineAndForge,
  works,
  glide,
  nightAtHearth('first night', true),
  cave,
  { name: 'save and reload', does: 'the page is closed and opened again, and the title goes on with the same world', reload: true, limit: 120 },
  death,
  powers,
  shrine,
  bell,
  mirror,
  pup,
  tower,
  nightAtHearth('another night', false),
  dragon,
  maps,
  giant,
];
/** Legs of their own, played when they are asked for by name. */
export const ASKED = [haul, hold, anything, loft, hotspring, wreck, grotto, rocks, bay, law, whale, star, caps, bow, gyre, { name: 'new world', does: 'New World is pressed beside Continue, and begins in another land while the old one is kept', reload: true, limit: 200 }];
