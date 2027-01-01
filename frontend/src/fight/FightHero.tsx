// FightHero.tsx: the player's own body: seen whole from behind the shoulder, whatever it does, and through its own eyes as the two arms that hold
// the weapon in a fight. It poses the body, draws what a blow leaves in the air, and sounds it.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal, useFrame } from '@react-three/fiber';
import type { RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { sizeOf } from '../audio/bodies.ts';
import { fightLine } from '../audio/fightLine.ts';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import type { Mob } from '../ecs/entity.ts';
import { registerTestHook } from '../devtest/testBridge.ts';
import { mobsQuery } from '../ecs/world.ts';
import { bossCombat } from '../game/bossCombat.ts';
import { damageBy } from '../arms/bladeBooks.ts';
import { GameMethods } from '../GameMethods.ts';
import type { Stance } from '../arms/strike.ts';
import { getWeaponBaseDamage } from '../game/equipment.ts';
import { HEROES, useOwnHero } from '../game/heroes.ts';
import { weaponMoves, type Moves } from '../game/weapons.ts';
import { marksOn } from '../game/plus.ts';
import { realDelta, worldDelta, worldNow } from '../game/worldClock.ts';
import { rideNow } from '../pets/ride.ts';
import { travelPose } from '../travel/travel.ts';
import { FriendKite } from '../travel/FriendKite.tsx';
import { swatchOf, useOwnLook } from '../game/looks.ts';
import { OWN, danceOf, dances, isDancing } from '../game/dances.ts';
import { teachDances, teachWords } from '../motion/heroMoves.ts';
import { makeHero, stepLoose, useHero, type Hero } from '../render/heroBody.tsx';
import { lightHero } from '../render/heroLight.ts';
import { drawAs } from '../render/characterInstance.ts';
import { ArmourWorn, HELD, useArmour } from '../render/ArmourWorn.tsx';
import { armourLook, inHat, inStyle } from '../game/armour.ts';
import { faceAwake, faceView } from '../game/faceView.ts';
import { HeldBlock } from '../render/HeldBlock.tsx';
import { HeldOutside } from '../render/HeldOutside.tsx';
import { axeAway } from '../arms/armsWorld.ts';
import { MobRealMaterial } from '../render/MobRealMaterial.jsx';
import { makeLightRequest, registerPooledLight } from '../render/lightPool.jsx';
import { lanternLit, ownLantern } from '../render/lantern.ts';
import { skyLevel } from '../render/skyLight.js';
import { titleViewOn } from '../render/titleView.js';
import { bladeBurns } from '../powers/caster.ts';
import { heldBlade } from '../render/heldItems.ts';
import { form } from '../powers/form.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { dragonFoe } from './dragonFoe.ts';
import { fightEffects } from './effects.ts';
import { wrap } from './fighter.ts';
import { fightLook, grip, handsAt, handsNow, stepOutBetweenFrames } from './fightView.ts';
import { heedable } from './heedable.ts';
import { Heeds } from './heeds.ts';
import { HeroLife } from './heroLife.ts';
import { slowMoAllowed } from '../game/slowMo.ts';
import { subscribeMobKill } from '../game/mobKillBus.ts';
import { inSession } from '../net/role.ts';
import { Ghosts } from './ghosts.ts';
import { holdsBack } from './holding.ts';
import { kitOf } from './heroKit.ts';
import { viewNow } from './viewPick.ts';
import { Crowd } from './crowd.ts';
import { OwnArms } from './ownArms.ts';
import { RodArms } from './rodArms.ts';
import { fishPose } from '../fishing/fishPose.ts';
import { playerFight } from './playerFight.ts';
import { onFriendBlow } from './friendFight.ts';
import type { Whose } from '../game/flashes.ts';
import { maySound } from '../net/gentle.ts';
import { bearerOf, bodyYaw } from '../net/carry.ts';
import { me as player } from '../net/players.ts';
import { behind, onBlow, type Landed } from './strike.ts';
import type { Feel } from './scrape.ts';
import { onThud, thud } from './thuds.ts';
import { earthAt } from './earth.ts';
import { bodySizeOf, slams } from '../game/mobSlide.ts';
import { drawnBody } from './seen.ts';
import { Underfoot } from './underfoot.ts';
import { seaFaceAt } from '../world/seaFace.ts';
import { barkOf } from '../world/chop.ts';
import { groundAt } from '../motion/ground.ts';
import { getInput } from '../input/inputState.ts';
import { ARMFULS, GATHERS } from '../motion/casts.ts';
import type { Told } from '../motion/life.ts';
import type { Triple } from '../types/place.ts';

const HELD_SIZE = 1.15;
/** How long before the dragon's blow lands its glint shows, ms: it is a heavy one. */
const DRAGON_GLINT_MS = 420;
/** The soles are this far under the body's middle, and the eye this far over them. */
const SOLES_M = 0.95, EYE_M = SOLES_M + EYE_HEIGHT_M;
const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _e = new THREE.Vector3(), _eye = new THREE.Vector3(), _at = new THREE.Vector3();
const IDENTITY = new THREE.Matrix4();

interface Props { body: React.RefObject<RapierRigidBody | null>; wallAt: Stance['wallAt']; feel?: Feel }
export default function FightHero({ body, wallAt, feel }: Props) {
  const own = useOwnHero((s) => s.hero), gltf = useHero(own);
  return gltf && <Traveller key={gltf.scene.uuid} colour={HEROES[own].cloth} gltf={gltf} body={body} wallAt={wallAt} feel={feel} />;
}

/** How much further than its kind the weapon in hand reaches: a giant, and the pike, which goes a metre past any other spear and past every great sword. */
const longOf = (m: Moves) => (m.giant ? 1.35 : 1) * (m.art === 'longreach' ? 1.8 : 1);
/** What the player builds with is in the hand, and the weapon is put by: on their own feet, in their own body, with no blow a moment ago and none to guard. */
const builds = () => {
  const { building, riftPowers, missionShot, isAlive } = useGameStore.getState(), { move, guard, reaction } = playerFight.me;
  return building > 0 && !riftPowers && !missionShot && isAlive !== false && !playerFight.doing && fishPose.rod <= 0 && form.tall < 1.1 && !move && !guard.up && !reaction && playerFight.clock - playerFight.busy > 1;
};
/** What is not in the hand now: an axe on its way, or anything while the hand holds a rod or a block. */
const thrown = () => fishPose.rod > 0 || builds() || axeAway(weaponMoves(weaponNow()).name);
const weaponNow = () => useGameStore.getState().equipment?.weapon as string | undefined;
const markNow = () => { const s = useGameStore.getState(); return marksOn(s.weaponTemper, s.equipment?.weapon); };

/** The block on `fist`, where the weapon would be: as large as reads from behind, and less of it before the hero's own eyes. Upright where `carry` holds it (rodArms.ts). */
const BLOCK_M = 0.23, BLOCK_AT: Triple = [-0.02, 0.04, 0.146], UPRIGHT: Triple = [0.855, 0.41, 0.334];
function BlockInHand({ fist }: { fist: THREE.Object3D }) {
  const block = useGameStore((s) => (s.building ? s.selectedBlock : null)), held = useRef<THREE.Group>(null);
  useFrame(() => { const g = held.current; if (g) { g.visible = builds(); g.scale.setScalar(fightLook.out > 0.35 ? 1 : 0.7); } });
  return block && createPortal(<group ref={held} position={BLOCK_AT} rotation={UPRIGHT}><HeldBlock blockId={block} size={BLOCK_M} at={[0, 0, 0]} shadow /></group>, fist as unknown as THREE.Scene);
}

function Traveller({ gltf, colour, body, wallAt, feel }: Props & { gltf: GLTF; colour: string }) {
  const hero = useMemo(() => makeHero(gltf, colour), [gltf, colour]);
  const { tall } = HEROES[useOwnHero((s) => s.hero)];
  const fx = fightEffects(), ghosts = useMemo(() => new Ghosts(hero.skeleton, hero.geometry), [hero]);
  useEffect(() => () => { ghosts.dispose(); hero.dispose(); }, [ghosts, hero]);
  const dyes = useOwnLook((s) => s.look);
  useLayoutEffect(() => hero.paint(dyes, colour), [hero, dyes, colour]);
  const group = useRef<THREE.Group>(null), whole = useRef<THREE.SkinnedMesh>(null), plates = useRef<THREE.Group>(null), arms = useRef<THREE.SkinnedMesh>(null);
  const dressed = useGameStore((s) => inStyle(inHat(armourLook(s.equipment), dyes.hat), dyes.style)), { worn, geometry: seen } = useArmour(hero, dressed, true);
  const own = useMemo(() => ({ arms: new OwnArms(hero.root), crowd: new Crowd(), rod: new RodArms(hero.root, { L: hero.fistL, R: hero.fistR }), lift: -(hero.root.getObjectByName('root')?.position.y ?? 0) }), [hero]);
  const armGeometry = useMemo(() => OwnArms.only({ skeleton: hero.skeleton } as THREE.SkinnedMesh, hero.geometry), [hero]);
  const [style, setStyle] = useState(() => weaponMoves(weaponNow()).style), [long, setLong] = useState(() => longOf(weaponMoves(weaponNow())));
  const moving = useRef<HeroLife | null>(null), wound = useRef(new WeakMap<Mob, number>()), dragonTold = useRef(0), was = useRef({ yaw: 0, pitch: 0, vx: 0, vz: 0, turn: NaN, thrown: false, faced: null as number | null, dressed: '', armed: 0, holds: NaN as unknown as string | undefined });
  const [under] = useState(() => new Underfoot());
  const [heeds] = useState(() => new Heeds());
  const [kite] = useState(() => ({ glide: 0, speed: 0, vy: 0 })), told = useRef<Told>({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, ground: true });

  // The moves of what is in hand.
  useEffect(() => {
    let on = true;
    void kitOf(gltf.scene, style, long).then((kit) => {
      if (!on) return;
      moving.current = new HeroLife(hero.root, kit.motion, playerFight.bend);
      playerFight.kit = kit;
      const books = damageBy(body, wallAt);
      playerFight.books = books;
      dragonFoe.hurt = books.dragon;
      if (!playerFight.foes.greats.includes(dragonFoe)) playerFight.foes.greats.push(dragonFoe);
      playerFight.me.answers = kit.moves;
      playerFight.me.move = null;
    }, (e: unknown) => console.warn('[fight] no moves', e));
    return () => { on = false; };
  }, [gltf, hero, style, long, body, wallAt]);
  useEffect(() => { const off = stepOutBetweenFrames(); return () => { off(); playerFight.kit = null; grip.R = null; }; }, []);

  useEffect(() => {
    fx.lies = { earth: earthAt, floor: (x, z, y) => { const f = groundAt(x, z, y + 0.8) ?? y; return Math.abs(f - y) < 2 ? f : y; } };
    fx.reached = (f, stage) => { fightLine.hear?.gathers(stage, f === playerFight.me ? playerFight.style : 'sword', f === playerFight.me ? null : [f.x, f.y + 1, f.z]); };
    return () => { fx.reached = null; };
  }, [fx]);
  const [lamp] = useState(() => ({ ...makeLightRequest(), anchor: new THREE.Object3D(), color: new THREE.Color('#fff1e0'), distance: 7, decay: 1.6 }));
  useEffect(() => { const off = [registerPooledLight(fx.lamp), registerPooledLight(lamp)]; return () => { ownLantern.carried = false; for (const f of off) f(); }; }, [fx, lamp]);

  // What lands is seen and heard.
  useEffect(() => { const seen = (l: Landed, whose: Whose | null = 'blow', heard = true) => {
    fx.landed(l, earthAt(l.to.x, l.to.y, l.to.z), whose);
    if (l.answer === 'dodged' && l.to === playerFight.me) ghosts.begin();
    const hear = fightLine.hear, { at, kind, force } = l.blow, place: [number, number, number] = [at.x, at.y, at.z], mine = l.to === playerFight.me, steel = mine || l.to.side === 0 && l.answer !== 'hit' && l.answer !== 'broke';
    if (!hear || !heard || (mine && (l.answer === 'hit' || l.answer === 'broke'))) return; // the hurt itself is the store's to sound
    const mob = mine ? null : (mobsQuery.entities as readonly Mob[]).find((e) => e.id === l.to.id);
    // A giant's fist on a blade rings a step deeper than a husk's.
    hear.contact({ kind, force: l.answer === 'guarded' && behind(l.by) > 1.5 ? 3 : force }, steel ? 'metal' : l.to.material, l.answer, place, mob ? sizeOf(mob.type) : l.to.mass > 3 ? 2.6 : 1, l.by === playerFight.me ? bladeBurns() : null);
  }, off = [onBlow((l) => { seen(l); }), onFriendBlow((l, lit) => { seen(l, lit ? 'theirs' : null, maySound()); })]; return () => { for (const f of off) f(); }; }, [fx, ghosts]);

  // The last of them falls slowly, where nobody else's clock runs with this one.
  useEffect(() => {
    playerFight.ours.ends = (at, dir) => {
      const st = useGameStore.getState(), now = performance.now(), { trail } = weaponMoves(weaponNow());
      fx.finale(at, dir, trail ? new THREE.Color(trail).toArray() as [number, number, number] : undefined);
      if (!inSession() && slowMoAllowed(now, st.slowMoStart, st.juiceIntensity ?? 1)) st.triggerSlowMo(now + 90);
    };
    const off = subscribeMobKill((_type, _at, _source, e) => { if (e?.remote) playerFight.ours.fallen(e); });
    return () => { playerFight.ours.ends = null; off(); };
  }, [fx]);

  // The blade meets a tree, a boulder or a wall: chips or sparks, and its own sound.
  useEffect(() => {
    playerFight.edge.feel = feel ?? null;
    playerFight.edge.grazed = (met, move) => {
      const { at, of, tree } = met, force = Math.min(3, move.blow.force) as 1 | 2 | 3;
      fx.scraped(met, playerFight.me.y, force, earthAt(at.x, at.y, at.z), tree && Math.random() < 0.5 ? barkOf(tree.kind) : undefined);
      if (tree) { const { me } = playerFight, far = Math.hypot(tree.x - me.x, tree.z - me.z) || 1; GameMethods.trees?.strike(tree.x, tree.z, (tree.x - me.x) / far, (tree.z - me.z) / far); }
      fightLine.hear?.contact({ kind: move.blow.kind, force }, of === 'stone' ? 'stone' : 'bark', of === 'stone' ? 'immune' : 'hit', [at.x, at.y, at.z], 1);
    };
    return () => { playerFight.edge.feel = null; playerFight.edge.grazed = null; };
  }, [fx, feel]);

  // What comes down heavily throws up the ground, and who stands near feels it.
  useEffect(() => onThud(({ at, weight, wall, loud, rolls, hot }) => {
    const earth = earthAt(at.x, at.y, at.z);
    fx.thud(at, weight, wall, earth);
    if (rolls) fx.shock(at, rolls, (x, z) => { const f = groundAt(x, z, at.y + 0.8); return f !== null && Math.abs(f - at.y) < 2 ? f : null; }, hot, earth);
    const { me } = playerFight, near = Math.max(0, 1 - Math.hypot(at.x - me.x, at.z - me.z) / 9), force = Math.max(1, Math.min(5, Math.round(1.4 + weight * 1.3))) as 1 | 2 | 3 | 4 | 5;
    if (loud) { if (wall) fightLine.hear?.wall(force, [at.x, at.y, at.z]); else fightLine.hear?.fall(force, [at.x, at.y, at.z]); }
    if (near && weight > 0.7) playerFight.shake.quake(0.3 * weight * near);
  }), [fx]);
  // A wall is as hard as a blow: whoever is thrown against one is hurt by it, and stands there dazed.
  useEffect(() => {
    slams.hear = (e, left, way) => {
      const h = bodySizeOf(e)[1], at = { x: e.position.x + way.x * 0.4, y: e.position.y - 0.55 + h * 0.6, z: e.position.z + way.z * 0.4 };
      thud({ at, weight: Math.min(2.6, 0.7 + left * 0.7), wall: { x: -way.x, y: 0, z: -way.z }, loud: true });
      const wnow = worldNow(), st = useGameStore.getState();
      if (!(e.health > 0) || e.remote || wnow - (e.slammedAt ?? -1e9) < 900) return;
      e.slammedAt = wnow;
      // As much as a good cut of the weapon in hand, and never much of a small one's life: a boss is no weaker for the wall behind it.
      GameMethods.damageMob?.(e.id, Math.max(1, Math.round(Math.min(e.maxHealth * 0.14, getWeaponBaseDamage(st.equipment?.weapon, st.weaponTemper) * Math.min(1.6, 0.5 + left * 0.4)))), 'physical', 'player-blade');
      e.staggerUntil = Math.max(e.staggerUntil ?? 0, wnow + 1100);
    };
    return () => { slams.hear = null; };
  }, []);

  useEffect(() => { // in braces: an arrow that gives the call back keeps it in the shipped game
    registerTestHook('readFight', () => {
      const { me } = playerFight, { move } = me;
      return { ready: playerFight.ready, move: move?.clip ?? '', reaction: me.reaction?.kind ?? '', guard: me.guard.up, out: fightLook.out };
    });
  }, []);

  useFrame((state, frameDelta) => {
    const g = group.current, rb = body.current, rec = moving.current, st = useGameStore.getState();
    if (!g || !rb || !rec) return;
    const { me } = playerFight, camera = state.camera as THREE.PerspectiveCamera, real = realDelta(frameDelta), w = was.current;
    // On the bag's page they turn to whoever plays them, and breathe though the world stands.
    const faces = faceView.on, dt = !faces ? worldDelta(frameDelta) : faceAwake() ? real : worldDelta(frameDelta);
    const now = weaponNow(), m = weaponMoves(now);
    if (faces && now !== w.holds) w.armed = ARMED_S;
    if (now !== w.holds) { w.holds = now; fx.wields(playerFight.me, m.trail, m.art); }
    if (m.style !== style) setStyle(m.style);
    if (longOf(m) !== long) setLong(longOf(m));
    const shows = !st.beastFormActive && form.dragon < 0.5 && (!st.missionShot || !!st.missionShot.hero) && !titleViewOn() && !GameMethods.ship?.seenFromOutside();
    // The roar's camera sees them from outside once it has left the head; on its way, seen from behind before and after, there are no arms to see.
    const { staged } = fightLook, eye = rb.nextTranslation(), away = !!st.missionShot || staged && camera.position.distanceTo(_v.set(eye.x, eye.y + EYE_HEIGHT_M, eye.z)) > 0.8;
    const outside = fightLook.out > 0.35 || away || faces, alive = st.isAlive !== false;
    ownLantern.carried = shows;
    const size = outside ? form.tall / tall : 1; // the arms hang from the eye, which is as low as somebody small stands
    g.visible = shows && (outside || (playerFight.ready && alive && !(staged && viewNow() === 'behind'))); // off its own feet, in its own eyes, the old hands hold the weapon
    fx.group.visible = !st.missionShot && !titleViewOn();
    fx.without = form.tall < 1.1 && form.dragon < 0.5 ? null : playerFight.me; // a giant's blows are drawn by the powers (powers/titan.ts), a friend's beside it here
    g.scale.setScalar(size);
    fx.lit.level = Math.max(0.16, skyLevel.value); fx.bright = st.juiceIntensity ?? 1;
    handsAt(g.visible);
    grip.R = g.visible ? hero.fistR : null; grip.bare = thrown();
    // A lamp is held up beside the lens: what they put on is to be seen.
    lamp.intensity = faces && g.visible ? LAMP * Math.max(FILL, 1 - skyLevel.value) : 0;
    if (lamp.intensity) { const { lens } = faceView, x = lens.x - eye.x, z = lens.z - eye.z, far = Math.hypot(x, z) || 1; lamp.anchor.position.set(eye.x + (x * 2 + z * 1.1) / far, eye.y + 1.5, eye.z + (z * 2 - x * 1.1) / far); }
    if (!g.visible) { fx.update(real, camera); ghosts.step(real, fx.bright, false); return; }
    whole.current!.visible = outside;
    hero.lantern!.shown = outside;
    hero.lantern!.glow(real, lanternLit());
    for (const m of plates.current!.children[0]?.children ?? []) m.visible = outside || m.name === HELD;
    arms.current!.visible = !outside;

    // How it goes over the ground.
    const p = rb.nextTranslation(), h = Math.max(real, 1e-3), soles = p.y - SOLES_M, view = camera.rotation.y + Math.PI;
    const goes = under.step(p, playerFight.shell), vx = under.x / h, vz = under.z / h, k = 1 - Math.exp(-real * 14);
    if (goes && Math.hypot(vx, vz) < 40) { w.vx += (vx - w.vx) * k; w.vz += (vz - w.vz) * k; }
    w.turn += under.turned; rec.body.yaw += under.turned; if (w.faced !== null) w.faced += under.turned;
    const speed = Math.hypot(w.vx, w.vz), { doing, deed } = playerFight, gathers = GameMethods.powers?.gathers() ?? null, t = playerFight.foes.target, foe = t && !t.dead ? t : null, wnow = worldNow();
    // From behind, the body runs the way it goes, faces whom it fights, what its hands are at or what it climbs, and stands as it stopped.
    const fights = !faces && (!!me.move || !!me.reaction || me.guard.up || !!foe), works = !!gathers || !!deed && wnow - deed.at < 700 || fishPose.rod > 0;
    const bearer = doing === 'ride' && st.carries ? bearerOf(player().id) : null;
    if (Number.isNaN(w.turn)) w.turn = rec.body.yaw = faces ? me.yaw : view;
    w.turn = doing === 'climb' && outside ? travelPose.heading + Math.PI : !outside || fights ? me.yaw : doing === 'ride' ? (rideNow().on ? rideNow().heading + Math.PI : bearer !== null ? (bodyYaw.get(bearer) ?? view - Math.PI) + Math.PI : view) : works ? view : speed > (steered() && playerFight.clock - playerFight.busy > 0.6 ? 0.7 : 2.5) ? Math.atan2(w.vx, w.vz) : w.turn; // a step back out of a lunge, or a slip on a slope, turns nobody
    // The hook leaves the off hand with a throw.
    if ((travelPose.line > 0) !== w.thrown) { w.thrown = travelPose.line > 0; if (w.thrown && travelPose.mode !== 'haul') playerFight.act('throw', 0, 1.6); }
    const say = told.current;
    say.x = under.walked.x; say.y = soles; say.z = under.walked.z; say.yaw = w.turn;
    say.vx = outside ? w.vx / size : 0; say.vz = outside ? w.vz / size : 0; say.vy = playerFight.rises;
    say.ground = !outside || playerFight.grounded; say.doing = outside ? doing : ''; say.perched = outside && bearer !== null;
    if (inSession()) teachWords(rec.body.motion);
    say.beat = undefined;
    if (isDancing(doing)) { if (!rec.body.has(doing)) teachDances(rec.body.motion); else say.beat = dances(OWN, danceOf(doing), p, performance.now()); }
    say.fight = !faces && !isDancing(doing) && (!outside || fights || !!gathers || playerFight.clock - playerFight.busy < 4);
    // With nobody to fight, the head goes to what is worth a look: a chest, a monster that has not seen them, a neighbour.
    const sees = outside && !faces && !doing && !say.fight && !works && !under.carried ? heeds.step(real, _at.set(p.x, soles + EYE_M, p.z), rec.body.yaw, heedable) : (heeds.drop(), null);
    say.heeds = sees && Math.atan2(sees.at.x - p.x, sees.at.z - p.z);
    say.look = !outside ? 0 : sees ? Math.max(-0.7, Math.min(0.7, Math.atan2(sees.at.y + 0.5 - soles - 1.5, Math.hypot(sees.at.x - p.x, sees.at.z - p.z)))) : foe ? Math.atan2(foe.y + foe.shape[1].b[1] - soles - 1.5, Math.hypot(foe.x - p.x, foe.z - p.z)) : Math.max(-0.5, Math.min(0.6, camera.rotation.x));
    say.floor = outside && size < 1.1 && !under.carried ? groundAt : undefined;
    say.face = playerFight.pool === null ? seaFaceAt : inPool;

    // The pose, on its own clock: a hold stops this body and no other.
    const own_dt = me.held > 0 && !faces ? real * me.creep : dt, tilt = me.tilt ?? 0;
    if (faces) {
      if (w.faced === null) { w.faced = rec.body.yaw; w.dressed = dressed; w.armed = 0; }
      // What they put on is tried: a shoulder eased under the plate, the neck under a helm; a new weapon is held as in a fight, for a moment.
      if (dressed !== w.dressed) { const at = [...dressed].findIndex((c, i) => c !== w.dressed[i] && c !== '-'); w.dressed = dressed; if (at >= 0) rec.body.act(TRIES[at]); }
      w.armed = Math.max(0, w.armed - dt); say.fight = w.armed > 0;
      say.yaw = rec.body.yaw = faceView.yaw; say.vx = say.vz = say.vy = 0; say.look = 0;
    } else if (w.faced !== null) { say.yaw = rec.body.yaw = w.turn = w.faced; w.faced = null; rec.body.act(null); }
    rec.step(own_dt, real, wnow, faces ? AT_EASE : me, say, faces ? null : playerFight.wears, faces ? null : deed, alive, faces ? null : gathers && GATHERS[gathers]);
    // Through its own eyes the body hangs from the eye and pitches with it; from outside it stands on the ground.
    hero.root.position.y = own.lift;
    hero.root.scale.setScalar(outside ? tall : 1);
    g.rotation.order = 'YXZ';
    if (outside) own.arms.back();
    if (outside && own.rod.lay(g, dt, fishPose)) hero.clasp(own.rod.second);
    if (outside) own.rod.carry(g, dt, builds() && rec.body.acting !== 'dig'); // the left one places
    if (outside) {
      g.position.set(p.x, soles, p.z); g.rotation.set(0, rec.body.yaw, 0); fightLook.turned = rec.body.yaw - Math.PI; if (st.carries) bodyYaw.set(player().id, fightLook.turned);
      // In the saddle its eyes are where the rider's are.
      if (doing === 'ride' && rideNow().on) { g.updateMatrixWorld(true); hero.root.getObjectByName('head')?.getWorldPosition(_v); g.position.y += soles + EYE_M + rideNow().eye - 0.1 - _v.y; }
      if (me.move?.live.length && !faces) for (const n of ['spine', 'chest']) hero.root.getObjectByName(n)?.quaternion.premultiply(_q.setFromAxisAngle(_v.set(1, 0, 0), -tilt * 0.45));
      fx.shown.space = null; fx.shown.of = null;
    } else {
      if (st.carries) bodyYaw.set(player().id, view - Math.PI);
      rec.body.yaw = me.yaw;
      g.rotation.set(-camera.rotation.x, view + wrap(me.yaw - view) * 0.5, 0);
      _e.copy(camera.position);
      g.quaternion.setFromEuler(g.rotation);
      g.position.copy(_e).sub(_v.set(0, EYE_M, 0).applyQuaternion(g.quaternion));
      const turn = wrap(view - w.yaw) / h, pitching = (camera.rotation.x - w.pitch) / h, bob = Math.min(1, speed / 5);
      const at = state.clock.elapsedTime * 15;
      own.arms.lay(g, { x: -Math.cos(at / 2) * 0.012 * bob, y: EYE_M - Math.sin(at) * 0.01 * bob, z: 0.06 }, real, turn, pitching, rec.body.clasping, ARMFULS.has(rec.body.acting ?? ''), own.crowd, !me.move && !me.reaction && !me.guard.up && !rec.body.acting && !useGameStore.getState().equipment?.offhand);
      // With no room for the weapon it is kept out of what stands there: asked of where the hand would be with room enough.
      const { crowd } = own, bare = thrown(), steel = bare ? null : heldBlade(weaponNow());
      hero.fistR.updateWorldMatrix(true, false);
      _p.copy(own.arms.fist).applyMatrix4(g.matrixWorld); _q.copy(crowd.turn).invert();
      _w.set(0, 0, 1).transformDirection(hero.fistR.matrixWorld).applyQuaternion(_q);
      hero.fistR.getWorldPosition(_v).sub(_p).sub(crowd.back).applyQuaternion(_q).add(_p);
      crowd.step(feel ?? null, camera.position, _v, _w, (steel?.edge[1] ?? 0.5) * HELD_SIZE * size, bare || !!me.move || !!me.reaction, real);
      fx.shown.of = me;
      fx.shown.space = _m.copy(g.matrixWorld).multiply(_shift.makeTranslation(own.arms.shift.x, own.arms.shift.y, own.arms.shift.z));
    }
    hero.stow.step(outside && fishPose.rod === 0 && HANDS.test(doing) && !STRIKES.test(rec.body.acting ?? ''), style, real);
    kite.glide += ((outside && travelPose.mode === 'glide' ? 1 : 0) - kite.glide) * (1 - Math.exp(-dt * 9));
    kite.speed = speed; kite.vy = playerFight.rises;
    if (kite.glide > 0.02) hero.clasp(kite.glide); // both hands about the bar
    if (!faces) { w.yaw = view; w.pitch = camera.rotation.x; }
    g.updateMatrixWorld(true);
    hero.fistR.getWorldPosition(handsNow.R); hero.palm.getWorldPosition(handsNow.L); // the hand itself: what it held may be on the back
    _v.set(0, 0, 1).transformDirection(hero.fistR.matrixWorld); // a weapon points out of the front of the fist (render/HeldOutside.tsx)
    handsNow.blade.copy(handsNow.R).addScaledVector(_v, 0.9 * size * tall);
    hero.intent = speed > 0.5; hero.watch = faces ? _eye.copy(camera.position) : foe ? _eye.set(foe.x, foe.y + foe.shape[1].b[1], foe.z) : sees && _eye.set(sees.at.x, sees.at.y + 0.5, sees.at.z); hero.shut = alive ? 0 : 0.85;
    hero.handsFull = style !== 'sword' || HANDS.test(doing) || travelPose.mode === 'glide' || fishPose.rod > 0;
    hero.guards = me.guard.up && !faces;
    stepLoose(hero, own_dt);
    for (const r of [whole, arms]) lightHero(r.current!.material, true);

    holdsBack(fx, me, hero.fistR, now, bladeBurns(), !outside, size);
    // A blow on its way glints on the hand that will land it.
    for (const e of mobsQuery.entities as readonly Mob[]) {
      const until = e.windupUntil ?? 0, d = until - wnow;
      if (!(d > 60 && d < 330) || wound.current.get(e) === until || Math.hypot(e.position.x - p.x, e.position.z - p.z) > 9) continue;
      wound.current.set(e, until);
      const seen = drawnBody(e), clip = seen?.blow() ?? '', hand = seen?.root.getObjectByName(/L$/.test(clip) ? 'hand_L' : 'hand_R') ?? seen?.root.getObjectByName('head');
      if (hand) hand.getWorldPosition(_v); else _v.set(e.position.x, e.position.y + 0.9, e.position.z);
      const heavy = clip === 'slam' || sizeOf(e.type) > 1.4;
      fx.glint(_v.x, _v.y, _v.z, heavy ? 1.4 : 1);
      fightLine.hear?.tell(heavy ? 'heavy' : 'quick', [_v.x, _v.y, _v.z]);
    }
    // The dragon's on its head, for the blows that can be turned or dodged through.
    const due = bossCombat.active ? bossCombat.windupUntil - wnow : 0;
    if (due > 60 && due < DRAGON_GLINT_MS && dragonTold.current !== bossCombat.windupUntil) {
      dragonTold.current = bossCombat.windupUntil;
      const { position: b, aimHeading: way } = bossCombat;
      fx.glint(b.x + Math.sin(way) * 2.2, b.y + 0.9, b.z + Math.cos(way) * 2.2, 2.6);
      fightLine.hear?.tell('heavy', [b.x, b.y, b.z]);
    }
    fx.update(real, camera); ghosts.step(real, fx.bright, outside);
    grip.posed?.(hero.fistR, dt);
    const { stepAir } = fishPose;
    if (stepAir) stepAir(state, frameDelta);
  });

  return (
    <>
      <group ref={group} visible={false} name="fight-hero">
        <primitive object={hero.root} />
        <Skin of={hero} geometry={seen} at={whole} shadow />
        <group ref={plates}>{worn && <ArmourWorn worn={worn} hero={hero} own />}</group>
        <Skin of={hero} geometry={armGeometry} at={arms} />
        <FriendKite m={kite} over={EYE_M} cloth={swatchOf(dyes, 'cloth') ?? colour} />
        <HeldOutside weapon={weaponNow} mark={markNow} away={thrown} size={HELD_SIZE} right={{ bone: hero.fistR, position: [0, 0, 0] }} left={{ bone: hero.fistL, position: [0, 0, 0] }} />
        <BlockInHand fist={hero.fistR} />
      </group>
      <primitive object={fx.group} />
      <primitive object={ghosts.group} />
    </>
  );
}
/** Its hands are taken, and no blow of theirs is on its way. */
const HANDS = /^(swim|hang|climb|dance\..*)$/, STRIKES = /^(light|heavy|dig)/;
/** Whether the player is walking it somewhere, and it is not only being moved. */
const steered = () => { const i = getInput(); return !!(i.moveF || i.moveB || i.moveL || i.moveR); };
const inPool = () => playerFight.pool ?? 0;
/** What they do with a new helm, plate, boots or shield, and how long with a weapon, seconds. */
const TRIES = ['easeNeck', 'easeShoulder', 'easeLook', 'easeShoulder', 'easeNeck'], ARMED_S = 2.4;
/** How bright the lamp beside the lens is in the dark. */
const LAMP = 13;
/** And by day, a share of that: a tree or an eave has them in the shade as often as not. */
const FILL = 0.4;
/** Nothing of a fight in it: they stand for their picture. */
const AT_EASE = { move: null, ms: 0 } as unknown as typeof playerFight.me;
const _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _w = new THREE.Vector3(), _shift = new THREE.Matrix4();

function Skin({ of, geometry, at, shadow = false }: { of: Hero; geometry: THREE.BufferGeometry; at: React.RefObject<THREE.SkinnedMesh | null>; shadow?: boolean }) {
  return (
    <skinnedMesh ref={at} geometry={geometry} skeleton={of.skeleton} castShadow={shadow} receiveShadow frustumCulled={false} onUpdate={(m) => m.bind(of.skeleton, IDENTITY)}
      onBeforeRender={shadow ? () => drawAs(geometry, 'near') : undefined} onBeforeShadow={shadow ? () => drawAs(geometry, 'far') : undefined}>
      <MobRealMaterial own like={of.like} vertexColors emissiveIntensity={of.glow} />
    </skinnedMesh>
  );
}
