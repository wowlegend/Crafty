// isleGate.ts: the way up to the Isleback. While it hangs over the square (world/islebackWay.ts) the pond on its back runs over and falls on the stones, and where
// water falls, gold carp leap at it (carp.ts): whoever leaps with these is set down by the pond. At its last stop they do not: from there it goes home. It moves with the beast, so it is laid anew each frame.
import { Vector3 } from 'three';
import { GAME_UNITS_PER_SECOND } from '../../game/dayNight.ts';
import { settled } from '../../game/road.ts';
import type { GameState } from '../../store/gameState.ts';
import { HUB_FOOT_Y } from '../../world/hubLayout.ts';
import { fromIsle, heightOf, isle, isleGround } from '../../world/islebackHere.ts';
import { LIP, fallen, trails } from '../../world/islebackWay.ts';
import type { Point } from '../../types/place.ts';
import type { Gate } from './carpWay.ts';

/** Where they are set down, in its own space: on the grass between the pond and the house. */
export const SHORE = { x: -4, z: 1.5 };
/** Metres off the water; how high over the ground they come in; how long a leap takes, seconds; and it is a way up while it goes no faster than this over the land, m/s. */
const OFF = 1.6, OVER = 3, SECS = 5.4, STILL = 4.5;
const DROPS = 30, INLAND = 12;

/** Over its flank and the bank, from the lip of the pond to the shore, in its own space: once its shape is known. */
let bank: Point[] | null = null;
function overBank() {
  const g = isleGround();
  if (bank || !g) return bank;
  const at = (k: number) => ({ x: LIP.x + (SHORE.x - LIP.x) * k, z: LIP.z + (SHORE.z - LIP.z) * k }), high = (k: number) => heightOf(g, at(Math.min(1, k))) ?? LIP.y;
  return bank = Array.from({ length: INLAND }, (_, i) => { const k = (i + 1) / INLAND; return { ...at(k), y: Math.max(high(k), high(k + 1 / INLAND), high(k + 2 / INLAND)) + OVER }; });
}

const _v = new Vector3();
const g: Gate = { key: 'isle', foot: { x: 0, y: HUB_FOOT_Y, z: 0 }, out: { x: 0, z: 1 }, up: Array.from({ length: DROPS + INLAND }, () => ({ x: 0, y: 0, z: 0 })), far: new Array<number>(DROPS + INLAND).fill(0), secs: SECS, goes: { x: 0, z: 0 } };
/** Whether it takes anybody up: nobody who still has their first night before them, and nobody off the square while the dark marches on the fire there, or has just been called: the day runs
 *  out in seconds then, and it flies over at many times its pace. */
export const takesUp = (s: Pick<GameState, 'questSpine' | 'siege' | 'dawnRush'>) => settled(s) && !s.dawnRush && !(s.siege && !s.siege.broken);
let laid = NaN;
/** It as it is this frame, or null while there is no way up. */
export function isleGate(): Gate | null {
  const { pose, way } = isle, over = overBank(), mps = pose.pace * GAME_UNITS_PER_SECOND;
  if (!isle.solid || !way || !over || mps > STILL || pose.here < 0.9 || isle.t > (way.visit.back + way.visit.lets) / 2) return null; // from its last stop it goes home
  layIsle(over, mps);
  return g;
}
/** The same for whoever is on their way up, however fast it goes by now. */
export function followIsle() { const over = overBank(); if (over && isle.way) layIsle(over, isle.pose.pace * GAME_UNITS_PER_SECOND); }
function layIsle(over: Point[], mps: number) {
  if (laid === isle.seconds) return;
  laid = isle.seconds;
  const { heads } = isle.pose;
  fromIsle({ x: LIP.x - OFF, y: LIP.y + 0.9, z: LIP.z }, _v);
  const { x, y, z } = _v, drop = y - HUB_FOOT_Y, aft = trails(fallen(drop)) * mps;
  g.foot.x = x - heads.x * aft; g.foot.z = z - heads.y * aft; // the water's own bow
  g.out.x = heads.x; g.out.z = heads.y; g.goes!.x = heads.x * mps; g.goes!.z = heads.y * mps;
  for (let i = 0; i < DROPS; i++) { const left = drop * (1 - i / DROPS), by = trails(fallen(left)) * mps, p = g.up[i]!; p.x = x - heads.x * by; p.y = y - left; p.z = z - heads.y * by; }
  over.forEach((q, i) => { fromIsle(q, _v); const p = g.up[DROPS + i]!; p.x = _v.x; p.y = _v.y; p.z = _v.z; });
  for (let i = 1; i < g.up.length; i++) { const a = g.up[i - 1]!, b = g.up[i]!; g.far[i] = g.far[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z); }
}
