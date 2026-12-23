// met.ts: how often each meeting of spells and blows has come of the player's own hand, for the robot that checks that they still meet
// (robotEyes.ts). By itself, because the title loads what the robot sees and not the powers.
import type { World } from './states.ts';

export const met: Partial<Record<Parameters<World['show']>[0], number>> = {};
