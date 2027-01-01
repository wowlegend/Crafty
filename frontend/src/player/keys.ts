// keys.ts: the keyboard, the mouse and the pointer lock, turned into what the player asks for. What is held goes into the intents
// (input/inputState.ts), which the frame reads and the touch pads write as well; what a press does at once is done here. The one click is
// routed to exactly one verb (input/verbRouter.ts), and the touch overlay and the controller go through the same three doors, which
// input/primaryInput.ts publishes to the store.
import { GameMethods } from '../GameMethods.ts';
import { registerTestHook } from '../devtest/testBridge.ts';
import { fightLook } from '../fight/fightView.ts';
import { playerFight } from '../fight/playerFight.ts';
import { turnView } from '../fight/viewPick.ts';
import { cancelHeavy } from '../game/heavyAttack.ts';
import { aimContext } from '../input/aimContext.ts';
import { installPrimaryMouse } from '../input/compatMouse.ts';
import { routeExpressVerb } from '../input/expressVerbs.ts';
import { keyOf } from '../input/bindings.ts';
import { padPlay, rumble } from '../input/gamepad.ts';
import { onGlass } from '../input/hands.ts';
import { buildKeyDown, buildKeyUp, holdBlock } from '../input/inHand.ts';
import { blockingSurfaceUp, isInputLive } from '../input/inputLive.ts';
import { clearHeldIntents, getInput, setActive, setIntent, type Intent } from '../input/inputState.ts';
import { onAway } from '../input/letGo.ts';
import { releasePointerLock } from '../input/pointerLock.ts';
import { installPrimaryInput } from '../input/primaryInput.ts';
import { actNear, takeAhead } from '../input/talk.ts';
import { routeMouseVerb, routeUse } from '../input/verbRouter.ts';
import { titleViewOn } from '../render/titleView.ts';
import type { GameState } from '../store/gameState.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { notifyDenied } from '../store/denyToast.ts';
import { waveOver } from '../world/standingWaveHere.ts';
import type { Self } from './self.ts';
import { swing } from './swing.ts';
import { drink } from './drink.ts';
import { greatFrom, watch } from '../fight/watch.ts';

const live = () => isInputLive(useGameStore.getState(), getInput().active);

/** What a key holds for as long as it is down. */
const HELD: Readonly<Record<string, Intent>> = { KeyW: 'moveF', KeyS: 'moveB', KeyA: 'moveL', KeyD: 'moveR', KeyX: 'snare', KeyC: 'forcePlace', KeyQ: 'hook', ShiftLeft: 'dodge' };

/** Listen for the player `p`; returns the way to stop. */
export function installKeys(p: Self): () => void {
  let castHeld = false; // the second button's own press began a spell, so its release ends one

  /** Eyes on the great one they fight, or off it again (fight/watch.ts): the key's, and the wheel's own button's. */
  const look = () => { if (watch.toggle(greatFrom(p.camera.position) !== null)) useGameStore.getState().playSpatialSound?.('bowNote', [p.camera.position.x, p.camera.position.y, p.camera.position.z], watch.on ? 2 : 1.33, 4); };
  const onDown = (e: KeyboardEvent) => {
    const first = !e.repeat, code = keyOf(e);
    // On a key of the player's own choosing the browser has its own use for it: Tab goes from button to button, and in Firefox a slash looks for words.
    if (code !== e.code && !e.metaKey && !e.ctrlKey && live()) e.preventDefault();
    if (/^Key[WASD]$/.test(code)) setIntent(HELD[code], true);
    // The hook: a press throws it, and holding the key past the bite lets go at the release (travel/hook.ts).
    if (code === 'KeyQ' && first) setIntent('hook', true);
    if (code === 'Space') {
      if (first) setIntent('kite', true);
      setIntent('jump', true);
    }
    // Held C: a right click places where it would open a chest or cast at a mob (input/verbRouter.ts). C, not Alt: on
    // Windows an Alt press and release dropped the pointer lock in Chromium before main@{#1577353} (bug 40734020), and
    // Firefox raises its menu bar on Alt. On macOS a key let go while Cmd is down sends no keyup (Mozilla bug 1299553),
    // so any keydown with Cmd or Ctrl down, the modifier's own included, lets go of C: a C pressed with one is copy.
    // Every key that does something with one is the browser's: Cmd+R spent a full fire in the blink before the page went.
    if (e.metaKey || e.ctrlKey) { setIntent('forcePlace', false); return; }
    if (code === 'KeyC') { setIntent('forcePlace', true); if (first && live()) buildKeyDown(); }

    if (first && live()) {
      // Only the press itself rolls, since Windows repeats a held Shift, and only in play, or a Shift pressed in a panel rolls as it closes.
      if (code === 'ShiftLeft') setIntent('dodge', true);
      else if (code === 'KeyV' && playerFight.able) turnView();
      else if (code === 'KeyL') look();
      else if (code === 'KeyR') GameMethods.powers?.awaken();
      else if (code === 'KeyZ' && !e.metaKey && !e.ctrlKey) drink();
      else if (code === 'KeyX' && !useGameStore.getState().binds) notifyDenied('bind-shut');
    }
    if (code === 'KeyX') setIntent('snare', true);
    if (titleViewOn()) return;
    if (code === 'KeyE' && live()) playerFight.guard(true, first);
    const express = routeExpressVerb(code, useGameStore.getState(), getInput().active);
    if (!express || !first || GameMethods.ship?.verb()) return;
    if (express === 'cast') GameMethods.powers?.press();
    else if (express === 'melee') {
      swing(p);
      primary.pressKey(e.timeStamp); // held on, it charges the heavy, counted from the keydown's own time
    }
  };

  const letGo = () => { clearHeldIntents(); cancelHeavy(); playerFight.guard(false); GameMethods.powers?.releaseAll(); };

  const onUp = (e: KeyboardEvent) => {
    const code = keyOf(e);
    if (code === 'KeyF') GameMethods.powers?.release();
    else if (/^Digit[1-4]$/.test(code)) GameMethods.powers?.release(Number(code[5]) - 1);
    // macOS sends no keyup for a key let go while Cmd is down (Mozilla bug 1299553): the player ran on by themselves until
    // W was pressed again. What is still held when Cmd comes up is let go here; a key really held repeats itself back.
    if (code === 'MetaLeft' || code === 'MetaRight') letGo();
    if (code === 'KeyT') primary.releasePrimary('key', e.timeStamp);
    if (code === 'KeyE') playerFight.guard(false);
    if (code === 'Space') { setIntent('kite', false); setIntent('jump', false); }
    if (code === 'KeyC') buildKeyUp();
    if (HELD[code]) setIntent(HELD[code], false);
  };

  const performVerb: NonNullable<GameState['performVerb']> = (button, by) => {
    if (button !== 0 && button !== 2) return;
    // The camera may still be the title's, coming down from above and behind: a second click on Start is not a verb.
    const body = p.body.current, store = useGameStore.getState();
    if (!live() || titleViewOn() || !body) return;
    if (GameMethods.ship?.verb()) return 'ship'; // her wheel in hand: a click is her gun's

    // The aim and the build ray's hit, by the same function the crosshair's state is.
    const { ctx, hit } = aimContext({ camera: p.camera, body, store, methods: GameMethods, now: performance.now(), forcePlace: getInput().forcePlace, fighting: (floor) => playerFight.foes.fights(floor) });
    // A chest, a neighbour or a mission's own thing before the hero is what the hand means, whatever is in it.
    if ((button === 2 || by === 'use') && !ctx.forcePlace && !(ctx.aimedMobDist < Infinity) && !playerFight.foes.fights(false) && takeAhead(store, p.camera)) return 'interact';
    let verb = by === 'use' ? routeUse(ctx) : routeMouseVerb(button, ctx);
    // Neither a giant nor a dragon digs, and nobody builds or opens a chest with paws or wings: there the second button throws the element in hand.
    const giant = !!GameMethods.powers?.body();
    if (button === 0 && giant) verb = 'attack';
    if (button === 2 && (giant || store.beastFormActive)) verb = by === 'use' ? 'none' : 'cast';
    // The second button guards while a foe is near, whatever ground it is aimed at, unless C asks for a block there; and is "use" the rest of the
    // time. A tap has nobody to let it go.
    if (button === 2 && by && by !== 'use' && (verb === 'cast' || verb === 'place' && !getInput().forcePlace) && playerFight.ready && playerFight.foes.faces(4.5) && !store.beastFormActive) { playerFight.guard(true); return 'guard'; }
    // The ice of the wave that never fell is no ground the build ray meets: a block meant for it went off as a spell at their own feet, and nobody heard why.
    if (button === 2 && !giant && !store.beastFormActive && (ctx.building || ctx.forcePlace) && ctx.terrainDist === Infinity && ctx.aimedMobDist === Infinity && waveOver(Math.floor(body.translation().x), Math.floor(body.translation().y), Math.floor(body.translation().z)) && p.camera.matrixWorld.elements[9]! > 0.3) { notifyDenied('ice-sheds'); return 'none'; }

    if (verb === 'attack') swing(p);
    else if (verb === 'cast') { castHeld = button === 2; GameMethods.powers?.press(); }
    else if (verb === 'mine') GameMethods.terrainVerbs?.mine(hit);
    else if (verb === 'place') { GameMethods.terrainVerbs?.place(hit); holdBlock(); }
    else if (verb === 'interact') GameMethods.terrainVerbs?.open(hit);
    if (verb === 'mine' || verb === 'place') { fightLook.workUntil = performance.now() + 3000; playerFight.act(verb === 'mine' ? 'dig' : 'place', verb === 'mine' ? 420 : 0); }
    return verb;
  };

  // A press swings at once, and held on an attack it charges the heavy the release throws (input/primaryInput.ts). Each input that holds
  // it is named, so another's release cannot end it, and each hands over its event's own time, which a stalled handler does not change.
  const primary = installPrimaryInput({
    performVerb,
    setState: useGameStore.setState,
    getState: useGameStore.getState,
    isInputLive: live,
    throwHeavy: () => swing(p, { heavy: true }),
    letGo: () => playerFight.hand.letGo(),
    rod: () => GameMethods.fishing,
    now: () => performance.now(),
  });
  // A tap on a screen is followed by a mouse press the browser makes up: installPrimaryMouse drops those echoes.
  const mouse = installPrimaryMouse({ pressPrimary: primary.pressPrimary, releaseHeavySwing: primary.releasePrimary, now: () => performance.now() });
  registerTestHook('readCompatMouse', () => ({ dropped: mouse.dropped(), presses: primary.presses(), verbs: primary.verbs() }));
  padPlay.heavy = (at) => { playerFight.hand.mean(); primary.pressKey(at); };
  padPlay.fight = playerFight;
  padPlay.near = () => { const s = useGameStore.getState(), a = s.fishing ? null : actNear(s); return s.fishing || (!!a && a.line !== 'ship.word.sky'); }; // she would come from anywhere: a tap calls her, and the button held is still the squad's
  playerFight.shake.felt = rumble;

  /** Input is live while the pointer is locked: the one place the player's loop hears of the lock. */
  const onLock = (e?: Event) => {
    const locked = !!document.pointerLockElement;
    // Called without an event as the player mounts. A lock already held then counts; no lock says nothing, since a
    // finger takes none, and it may have pressed Start while the scene was still downloading (ui/lazyScene.ts).
    // Nor does one let go as a finger comes to a laptop's glass: it plays on without.
    if (!locked && (!e || onGlass())) return;
    // Asked for before a surface went up, granted after it: with the lock held, nothing on that surface can be clicked.
    if (locked && blockingSurfaceUp(useGameStore.getState())) { releasePointerLock(); return; }
    setActive(locked);
    if (locked) useGameStore.getState().markGameStarted();
  };
  // A lock refused (Chrome's rest after Esc, a click that was no click) would leave input live with nothing to turn the view by.
  const onLockRefused = () => setActive(false);
  const onWheelDown = (e: MouseEvent) => { if (e.button === 1 && live()) { e.preventDefault(); look(); } };
  const onSecondUp = (e: MouseEvent) => {
    if (e.button !== 2) return;
    if (castHeld) { castHeld = false; GameMethods.powers?.release(); }
    playerFight.guard(false);
  };

  onLock();
  window.addEventListener('keydown', onDown);
  window.addEventListener('keyup', onUp);
  window.addEventListener('mouseup', onSecondUp);
  window.addEventListener('mousedown', onWheelDown);
  document.addEventListener('pointerlockchange', onLock);
  document.addEventListener('pointerlockerror', onLockRefused);
  const stay = onAway(letGo);
  return () => {
    window.removeEventListener('keydown', onDown);
    window.removeEventListener('keyup', onUp);
    window.removeEventListener('mouseup', onSecondUp);
    window.removeEventListener('mousedown', onWheelDown);
    document.removeEventListener('pointerlockchange', onLock);
    document.removeEventListener('pointerlockerror', onLockRefused);
    stay();
    mouse.remove();
    padPlay.heavy = padPlay.fight = padPlay.near = playerFight.shake.felt = null;
    primary.remove();
  };
}
