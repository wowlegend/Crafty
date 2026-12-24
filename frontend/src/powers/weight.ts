// weight.ts: how hard a power lands, on the ear, the view and the clock. One place, so that a burst and a flying slash weigh what a
// blow of the same size does: the crack and the low end first, everything else pulled down under them, a blink of stillness, then the view.
import type { Mob } from '../ecs/entity.ts';
import type { Point } from '../types/place.ts';
import type { BlowKind, Force } from '../audio/fightSound.ts';
import type { VoiceName } from '../audio/voiceNames.ts';
import { fightLine } from '../audio/fightLine.ts';
import { worldNow } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { TINTS, type Tint } from './elements.ts';
import { eye } from './eye.ts';
import { NOTE, noteOf } from './notes.ts';
import { aside, stage } from './stage.ts';
import { flashed, mayBloom, mayShake, maySound } from '../net/gentle.ts';

const S = () => useGameStore.getState();
export const sound = (name: VoiceName, p: Point, rate = 1, m = 40) => {
  if (noteOf(name) >= 0) aside(() => [NOTE.sound, noteOf(name), p.x, p.y, p.z, rate, m]);
  if (!stage.theirs || maySound()) S().playSpatialSound?.(name, [p.x, p.y, p.z], rate, m);
};
/** 1 at the eye, 0 from 24 metres on. */
const nearness = (at: Point) => Math.max(0, 1 - Math.hypot(at.x - eye.at.x, at.y - eye.at.y, at.z - eye.at.z) / 24);

/** Until the recorded grains are in, the old voices. */
const OLD: Record<Tint, [VoiceName, number]> = { fire: ['magicExplosion', 1.1], frost: ['freezeShatter', 1], storm: ['thunder', 1.3], void: ['slam', 0.8], water: ['splash', 1], steel: ['slam', 1.1], dust: ['slam', 1.1] };
let stopped = -Infinity, burstAt = -Infinity;

/** Stand still for a blink: once for all that goes off together, or a chain would be a stutter. */
export function stop(ms: number) {
  const now = performance.now();
  if (stage.theirs || now - stopped < 260) return; // a friend's blow holds nobody else still
  stopped = now;
  S().triggerHitstop?.(ms * (S().juiceIntensity ?? 1));
}
/** What a friend's blow does to this player's view, of what it does to theirs. */
const THEIRS = 0.45;
/** Heard here, and told to friends as one: `f` is its parts. */
function whole(note: () => readonly number[], f: () => void) { aside(note); const was = stage.hush; stage.hush = true; f(); stage.hush = was; }
const near = (at: Point) => nearness(at) * (stage.theirs ? THEIRS : 1);
/** What a body held goes off at `at`: `size` 1 to 3. */
export function goesOff(el: Tint, size: number, at: Point) {
  const k = near(at), now = worldNow(), first = now - burstAt > 120, heard = el === 'dust' ? 'steel' : el;
  burstAt = now;
  whole(() => [NOTE.goesOff, TINTS.indexOf(el), at.x, at.y, at.z, size], () => {
    if (fightLine.hear) { if (!stage.theirs || maySound()) fightLine.hear.burst(heard, first ? size : Math.max(1, size - 1), [at.x, at.y, at.z]); }
    else sound(OLD[el][0], at, OLD[el][1] - 0.1 * size, 55);
    if (el === 'storm' && size > 1) sound('thunder', at, 1.5 - 0.2 * size, 60);
    if (el === 'fire') sound('ignite', at, 0.8, 40);
  });
  if (k <= 0) return;
  if (!stage.theirs || mayShake()) S().triggerCameraShake?.((0.9 + 0.6 * size) * k);
  if (first) stop((38 + 24 * size) * (0.4 + 0.6 * k));
  if (size <= 1 || (stage.theirs && !mayBloom())) return;
  if (!stage.theirs) flashed();
  S().triggerBloomSpike?.(40 * size * k);
}
/** A power's own edge meets a body. */
export function bites(e: Mob, kind: BlowKind, force: Force) {
  const at: [number, number, number] = [e.position.x, e.position.y + 0.8, e.position.z], k = nearness(e.position);
  if (fightLine.hear) fightLine.hear.bites(e.type, kind, force, at, e.health <= 0);
  else sound('slam', e.position, 1.5, 24);
  S().triggerCameraShake?.(0.3 * force * k);
  stop((14 * force + (e.health <= 0 ? 30 : 0)) * k);
}
/** A blade of light leaves the sword: 1 a swing's, 3 the great one's. */
export function slash(size: number, from: Point) {
  if (fightLine.hear) fightLine.hear.slash(size); else sound('swing:heavy', from, 1.7 - 0.25 * size, 24);
}
/** Something heavy strikes the ground. */
export function pounds(at: Point, force: Force) {
  const k = near(at);
  whole(() => [NOTE.pounds, force, at.x, at.y, at.z], () => { if (fightLine.hear) { if (!stage.theirs || maySound()) fightLine.hear.wall(force, [at.x, at.y, at.z], 1.3); } else sound('slam', at, 1.2 - 0.1 * force, 40); });
  if (!stage.theirs || mayShake()) S().triggerCameraShake?.(0.5 * force * k);
  if (force > 3) stop(18 * force * k);
}
