// opening.ts: a new player's first moments, filmed: what this place was, what broke it, and who they are. It is shown once, to
// the browser that begins a world at a cold Hearth, before the first husk comes (night/firstFight.ts waits for it), from behind the
// curtain or not at all (ui/Curtain.tsx, which alone counts how long it may keep them waiting): it takes the game from nobody who has
// it. A press ends it, as it ends every film (missions/shot.ts).
import { Vector3 } from 'three';
import { useGameStore } from '../store/useGameStore';
import { worldNow } from '../game/worldClock.ts';
import { getInput } from '../input/inputState.ts';
import { me } from '../net/players.ts';
import { HOME_RING, HUB_FIRE } from '../world/hubLayout.ts';
import { HEARTH_Y } from '../world/homeAnchor.ts';
import { loadDragonModel } from '../dragon/model.ts';
import { ringShown } from '../missions/mend/RingView.tsx';
import { JOIN } from '../missions/mend/ring.ts';
import { film, type Cut, type Spot } from '../missions/shot.ts';
import { isRecorded, recorded, recordingRuns } from './recorded/recorded.ts';
import { heroHere } from '../render/heroBody.tsx';
import { useOwnHero } from '../game/heroes.ts';
import { landLaid, letPeopleWait } from '../utils/turns.ts';

const RING_MS = 3300, DRAGON_MS = 3700, FIRE_MS = 2800, YOU_MS = 4200;
/** The dragon may come this much later than the rest is ready, ms of play. */
const MODEL_MS = 7000;
/** And the houses, the trees and the ground's pictures so much, or the film would open on half a village. */
const LAND_MS = 12000;
/** After the recording that is all in the first picture (render/firstVillage.ts), and what still comes in is a tuft and a stone: so long, and the last picture
 *  of the recording has stood still enough. On a Mac it stood for six seconds and more. */
const SETTLE_MS = 1000;
/** The dragon's way over the ring, in the ring's own frame; how far through its cut it cries, and breaks the ring; and how long the
 *  pieces fall, ms. */
const FROM: Spot = { x: -12, y: 17, z: -58 }, OVER: Spot = { x: 0, y: 4, z: -12 }, TO: Spot = { x: 5, y: 17, z: 24 };
const CRY = 0.12, BREAK = 0.52, FALL_MS = 800;

let state: 'none' | 'due' | 'on' | 'over' = 'none';
let asked: number | null = null, began = 0, cried = false, broken = false, dragon = false;
const over = () => { state = 'over'; letPeopleWait(false); ringShown.age = null; useGameStore.setState({ opened: true }); };
/** Whether they have the game already: the curtain went up without the film, or they lit the fire by hand. */
const begun = () => { const s = useGameStore.getState(); return s.opened || s.hearthLit !== false; };

/** From the ring's own frame, +z its front, to the world. */
const spot = (x: number, y: number, z: number): Spot => { const c = Math.cos(HOME_RING.yaw), s = Math.sin(HOME_RING.yaw); return { x: HOME_RING.x + c * x + s * z, y: HOME_RING.y + y, z: HOME_RING.z - s * x + c * z }; };

function cuts(): Cut[] {
  const p = me(), away = Math.atan2(HUB_FIRE.x - p.x, HUB_FIRE.z - p.z), sin = Math.sin(away), cos = Math.cos(away);
  /** Before the hero, who faces the fire: `out` toward it, `side` to their left. */
  const by = (out: number, side: number, up: number): Spot => ({ x: p.x + sin * out + cos * side, y: p.y + up, z: p.z + cos * out - sin * side });
  const fire = (x: number, y: number, z: number): Spot => ({ x: HUB_FIRE.x + x, y: HEARTH_Y + y, z: HUB_FIRE.z + z });
  return [
    { from: spot(-5.4, 1.2, 8.2), to: spot(-1.6, 1.9, 9.4), look: spot(0.2, 3.2, 0), lookTo: spot(0, 3.9, 0), ms: RING_MS, title: 'story.open.ring' },
    { from: spot(2.4, 0.8, 8.6), to: spot(2, 0.9, 9), look: spot(-3.5, 6.5, -20), lookTo: spot(0.5, 3.6, 0), ms: DRAGON_MS, title: 'story.open.dragon' },
    { from: fire(0.5, 2.5, 3.1), to: fire(0.1, 1.75, 1.9), look: fire(0, 0.9, 0), lookTo: fire(0, 0.8, 0), ms: FIRE_MS, title: 'story.open.fire' },
    { from: by(2.5, 1.1, -0.1), to: by(1.75, 0.6, 0.35), look: by(0, 0, 0.3), lookTo: by(0, 0, 0.42), ms: YOU_MS, title: 'story.open.you' },
  ];
}

/** How whole the ring stands in the film (missions/mend/ring.ts `age`): in gold, until the dragon comes through it. */
const whole = () => { const t = worldNow() - began - RING_MS - DRAGON_MS * BREAK; return t < 0 ? JOIN.over + 1 : t < FALL_MS ? JOIN.rise * (1 - (t / FALL_MS) ** 1.6) : -1; };

/** Whether the film can be shown as it is meant: the words, the ring and the dragon are here. */
const ready = (waited: number) => {
  if (isRecorded()) {
    const laid = has('the land', landLaid()), hero = has('the hero', heroHere(useOwnHero.getState().hero));
    if (hero) alone ??= waited;
    return (hero && (laid || waited - alone! > SETTLE_MS)) || waited > LAND_MS;
  }
  has('the dragon', dragon);
  const rest = [has('its words', !!useGameStore.getState().spineViews), has('the ring', ringShown.yet), has('the land', landLaid()) || waited > LAND_MS].every(Boolean);
  if (rest) alone ??= waited;
  return rest && (dragon || waited - (alone ?? 0) > MODEL_MS);
};
let fetched = false, alone: number | null = null; // since when only the dragon is wanting, or, after the recording, only the land
const here = new Set<string>();
/** tests/phone/first-visit.mjs says what the curtain waited for. */
const has = (what: string, yes: boolean) => { if (yes && !here.has(what)) { here.add(what); performance.mark(`the film has ${what}`); } return yes; };

export const opening = {
  /** This visit begins at a cold Hearth. */
  due() { if (state === 'none' && !begun()) { state = 'due'; letPeopleWait(true); } },
  /** Whether the first fight waits: until it is over, or cannot come. Asked only in play. */
  holds(): boolean {
    asked ??= worldNow();
    if (state === 'due' && begun()) over();
    return state === 'due' || state === 'on';
  },
  /** Its dragon can be drawn. */
  dragonReady() { dragon = true; },
  /** Whether its dragon is wanted, on its way or here (OpeningView.tsx). */
  wanted: () => (state === 'due' || state === 'on') && !isRecorded(),
  /** Four times a second (missions/missions.ts). */
  tick() {
    const s = useGameStore.getState();
    if (state === 'on' ? !s.missionShot : state === 'due' && begun()) over();
    if (state !== 'due' || !s.gameStarted || !getInput().active || s.isAlive === false) return;
    asked ??= worldNow();
    if (recordingRuns()) return;
    if (!isRecorded() && !fetched) { fetched = true; void loadDragonModel(); }
    if (!ready(worldNow() - asked)) return;
    if (recorded() === 'left') { over(); return; }
    film(isRecorded() ? cuts().slice(-1) : cuts(), true);
    if (!useGameStore.getState().missionShot) return;
    state = 'on';
    letPeopleWait(false);
    began = worldNow() - (isRecorded() ? RING_MS + DRAGON_MS + FIRE_MS : 0);
    ringShown.age = whole;
    useGameStore.setState({ opened: true });
  },
  /** Where the dragon is now and how it moves, or null outside its cut. */
  dragon(): { at: Spot; v: Spot } | null {
    if (state !== 'on') return null;
    const k = (worldNow() - began - RING_MS) / DRAGON_MS;
    if (k < 0 || k > 1 || !useGameStore.getState().missionShot) return null;
    // One curve down over the ring and up again.
    const way = (t: number) => { const u = 1 - t; return spot(u * u * FROM.x + 2 * u * t * OVER.x + t * t * TO.x, u * u * FROM.y + 2 * u * t * OVER.y + t * t * TO.y, u * u * FROM.z + 2 * u * t * OVER.z + t * t * TO.z); };
    const at = way(k), on = way(k + 0.01), s = DRAGON_MS / 100000;
    if (!cried && k > CRY) {
      cried = true;
      useGameStore.getState().playSpatialSound?.('roar', [at.x, at.y, at.z], 0.85, 140, false);
      useGameStore.getState().triggerCameraShake?.(1.2);
    }
    if (!broken && k > BREAK) {
      broken = true;
      const s = useGameStore.getState(), mid = spot(0, 3.5, 0);
      s.triggerGPUSparks?.(new Vector3(mid.x, mid.y, mid.z), '#FFC460', 120, 'fireball');
      s.triggerCameraShake?.(2.4);
      s.playSpatialSound?.('stoneRoll', [mid.x, mid.y, mid.z], 0.7, 80);
    }
    return { at, v: { x: (on.x - at.x) / s, y: (on.y - at.y) / s, z: (on.z - at.z) / s } };
  },
};
