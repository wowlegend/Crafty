// FightHero.tsx: the player's own body in the new fight: seen whole from behind the shoulder, and through its own eyes as the two arms that
// hold the weapon. It poses the body, draws what a blow leaves in the air, and sounds it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import type { RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { materialOf, sizeOf } from '../audio/bodies.ts';
import { fightLine } from '../audio/fightLine.ts';
import { EYE_HEIGHT_M } from '../combat/swingOrigin.ts';
import type { Mob } from '../ecs/entity.ts';
import { mobsQuery } from '../ecs/world.ts';
import { damageBy } from '../arms/bladeBooks.ts';
import type { Stance } from '../arms/strike.ts';
import { weaponMoves } from '../game/weapons.ts';
import { realDelta, worldDelta, worldNow } from '../game/worldClock.ts';
import { makeHero, stepLoose, useHero, type Hero } from '../net/ui/heroBody.tsx';
import { HeldOutside } from '../render/HeldOutside.tsx';
import { MobRealMaterial } from '../render/MobRealMaterial.jsx';
import { registerPooledLight } from '../render/lightPool.jsx';
import { skyLevel } from '../render/skyLight.js';
import { titleViewOn } from '../render/titleView.js';
import { useGameStore } from '../store/useGameStore.jsx';
import { Effects } from './effects.ts';
import { fightLook, handsNow, stepOutBetweenFrames } from './fightView.ts';
import { Gait } from './gait.ts';
import { kitOf } from './heroKit.ts';
import { OwnArms } from './ownArms.ts';
import { onBlow, playerFight } from './playerFight.ts';
import { RecordedBody } from './recorded.ts';
import { drawnBody } from './seen.ts';

const COLOUR = '#2F93A8'; // the teal of the player's own sleeves (ship/Sailor.tsx)
const SKY = 0.42;
const HELD_SIZE = 1.15;
/** The soles are this far under the body's middle, and the eye this far over them. */
const SOLES_M = 0.95, EYE_M = SOLES_M + EYE_HEIGHT_M;
const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _e = new THREE.Vector3();
const IDENTITY = new THREE.Matrix4();

interface Props { body: React.RefObject<RapierRigidBody | null>; wallAt: Stance['wallAt'] }
export default function FightHero({ body, wallAt }: Props) {
  const gltf = useHero(0);
  return gltf && <Traveller gltf={gltf} body={body} wallAt={wallAt} />;
}

const weaponNow = () => useGameStore.getState().equipment?.weapon as string | undefined;

function Traveller({ gltf, body, wallAt }: Props & { gltf: GLTF }) {
  const hero = useMemo(() => makeHero(gltf, COLOUR), [gltf]);
  const fx = useMemo(() => { const f = new Effects(); f.trailOf(playerFight.me); return f; }, []);
  const group = useRef<THREE.Group>(null), whole = useRef<THREE.SkinnedMesh>(null), arms = useRef<THREE.SkinnedMesh>(null);
  const own = useMemo(() => ({ arms: new OwnArms(hero.root), gait: new Gait(hero.root), lift: -(hero.root.getObjectByName('root')?.position.y ?? 0) }), [hero]);
  const armGeometry = useMemo(() => OwnArms.only({ skeleton: hero.skeleton } as THREE.SkinnedMesh, hero.geometry), [hero]);
  const [style, setStyle] = useState(() => weaponMoves(weaponNow()).style), [giant, setGiant] = useState(() => weaponMoves(weaponNow()).giant);
  const moving = useRef<RecordedBody | null>(null), wound = useRef(new WeakMap<Mob, number>()), was = useRef({ yaw: 0, pitch: 0, x: 0, z: 0, vx: 0, vz: 0, turn: NaN });

  // The moves of what is in hand.
  useEffect(() => {
    let on = true;
    void kitOf(gltf.scene, style, giant ? 1.35 : 1).then((kit) => {
      if (!on) return;
      moving.current = new RecordedBody(hero.root, kit.motion, 1.62, playerFight.bend);
      playerFight.kit = kit;
      playerFight.books = damageBy(body, wallAt);
      playerFight.me.answers = kit.moves;
      playerFight.me.move = null;
    }, (e: unknown) => console.warn('[fight] no moves', e));
    return () => { on = false; };
  }, [gltf, hero, style, giant, body, wallAt]);
  useEffect(() => { const off = stepOutBetweenFrames(); return () => { off(); playerFight.kit = null; }; }, []);

  useEffect(() => registerPooledLight(fx.lamp), [fx]);

  // What lands is seen and heard.
  useEffect(() => onBlow((l) => {
    fx.landed(l);
    const hear = fightLine.hear, { at, kind, force } = l.blow, place: [number, number, number] = [at.x, at.y, at.z], mine = l.to === playerFight.me;
    if (!hear || (mine && (l.answer === 'hit' || l.answer === 'broke'))) return; // the hurt itself is the store's to sound
    const mob = mine ? null : (mobsQuery.entities as readonly Mob[]).find((e) => e.id === l.to.id);
    hear.contact({ kind, force }, mob ? materialOf(mob.type) : 'metal', l.answer, place, mob ? sizeOf(mob.type) : 1);
  }), [fx]);

  useFrame((state, frameDelta) => {
    const g = group.current, rb = body.current, rec = moving.current, st = useGameStore.getState();
    if (!g || !rb || !rec) return;
    const { me } = playerFight, camera = state.camera as THREE.PerspectiveCamera, dt = worldDelta(frameDelta), real = realDelta(frameDelta), w = was.current;
    const now = weaponNow(), m = weaponMoves(now);
    if (m.style !== style) setStyle(m.style);
    if (m.giant !== giant) setGiant(m.giant);
    const shows = !st.beastFormActive && !st.missionShot && !st.isCaptureMode && !titleViewOn() && st.isAlive;
    const outside = fightLook.out > 0.35;
    g.visible = shows && (playerFight.ready || outside); // off its own feet the old hands hold the weapon
    fx.group.visible = shows;
    fx.lit.level = Math.max(0.16, skyLevel.value);
    if (!g.visible) { fx.update(real, camera, () => -1e3); return; }
    whole.current!.visible = outside;
    arms.current!.visible = !outside;

    // How it goes over the ground.
    const p = rb.translation(), h = Math.max(real, 1e-3);
    const vx = (p.x - w.x) / h, vz = (p.z - w.z) / h, k = 1 - Math.exp(-real * 14);
    if (Math.hypot(vx, vz) < 40) { w.vx += (vx - w.vx) * k; w.vz += (vz - w.vz) * k; }
    w.x = p.x; w.z = p.z;
    // From behind, the body runs the way it goes, faces whom it fights, and stands as it stopped.
    const speed = Math.hypot(w.vx, w.vz), acts = !!me.move || !!me.reaction || me.guard.up || !!playerFight.target || !outside;
    const face = acts ? me.yaw : speed > 0.7 ? Math.atan2(w.vx, w.vz) : w.turn;
    if (Number.isNaN(w.turn)) w.turn = me.yaw;
    w.turn = outside ? w.turn + wrap(face - w.turn) * (1 - Math.exp(-real * (me.move ? 26 : 13))) : me.yaw;
    const c = Math.cos(w.turn), s = Math.sin(w.turn), left = w.vx * c - w.vz * s, ahead = w.vx * s + w.vz * c;

    // The pose, on its own clock: a hold stops this body and no other.
    const own_dt = me.held > 0 ? real * me.creep : dt, soles = p.y - SOLES_M;
    const view = camera.rotation.y + Math.PI, tilt = me.tilt ?? 0;
    // Through its own eyes the body hangs from the eye and pitches with it; from outside it stands on the ground.
    hero.root.position.y = own.lift;
    g.rotation.order = 'YXZ';
    if (outside) { g.position.set(p.x, soles, p.z); g.rotation.set(0, w.turn, 0); } else {
      g.rotation.set(-camera.rotation.x, view + (me.yaw - view) % (2 * Math.PI) * 0.5, 0);
      _e.copy(camera.position);
      g.quaternion.setFromEuler(g.rotation);
      g.position.copy(_e).sub(_v.set(0, EYE_M, 0).applyQuaternion(g.quaternion));
    }
    const t = playerFight.target;
    rec.update(own_dt, real, me, { move: me.move, ms: me.ms, vx: 0, vz: 0, wears: playerFight.wears }, outside && t && !t.dead ? { x: t.x, y: t.y + t.shape[1].b[1], z: t.z } : null);
    if (outside) {
      own.gait.lay(own_dt, ahead, left, me.move && me.move.clip !== 'charge' ? 0 : 1);
      for (const n of ['spine', 'chest']) hero.root.getObjectByName(n)?.quaternion.premultiply(_q.setFromAxisAngle(_v.set(1, 0, 0), -tilt * 0.45));
      fx.shown.space = null; fx.shown.of = null;
    } else {
      const turn = wrap(view - w.yaw) / h, pitching = (camera.rotation.x - w.pitch) / h, bob = Math.min(1, Math.hypot(w.vx, w.vz) / 5);
      const at = state.clock.elapsedTime * 15;
      own.arms.lay(g, { x: -Math.cos(at / 2) * 0.012 * bob, y: EYE_M - Math.sin(at) * 0.01 * bob, z: 0.06 }, real, turn, pitching);
      // The head of the clip carries the eye a little: a crouch, a lunge.
      fx.shown.of = me;
      fx.shown.space = _m.copy(g.matrixWorld).multiply(_shift.makeTranslation(own.arms.shift.x, own.arms.shift.y, own.arms.shift.z));
    }
    w.yaw = view; w.pitch = camera.rotation.x;
    g.updateMatrixWorld(true);
    hero.fistR.getWorldPosition(handsNow.R); hero.fistL.getWorldPosition(handsNow.L);
    _v.set(0, 1, 0).transformDirection(hero.fistR.matrixWorld);
    handsNow.blade.copy(handsNow.R).addScaledVector(_v, 0.9);
    stepLoose(hero, own_dt);
    for (const r of [whole, arms]) (r.current!.material as THREE.MeshStandardMaterial).envMapIntensity = skyLevel.value * SKY;

    // A blow on its way glints on the hand that will land it.
    const wnow = worldNow();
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
    const floor = soles;
    fx.update(real, camera, () => floor);
  });

  return (
    <>
      <group ref={group} visible={false} name="fight-hero">
        <primitive object={hero.root} />
        <Skin of={hero} geometry={hero.geometry} at={whole} shadow />
        <Skin of={hero} geometry={armGeometry} at={arms} />
        <HeldOutside weapon={weaponNow} size={HELD_SIZE} right={{ bone: hero.fistR, position: [0, 0, 0] }} left={{ bone: hero.fistL, position: [0, 0, 0] }} />
      </group>
      <primitive object={fx.group} />
    </>
  );
}
const _q = new THREE.Quaternion(), _shift = new THREE.Matrix4();
const wrap = (a: number) => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));

function Skin({ of, geometry, at, shadow = false }: { of: Hero; geometry: THREE.BufferGeometry; at: React.RefObject<THREE.SkinnedMesh | null>; shadow?: boolean }) {
  return (
    <skinnedMesh ref={at} geometry={geometry} skeleton={of.skeleton} castShadow={shadow} receiveShadow frustumCulled={false} onUpdate={(m) => m.bind(of.skeleton, IDENTITY)}>
      <MobRealMaterial like={of.like} vertexColors emissiveIntensity={of.glow} />
    </skinnedMesh>
  );
}
