// PowersRig.tsx: the powers in the world: it puts their door in GameMethods, steps them once a frame on the world's clock, and
// draws them (fx/draw.ts). A lazy chunk (PowersSlot.tsx); the looks come with it for the renderer that draws.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import type { Mob } from '../ecs/entity.ts';
import type { Flat, Point } from '../types/place.ts';
import { mobsQuery } from '../ecs/world.ts';
import { EVENTS, on } from '../game/eventBus.ts';
import { GameMethods } from '../GameMethods.ts';
import { whoStruck } from '../game/whoStruck.ts';
import { worldDelta, worldNow } from '../game/worldClock.ts';
import { CREATURE_MODEL_URLS, loadCharacterModel } from '../render/characterModels.ts';
import { PooledLight } from '../render/lightPool.jsx';
import { useGameStore } from '../store/useGameStore.jsx';
import { getInput } from '../input/inputState.ts';
import { isInputLive } from '../input/inputLive.ts';
import { useHeldPowers } from './fx/held.ts';
import { makeFx } from './fx/draw.ts';
import type { Looks } from './fx/looks.ts';
import { fling, hang, stepBodies } from './bodies.ts';
import { bladeHolds, inHand } from './caster.ts';
import { lightUp, world, mayHold } from './deeds.ts';
import { CAST, LIGHT, type Cast } from './elements.ts';
import type { Heart } from './runes.ts';
import { arrived, awaken, clearMoments, dodging, done, down, dress, floats, hurt, killed, meets, met, onDragon, parried, replaces, sent, stepMoments, thrown, wake, type Blow } from './moments.ts';
import { plant } from './runes/wild.ts';
import { stepCarry } from './carry.ts';
import { awake, bonded, build, cursed, putOn, woken } from './build.ts';
import { nobodyThere } from './bondDeeds.ts';
import { guarded } from './curseDeeds.ts';
import { form, strides, type Strides } from './form.ts';
import { breath, flies, strikes } from './titan.ts';
import { WornDragon, type Flown } from './fx/WornDragon.tsx';
import { bears } from './ward.ts';
import { claim, win } from './won.ts';
import { wornRunes } from '../game/relics.ts';
import { greatIn } from '../game/wonders.ts';
import type { GameState } from '../store/gameState.ts';
import { giveLessons } from './lessons.ts';
import { watchFinds } from './finds.ts';
import { powersAsked } from './on.ts';
import { makeSolids } from './fx/solids.ts';
import { Shades } from './fx/Shades.tsx';
import { fooled, stepFields } from './fields.ts';
import { eye, readEye } from './eye.ts';
import { callOff, carryStep, clearSpells, held, hooks, playerBody, press, release, stepFlights, stepHeld, stepPatches, step } from './spells.ts';
import { clearStage, flights, glows, patches, pictures, runDue } from './stage.ts';
import { unleashed } from './unleashed.ts';
import { forget, shows, tellAgain, tells, type Told } from './mirror.ts';
import type { PlayerId } from '../net/messages.ts';
import { makeStructureProbe } from '../world/structureColliders.ts';
import { chilled, smoulder, touch, type Way } from './states.ts';
import { dropWalls, stepWalls } from './wall.ts';
import { skyWeather } from '../render/skyWeather.js';
import { openWaterFace } from '../world/openWater.ts';

export interface PowersDoor {
  /** An element's key, 0 to 3; none is the last one cast. */
  press(n?: number): void;
  release(n?: number): void;
  /** Nothing is held any more, and nothing is thrown: a panel opened, the window lost. */
  releaseAll(): void;
  down(b: Blow): boolean;
  /** `b` is the blow, where it is not the last to have come down. */
  meets(e: Mob, way: Way, b?: Blow): void;
  met(e: Mob, way: Way, b?: Blow): void;
  /** A heavy blow met the dragon. */
  onDragon(): void;
  done(landed: boolean, b?: Blow): void;
  dodging(on: boolean, way?: Flat): void;
  /** The player's blow that was held for, `held` stages long, has gone as far as its blade does, from the soles at `at` going `way` (unleashed.ts). */
  unleashed(held: number, at: Point, way: Flat): void;
  awaken(): boolean;
  /** The element whose great spell the player holds, or null: the body stands as it gathers (motion/casts.ts). */
  gathers(): Cast | null;
  /** A Heart is awake for `ms` as a gift, whichever the player wears. */
  wake(heart: Heart, ms: number): void;
  /** A blow of `by` was parried, or dodged at the last moment; `from` where it came from, when nobody's hand was on it. */
  parried(by: Mob | null, from?: Flat | null): void;
  /** A blow is about to land on the player with their guard down: whether a shade takes it (bondDeeds.ts nobodyThere). */
  slips(): boolean;
  /** The guard stopped one. */
  guarded(by: Mob | null): void;
  /** The feet stay where they are: no roll (the Planted Feet's price). */
  planted(): boolean;
  /** A friend has hung it in the air, or thrown it; this browser runs it. */
  hung(e: Mob, ms: number): void;
  flung(e: Mob, way: Way, size: number): void;
  /** The player hangs in the air among those a blow threw up. */
  floats(): boolean;
  /** The player had a part in beating it, and its Heart is theirs. */
  won(boss: 'dragon' | 'giant'): void;
  /** What is left of a wound for the player's health. */
  bears(damage: number): number;
  /** The attack key while the player is a dragon: true when it was the dragon's. */
  strikes(heavy: boolean): boolean;
  /** The way the dragon flies this frame, m/s, or null; and what a giant's legs change of the walk. */
  flies(yaw: number, pitch: number, live: boolean, wet: boolean, dt: number): Point | null;
  strides(): Strides | null;
  /** The Heart sleeps again, before its time: where the player goes now is no place for a giant. */
  rest(): void;
  /** How much of the awakened Heart's time is left, 1 to 0, or null while none is awake. */
  left(): number | null;
  /** The body the player has instead of their own, for a friend to see. */
  body(): 'giant' | 'dragon' | null;
  /** A blow met the likeness that stood in for the player (Decoy). */
  fooled(at: readonly [number, number, number]): void;
  /** What this player's powers put on stage since it was last asked, for friends' pages, and what a friend's page told of theirs (mirror.ts). */
  tells(): Told | null;
  tellAgain(): void;
  shows(id: PlayerId, told: Told): void;
  /** A friend left; with none named, all did. */
  forget(id?: PlayerId): void;
}

const SEEN_M = 55;
const _near: Mob[] = [];
const alight = (e: Mob, now: number) => (e.burnUntil ?? 0) > now || (e.chargedUntil ?? 0) > now || (e.wetUntil ?? 0) > now || (e.liftedUntil ?? 0) > now || chilled(e, now) > 0.15;

/** What render/lightPool.jsx hands back: a wish for a light, granted while it is one of the brightest near. */
interface Lamp { anchor: THREE.Object3D | null; color: THREE.Color; intensity: number; distance: number }
/** The lights a fight throws on the land: what flies, what burst, the hand that holds one. */
const LIGHTS = 3;

export function PowersRig({ looks }: { looks: Looks }) {
  const fx = useMemo(() => makeFx(looks), [looks]), solids = useMemo(makeSolids, []);
  const lights = useRef<(Lamp | null)[]>([]);
  const camera = useThree((s) => s.camera), physics = useRapier();
  const keep = useRef({ smoulder: 0, sky: 0, wasAlive: true });
  const drawHeld = useHeldPowers(looks);
  const { world: solid, rapier } = useRapier();
  useEffect(() => {
    GameMethods.wallBetween = makeStructureProbe(solid, rapier);
    return () => { delete GameMethods.wallBetween; };
  }, [solid, rapier]);
  // The dragon's body is two megabytes: only who wears its Heart fetches it. Another Heart put on in the air is for the next fire: this flight keeps its body.
  const winged = useGameStore((s) => s.runeBook.heart === 'dragon' || form.dragon > 0) || (powersAsked && build.heart === 'dragon');

  useEffect(() => {
    hooks.thrown = thrown;
    Object.assign(hooks, { arrived, replaces, sent, planted: plant });
    let key: number | null = null; // what the key with no number holds: tapping another element's own key meanwhile is not its end
    const door: PowersDoor = {
      press(n) { if (n === undefined) key = CAST.indexOf(inHand()); press(CAST[n ?? key!]); },
      release(n) { if (n !== undefined) release(CAST[n]); else if (key !== null) { release(CAST[key]); key = null; } },
      releaseAll: callOff, down, meets, met, onDragon, done, dodging, unleashed, awaken, wake, gathers: () => held.el, floats, parried, fooled, bears, strikes, flies, strides, won: win, guarded,
      slips: () => bonded('steel-many') && nobodyThere(),
      planted: () => cursed('rooted'),
      tells, tellAgain, shows, forget,
      rest() { awake.until = Math.min(awake.until, worldNow()); },
      left: () => (woken() ? (awake.until - worldNow()) / (awake.until - awake.from) : null),
      body: () => (woken('giant') ? 'giant' : woken('dragon') ? 'dragon' : null),
      hung(e, ms) { hang(e, ms, 'friend'); }, flung(e, way, size) { fling(e, { ...way, y: 0.12 }, 'friend', size); },
    };
    GameMethods.powers = door;
    const burnMob = GameMethods.burnMob = (e: Mob, amount = 1) => { lightUp(e, 'fire', 'player', amount); };
    const offs = [
      giveLessons(),
      watchFinds(),
      // A friend's kill near by is paid as this player's own; for a rune to answer it, they had a hand in it.
      on(EVENTS.mobKill, (_type, _at, source, e) => { if (e?.fought && (source === 'player' || source === 'player-dot')) killed(e); }),
      on(EVENTS.playerHurt, (from, amount) => { hurt(whoStruck(String(from)), amount); }),
    ];
    return () => {
      if (GameMethods.powers === door) delete GameMethods.powers;
      if (GameMethods.burnMob === burnMob) delete GameMethods.burnMob;
      for (const off of offs) off();
      Object.assign(hooks, { thrown: () => false, arrived() {}, replaces: () => false, sent() {}, planted() {} });
      clearSpells(); clearMoments(); forget(); clearStage();
      fx.dispose(); solids.dispose();
    };
  }, [fx, solids]);
  useEffect(() => () => dropWalls(physics), [physics]);

  // What the player wears is the book's, unless the address names it (build.ts wearNamed), and the relic's own rune.
  useEffect(() => {
    const change = (s: GameState, p?: GameState) => {
      if (!powersAsked && s.runeBook !== p?.runeBook) dress(() => putOn(s.runeBook));
      if (s.bossTier !== p?.bossTier || s.missions !== p?.missions || s.runeBook !== p?.runeBook) claim(s);
      if (s.equipment !== p?.equipment || s.relicTiers !== p?.relicTiers || s.wonders !== p?.wonders) dress(() => { build.relics = wornRunes(s); build.wonders = greatIn(s.wonders, s.equipment.weapon); });
    };
    change(useGameStore.getState());
    return useGameStore.subscribe(change);
  }, []);

  // The pack's giants are fetched while its Heart is worn, and not as they are called.
  const pack = useGameStore((s) => (s.runeBook.heart === 'pack' || (powersAsked && build.heart === 'pack') ? s.fieldGuide.bound.join() : ''));
  useEffect(() => { for (const type of pack.split(',')) { const url = CREATURE_MODEL_URLS[type]; if (url) void loadCharacterModel(url); } }, [pack]);

  useFrame((_, delta) => {
    const dt = worldDelta(delta), now = worldNow(), s = useGameStore.getState();
    readEye(camera, playerBody()?.translation() ?? null);
    // The key's release may have gone to another window, so what is held goes with the input.
    if (!isInputLive(s, getInput().active) || GameMethods.ship?.steering()) callOff();
    if (!s.isAlive && keep.current.wasAlive) { clearSpells(); clearMoments(); }
    keep.current.wasAlive = s.isAlive !== false;
    if (dt > 0) {
      carryStep();
      stepCarry();
      stepHeld(dt);
      stepMoments(dt);
      stepFields(dt);
      stepFlights(dt);
      stepPatches();
      stepWalls(physics);
      stepBodies(dt, world);
      runDue();
      keep.current.smoulder += dt;
      if (keep.current.smoulder > 0.2) {
        for (const e of [...mobsQuery.entities]) if (alight(e, now)) smoulder(e, world, keep.current.smoulder);
        keep.current.smoulder = 0;
      }
      keep.current.sky += dt;
      if (keep.current.sky > 0.5) { keep.current.sky = 0; soak(); }
    }
    _near.length = 0;
    for (const e of mobsQuery.entities) if (alight(e, now) && e.position.distanceToSquared(camera.position) < SEEN_M * SEEN_M) _near.push(e);
    fx.step(camera, dt, _near);
    drawHeld(fx, dt);
    fx.send();
    solids.step();
    shine(lights.current, now);
  });

  return (
    <>
      <primitive object={fx.group} />
      <primitive object={solids.group} />
      <Shades />
      {winged && <WornDragon read={readSelf} mouth={(at) => { form.mouth = at; }} />}
      {Array.from({ length: LIGHTS }, (_, i) => <PooledLight key={i} ref={(l: Lamp | null) => { lights.current[i] = l; }} intensity={0} distance={14} decay={1.6} />)}
    </>
  );
}

/** Rain wets whoever has no roof, and water whoever stands in it: each where it is run. */
function soak() {
  const rain = skyWeather.rain > 0.25;
  for (const e of mobsQuery.entities) {
    if (!mayHold(e) || e.dyingUntil || e.remote) continue;
    const { x, y, z } = e.position;
    const face = GameMethods.mission?.waterFace(x, y, z) ?? openWaterFace(x, y, z, (up) => (GameMethods.castWorldRay?.({ x, y: y + 0.5, z }, { x: 0, y: 1, z: 0 }, up) ?? null) !== null);
    const wade = face !== null && face > y - 0.2;
    const roofed = () => (GameMethods.castWorldRay?.({ x, y: y + 1.6, z }, { x: 0, y: 1, z: 0 }, 24) ?? null) !== null;
    if (wade || (rain && Math.random() < 0.35 && !roofed())) touch(e, 'water', world, 'world');
  }
}

/** The strongest things on stage light the ground about them. */
function shine(lights: (Lamp | null)[], now: number) {
  let n = 0;
  const flares = useGameStore.getState().reducedMotion ? 4 : 11;
  const put = (x: number, y: number, z: number, el: keyof typeof LIGHT, k: number, reach: number) => {
    const l = lights[n];
    if (!l?.anchor || k <= 0) return;
    n += 1;
    l.anchor.position.set(x, y, z);
    l.color.set(LIGHT[el].glow);
    l.intensity = k;
    l.distance = reach;
  };
  for (let i = pictures.length - 1; i >= 0 && n < LIGHTS; i--) {
    const p = pictures[i], u = (now - p.at) / p.life;
    if (p.calm === 'faint' || p.calm === 'dark') continue;
    if (p.kind === 'flash' || p.kind === 'arrive' || p.kind === 'bolt' || (p.kind === 'burst' && p.el !== 'steel')) put(p.tx ?? p.x, (p.ty ?? p.y) + 0.6, p.tz ?? p.z, p.el, flares * Math.min(2.4, p.r) * (1 - u) ** 2, 8 + 1.5 * p.r);
  }
  for (const f of flights) if (n < LIGHTS && f.el !== 'steel' && (f.theirs === undefined || f.shown)) put(f.x, f.y, f.z, f.el, (f.kind === 'ball' ? 22 : 12) * glows(f, now), 11);
  if (n < LIGHTS && held.el && !step.on) { const e = bladeHolds() ?? 'fire'; const h = eyeHand(); put(h.x, h.y, h.z, held.el ?? e, held.el === 'fire' && held.own ? 18 : 6, 12); }
  for (const p of patches) if (n < LIGHTS && p.el === 'fire') put(p.x, p.y + 1, p.z, 'fire', 9 + 2 * Math.sin(now * 0.013 + p.seed * 9), 9);
  for (; n < LIGHTS; n++) { const l = lights[n]; if (l) l.intensity = 0; }
}
const _self: Flown = { on: 0, x: 0, y: 0, z: 0, yaw: 0, vx: 0, vy: 0, vz: 0, breathes: false, threwAt: 0 };
function readSelf(): Flown | null {
  const p = form.dragon > 0 ? playerBody()?.translation() : null;
  if (!p) return null;
  return Object.assign(_self, { on: form.dragon, threwAt: form.threwAt, x: p.x, y: p.y, z: p.z, yaw: Math.atan2(-eye.dir.x, -eye.dir.z), vx: form.vx, vy: form.vy, vz: form.vz, breathes: breath.on });
}
const _h = new THREE.Vector3();
const eyeHand = () => _h.copy(eye.hand).addScaledVector(eye.dir, 1.5);
