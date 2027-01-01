// roar.ts: the player turns into the beast. The press, the price and the time are decided in game/beastTransform.ts; the store says
// which form is worn (enterBeastForm, exitBeastForm); here the body changes its shape to fit.
import * as THREE from 'three';
import { GameMethods } from '../GameMethods.ts';
import { givePress } from '../input/inputState.ts';
import { aloft } from '../powers/soar.ts';
import { FORM_DURATION_SEC, decideTransform } from '../game/beastTransform.ts';
import { BASE_CAPSULE, BEAST_FORMS, elementForSpell } from '../game/beasts.ts';
import { ROAR_COST, canAfford } from '../game/ember.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
import { enterFormFitted, formHasRoom, restoreBaseFitted } from '../game/formFit.ts';
import { cutTransformCam, refuseFormSwap } from '../game/formRefusal.ts';
import { wornAdds } from '../game/relics.ts';
import { playNow } from '../game/worldClock.ts';
import { riding } from '../pets/ride.ts';
import { keyName } from '../input/pad.ts';
import type { GameState } from '../store/gameState.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { notifyDenied } from '../store/denyToast.ts';
import { unindexed } from './probe.ts';
import type { Frame, Self } from './self.ts';

/** A stinger repeats no sooner than this. */
const MOTIF_COOLDOWN_SEC = 10;
let lastMotif = -Infinity;
/** So long before a form ends they are told, so that nobody on wings falls out of the sky with no word of it; and whether they were. */
const ENDING_SEC = 4.5;
let told = false;
/** A form on the wing with nobody to fight lasts so many times as long: it was told that it ends while one was still on the way up. */
const ON_THE_WING = 2;

const formLasts = (s: GameState) => FORM_DURATION_SEC + wornAdds(s, 'roarSec'); // Ember Fang
/** How much of the beast's time is left, 1 to 0. */
export const beastLeft = (p: Self, f: Frame) => 1 - (f.verbNow - p.roar.activeSince) / formLasts(useGameStore.getState());
/** The form that is worn has at least `sec` more from now (Hungry Heart, powers/curseDeeds.ts). */
export function feedForm(p: Self, sec: number) {
  p.roar = { ...p.roar, activeSince: Math.max(p.roar.activeSince, playNow() / 1000 + sec - formLasts(useGameStore.getState())) };
}

/**
 * The roar, held. It is stepped while the player is dead as well, so that a charge in flight ends there and does not go off as they
 * rise. A press only the price refused is told so ('short'), and so is a roar whose price was spent before it landed ('unpaid').
 */
export function stepRoar(p: Self, f: Frame) {
  const roar = f.input.roar || p.roarAsked;
  const roarEdge = roar && !p.prevRoar;
  p.prevRoar = roar;
  const st = useGameStore.getState();
  const lasts = formLasts(st), wings = st.beastFormActive && aloft();
  if (wings && !st.fightSize) p.roar = { ...p.roar, activeSince: p.roar.activeSince + f.bodyDt * (1 - 1 / ON_THE_WING) };
  const { sm, action } = decideTransform(p.roar, {
    isBeast: st.beastFormActive,
    roar,
    roarEdge,
    active: f.live,
    alive: st.isAlive,
    now: f.verbNow,
    canEnter: !riding() && !GameMethods.ship?.aboard(),
    canPay: canAfford(st.ember, ROAR_COST), // read this frame, so the spend below is covered
    formDurationSec: lasts,
  });
  p.roar = sm;
  if (!sm.charging) p.roarAsked = false;
  const ends = st.beastFormActive && f.verbNow - sm.activeSince > lasts - ENDING_SEC;
  if (ends && !told) st.addNotification?.('notice.formEnding', 'warning');
  told = ends;
  if (action === 'startCharge') {
    // The camera draws back round the way they look now, so the mouse does not shake it.
    const way = new THREE.Vector3();
    p.camera.getWorldDirection(way);
    way.y = 0;
    if (way.lengthSq() > 1e-6) way.normalize(); else way.set(0, 0, -1);
    p.formCam = { active: true, t: 0, fwd: [way.x, 0, way.z], phase: 'reveal', back: 0 };
    st.setBeastCharging(true);
  } else if (action === 'enter') {
    // A form with no room where the player stands (the golem in a two-high tunnel) is refused before the price is paid.
    const element = elementForSpell(st.activeSpell);
    if (!formHasRoom(p.world, p.rapier, f.body, BEAST_FORMS[element], { unindexed: unindexed() })) {
      notifyDenied('no-room');
      cutTransformCam(p.formCam);
    } else if (st.enterBeastForm(element)) {
      p.roarPaid = st.spendEmber(ROAR_COST) ? ROAR_COST : 0;
      emit(EVENTS.verbUsed, 'roar');
      const at = st.playerPosition;
      if (st.playSpatialSound && at) {
        st.playSpatialSound('roar', [at.x, at.y, at.z], 1, 30);
        const now = performance.now() / 1000;
        if (now - lastMotif > MOTIF_COOLDOWN_SEC) {
          lastMotif = now;
          st.playSpatialSound('motifWildheart', [at.x, at.y, at.z], 1, 40);
        }
      }
    }
    st.setBeastCharging(false);
  } else if (action === 'cancel' || action === 'unpaid') {
    cutTransformCam(p.formCam);
    st.setBeastCharging(false);
    if (action === 'unpaid') notifyDenied('no-ember');
  } else if (action === 'short') {
    notifyDenied('no-ember');
  } else if (action === 'exitTimer' || action === 'exitManual') {
    st.exitBeastForm();
    if (wings) givePress('kite');
  }
}

/** The press that means it comes this soon after the one that was told so, and is no finger's double tap, s. */
const AGAIN_SEC = 2.5, TWITCH_SEC = 0.3;
/**
 * One press turns: the roar is held for as long as the change takes, however few frames that is. Turning back takes two: a full fire has paid
 * for the beast, and a new player pressed the button that had just made a dragon of them once more, and lost it after three seconds without a
 * word. So the first says how, and the next one does it. The second tap of the press that turned is neither.
 */
export function askRoar(p: Self) {
  const { beastFormActive, beastCharging } = useGameStore.getState(), now = playNow() / 1000;
  if (beastCharging || (beastFormActive && now - p.roar.activeSince < 1)) return false;
  if (beastFormActive) {
    const since = now - p.backAsked;
    if (since < TWITCH_SEC) return false;
    if (since > AGAIN_SEC) { p.backAsked = now; notifyDenied('beast-back', keyName('R')); return false; }
  }
  p.backAsked = -Infinity;
  p.roarAsked = true;
  return true;
}

/**
 * Hear the store's form change, and the body with it, once a change: `form` holds the one last acted on. A form put on waits for the
 * frame's sweep (`takeForm`). One taken off is undone at once, for a frame behind the death screen never comes to its sweep and would
 * leave the hero in the beast's shape. It must be heard after the frame that changed the form and before the next: React's effect may
 * come later than that, so a timeout asks too, and whichever is first does it.
 */
export function followForm(p: Self) {
  let form = useGameStore.getState().activeBeastForm;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const sync = () => {
    const next = useGameStore.getState().activeBeastForm;
    if (next === form) return;
    form = next;
    if (form) { p.pendingForm = BEAST_FORMS[form] || BASE_CAPSULE; return; }
    p.pendingForm = null;
    p.roarPaid = 0; // a form that ended before its swap ran: its price stays spent, as any ended form's does
    if (p.body.current) restoreBaseFitted(p.world, p.rapier, p.body.current, p.controller, { unindexed: unindexed() });
  };
  const unsubscribe = useGameStore.subscribe((state, prev) => {
    if (timer !== null || state.activeBeastForm === prev.activeBeastForm) return;
    timer = setTimeout(() => { timer = null; sync(); }, 0);
  });
  return { sync, stop: () => { unsubscribe(); if (timer !== null) clearTimeout(timer); } };
}

/** The form's shape, just before the sweep that will move it: a frame that skips the sweep skips the swap. Where nothing near fits any
 *  more (a block placed since the roar's own check), the form is refused and its price given back. */
export function takeForm(p: Self, f: Frame) {
  if (!p.pendingForm || !p.controller) return;
  const shape = p.pendingForm, paid = p.roarPaid;
  p.pendingForm = null;
  p.roarPaid = 0;
  if (enterFormFitted(p.world, p.rapier, f.body, shape, { unindexed: unindexed() })) p.controller.setApplyImpulsesToDynamicBodies?.(false);
  else refuseFormSwap(useGameStore.getState(), { paid, transformCam: p.formCam, notify: notifyDenied });
}
