// swing.ts: a press of the blade. The new fight (fight/playerFight.ts) times its own string and lands its own blows; what is worked out
// here is the blow from a saddle, in the water, in a beast's body, and until the fight's bodies have come.
import * as THREE from 'three';
import { GameMethods } from '../GameMethods.ts';
import { fightLine } from '../audio/fightLine.ts';
import { blowsOf, landNova, landStrike } from '../arms/strike.ts';
import { playerFight } from '../fight/playerFight.ts';
import { BEAST_FORMS, formMeleeCooldownMult, resolveFormMelee } from '../game/beasts.ts';
import { KICK_PROFILES, addKick, localToWorldKick } from '../game/cameraKick.ts';
import { getWeaponBaseDamage } from '../game/equipment.ts';
import { EVENTS, emit } from '../game/eventBus.ts';
import { cancelHeavy, isHeavyHeld, isHeavyReady, meleeRefusal } from '../game/heavyAttack.ts';
import { SWING_COOLDOWN_MS, endString, gateSwing, slashSweep, swingShape, takeBufferedSwing } from '../game/meleeString.ts';
import { noteSwing } from '../game/playerDeeds.ts';
import { SWORD_MOVES, weaponMoves } from '../game/weapons.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { solveMeleeDamage } from '../combat/damage.ts';
import type { Point } from '../types/place.ts';
import { wallAhead } from './probe.ts';
import type { Blow, Frame, Self } from './self.ts';

/** The view is thrown as the hand throws, `kind` of a verb's own profile. */
export function kickView({ camera, kick }: Self, kind: 'melee' | 'cast') {
  const way = new THREE.Vector3();
  camera.getWorldDirection(way);
  addKick(kick, localToWorldKick(way.x, way.z, KICK_PROFILES[kind]));
}

function landBlow(p: Self, s: Blow) {
  const body = p.body.current;
  if (!body) return;
  if (s.nova) { landNova(s, { body }); return; }
  landStrike(s, { camera: p.camera, body, wallAt: (dir: Point, reach: number) => wallAhead(p, dir, reach) });
}

export function swing(p: Self, opts?: { heavy?: boolean; bufferedStep?: number }) {
  const now = performance.now(), heavy = !!opts?.heavy;
  if (GameMethods.powers?.strikes(heavy)) { noteSwing(heavy ? 0 : 1, heavy); p.lastAttackTime = now; return; } // a dragon's jaws
  const store = useGameStore.getState();
  // A beast form's blow has its own cooldown, damage and spark; null is the hero's own body, which changes nothing.
  const beastEl = store.beastFormActive ? store.activeBeastForm : null;
  if (heavy && beastEl) {
    const { damage: raw } = solveMeleeDamage(store.getEffectiveAttributes(), getWeaponBaseDamage(store.equipment?.weapon, store.weaponTemper));
    const dealt = resolveFormMelee(raw, beastEl).dealt;
    if (GameMethods.beastPower?.(beastEl, dealt, p.camera)) { p.lastAttackTime = now; p.hands.show?.('melee', 400); }
    return;
  }
  if (playerFight.ready && !beastEl) {
    playerFight.hand.press(heavy ? 'heavy' : 'light');
    if (heavy) emit(EVENTS.verbUsed, 'heavy');
    p.lastAttackTime = performance.now();
    return;
  }
  // THE LIGHT STRING (game/meleeString.ts) owns a human light swing's cooldown, its buffer and its step, so lastAttackTime is not checked
  // as well: a 300 ms check in front of it would refuse every press inside the cooldown before it could buffer. A buffered press
  // (bufferedStep) has been through the string already, and is the tap of the hold the charge refusal would see: it skips both. While a
  // heavy charges the arm is drawn back, so no light swing is thrown. A charged release is exempt from the cooldown: a press handled late
  // and lifted soon after is a full charge on the finger. A beast form's swing keeps its own cooldown; a thrown heavy or a form's swing
  // ends the string and holds the next light swing 300 ms. The step is 0 for a heavy or a form's swing, -1 for none.
  const moves = beastEl ? SWORD_MOVES : weaponMoves(store.equipment?.weapon);
  const step = gateSwing(now, {
    heavy,
    moves,
    form: !!beastEl,
    bufferedStep: opts?.bufferedStep || 0,
    heavyHeld: isHeavyHeld(),
    refused: beastEl ? meleeRefusal(false, now, p.lastAttackTime, SWING_COOLDOWN_MS * formMeleeCooldownMult(beastEl)) : null,
  });
  if (step < 0) return;
  if (heavy) emit(EVENTS.verbUsed, 'heavy');
  const shape = swingShape(step, moves);
  kickView(p, 'melee');
  playerFight.act(heavy ? 'heavy' : `light${Math.min(3, Math.max(1, step))}`); // from the saddle or the water
  p.lastAttackTime = now;
  // Every committed swing whooshes, hit or miss; what it lands on sounds at the target.
  store.playAttackSounds?.(heavy);
  noteSwing(step, heavy);
  // The hand plays its sweep out on its own clock (game/meleeString.ts handSwing); the pose is dropped after.
  p.hands.show?.('melee', step ? slashSweep(step, moves).durationS * 1000 : 200);

  const { damage, isCrit } = solveMeleeDamage(store.getEffectiveAttributes?.() ?? { strength: 10, agility: 10 }, getWeaponBaseDamage(store.equipment?.weapon, store.weaponTemper));
  // The spark is the form's own element and not the spell in hand: spells can be turned through inside a form.
  const { dealt, sparkType } = resolveFormMelee(damage, beastEl);
  const blow: Blow = { moves, shape, heavy: heavy ? moves.heavy : null, dealt, isCrit, sparkType, last: true };
  // A full charge of Everfrost freezes everything about the player; otherwise the blow lands as the weapon swings, at
  // once or when its weight comes down (arms/strike.ts).
  if (heavy && moves.art === 'freeze' && store.frostCharge >= 1) blow.nova = true;
  for (const { s, at } of blow.nova ? [{ s: blow, at: 90 }] : beastEl ? [{ s: blow, at: BEAST_FORMS[beastEl].landMs }] : blowsOf(blow)) {
    if (at > 0) p.blows.push({ s, at: now + at });
    else landBlow(p, s);
  }
}

/** What ends a swing or a charge: lost input, and a form put on or off. And the tick that says a heavy is ready. */
export function settleSwing(p: Self, f: Frame) {
  if (!f.live || f.asBeast !== p.asBeast) cancelHeavy();
  p.asBeast = f.asBeast;
  if (!f.live || f.asBeast) endString(); // the light string is the human sword's, buffered press and all
  const ready = isHeavyReady(performance.now());
  if (ready && !p.heavyReady && !(playerFight.ready && fightLine.hear)) useGameStore.getState().playSpatialSound?.('heavyReady', f.at, 0.7, 8);
  p.heavyReady = ready;
}

/** The string's buffered press fires the frame its cooldown ends, and a blow lands when its weapon does. */
export function stepSwing(p: Self, f: Frame) {
  const bufferedStep = takeBufferedSwing(performance.now());
  if (bufferedStep) swing(p, { bufferedStep });
  const { blows } = p;
  if (!blows.length) return;
  if (!f.live || p.dodge.isActive) blows.length = 0; // a roll, or input lost, drops the blow on its way down
  else for (const b of blows.splice(0)) { if (performance.now() >= b.at) landBlow(p, b.s); else blows.push(b); }
}
