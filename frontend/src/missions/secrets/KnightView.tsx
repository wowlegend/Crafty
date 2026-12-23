// KnightView.tsx: the kneeling knight (knight.ts): the light in his great stone blade, and the man of stone who gets up to
// fight. He is the Warden's body (net/ui/heroBody.tsx) in the statue's own stone, with a hero's moves.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { Mob } from '../../ecs/entity.ts';
import { worldDelta, worldNow } from '../../game/worldClock.ts';
import { DEATH_DISSOLVE_MS } from '../../game/deathFx.ts';
import { swornMoves } from '../../motion/sworn.ts';
import type { Motion } from '../../motion/pack.ts';
import { makeHero, useHero, type Hero } from '../../net/ui/heroBody.tsx';
import { HeldOutside } from '../../render/HeldOutside.tsx';
import { MobRealMaterial } from '../../render/MobRealMaterial.tsx';
import { PooledLight } from '../../render/lightPool.jsx';
import { drawAs } from '../../render/characterInstance.ts';
import { makeRecorded, stepRecorded, type Recorded } from '../../render/recorded.ts';
import { skyLevel } from '../../render/skyLight.js';
import { showsAs } from '../../fight/seen.ts';
import { useGameStore } from '../../store/useGameStore';
import { Burst } from '../Burst.tsx';
import { BLADE, DUEL } from './knight.ts';
import { OPEN } from './kind.ts';
import type { Statue } from './statues.ts';
import type { Secrets } from './secrets.ts';

const GOLD = '#FFC24A', SWORD = 'Gravecleaver', FEET_M = 0.5;
/** How near a player is when his body is fetched: a hero's is two megabytes. */
const FETCH_M = 70;
/** He is a head taller than anyone alive. */
const TALL = 1.25;
const CHIPS = { kind: 'rock', color: '#A9A698' } as const;
const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/** A tall light, full down its middle and nothing at its edges. */
function streak(w: number, h: number, base = 0) {
  const g = new THREE.PlaneGeometry(1, 1, 6, 12).translate(0, 0.5, 0), p = g.getAttribute('position'), c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.fill((1 - Math.abs(p.getX(i)) * 2) ** 2 * Math.min(1, p.getY(i) * 7 + base) * Math.min(1, (1 - p.getY(i)) * 5), i * 3, i * 3 + 3);
  return g.setAttribute('color', new THREE.BufferAttribute(c, 3)).scale(w, h, 1);
}
const light = () => new THREE.MeshBasicMaterial({ color: GOLD, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });

let kept: { flat: THREE.BufferGeometry; edge: THREE.BufferGeometry } | null = null;
const shapes = () => (kept ??= { flat: streak(4.6, BLADE.top - BLADE.up), edge: streak(0.34, 1.35, 0.4) });

export function KnightSecret({ at: knight, secrets }: { at: Statue; secrets: Secrets }) {
  const open = useGameStore((s) => { void s.missions; return secrets.found(knight.key) >= OPEN; });
  const own = useMemo(() => light(), []), blade = useRef<THREE.Mesh>(null), lit = useRef(open ? 1 : 0);
  const [near, setNear] = useState(false), [foe, setFoe] = useState<Mob | null>(null);
  useFrame(({ camera }, delta) => {
    const d = Math.hypot(camera.position.x - knight.x, camera.position.z - knight.z), now = worldNow();
    if (d < FETCH_M && !near) setNear(true);
    const e = d < 110 ? secrets.knight.foe(knight) : null;
    if (e && e !== foe) setFoe(e);
    // It warms while he is up, and once he has been beaten it stays lit.
    const want = open ? (secrets.since(knight.key) < DUEL.kneelsMs + 700 ? 0.25 : 1) : e ? 0.25 : 0;
    lit.current += (want - lit.current) * Math.min(1, worldDelta(delta) * 1.6);
    if (!blade.current) return;
    blade.current.visible = lit.current > 0.01;
    own.opacity = lit.current * (0.75 + 0.1 * Math.sin(now / 700));
    blade.current.scale.y = open ? smooth(lit.current * 1.1) : 1;
  });
  return (
    <>
      <group position={[knight.x, knight.y, knight.z]} rotation={[0, knight.yaw, 0]}>
        <mesh ref={blade} geometry={shapes().flat} material={own} position={[BLADE.x, BLADE.up, BLADE.z]} visible={false} dispose={null} renderOrder={5} />
        {open && <PooledLight position={[BLADE.x, BLADE.up + 5, BLADE.z + 4]} intensity={16} distance={22} color={GOLD} />}
      </group>
      {near && <Sworn foe={foe} secrets={secrets} onGone={() => setFoe(null)} />}
    </>
  );
}

/** The stone he is made of, over the Warden's own folds and creases: pale and weathered, with moss where rain would lie. */
function stoneOf(hero: Hero) {
  const g = new THREE.BufferGeometry(), of = hero.geometry;
  for (const [name, a] of Object.entries(of.attributes)) if (name !== 'color') g.setAttribute(name, a);
  g.setIndex(of.index);
  g.userData.ranges = of.userData.ranges;
  g.boundingSphere = of.boundingSphere;
  drawAs(g, 'near');
  const p = of.getAttribute('position'), n = of.getAttribute('normal'), c = new Float32Array(p.count * 3);
  const pale = new THREE.Color('#A8A597'), dark = new THREE.Color('#7B786C'), moss = new THREE.Color('#6B7A3E'), tone = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), grain = 0.5 + 0.5 * Math.sin(x * 21 + Math.sin(y * 17) * 2) * Math.sin(z * 23 + y * 11);
    tone.copy(pale).lerp(dark, grain * 0.7).lerp(moss, smooth((n.getY(i) - 0.35) * 1.8) * (0.35 + 0.5 * grain));
    tone.toArray(c, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  const { normalMap, normalScale, aoMap } = hero.like;
  return { geometry: g, like: new THREE.MeshStandardMaterial({ normalMap, normalScale: normalScale.clone().multiplyScalar(1.4), aoMap }) };
}

function Sworn({ foe, secrets, onGone }: { foe: Mob | null; secrets: Secrets; onGone: () => void }) {
  const gltf = useHero(0), [moves, setMoves] = useState<Motion | null>(null);
  useEffect(() => { let on = true; swornMoves().then((m) => { if (on) setMoves(m); }, () => { /* asked for again the next time he is near */ }); return () => { on = false; }; }, []);
  const body = useMemo(() => {
    if (!gltf || !moves) return null;
    const hero = makeHero(gltf, '#ffffff');
    return { hero, ...stoneOf(hero) };
  }, [gltf, moves]);
  return body && moves && foe ? <Body key={foe.id} e={foe} {...body} moves={moves} secrets={secrets} onGone={onGone} /> : null;
}

const _identity = new THREE.Matrix4(), weapon = () => SWORD;

function Body({ e, hero, geometry, like, moves, secrets, onGone }: { e: Mob; hero: Hero; geometry: THREE.BufferGeometry; like: THREE.MeshStandardMaterial; moves: Motion; secrets: Secrets; onGone: () => void }) {
  const root = useRef<THREE.Group>(null), chips = useRef<THREE.Group>(null), skin = useRef<THREE.SkinnedMesh>(null), edge = useRef<THREE.Mesh>(null), gone = useRef(false);
  const glow = useMemo(() => light(), []);
  const me = useMemo(() => {
    const rec: Recorded = makeRecorded(hero.root, moves);
    const rising = (e.staggerUntil ?? 0) > worldNow() + 1000; // one met in the middle of a fight is on his feet
    if (rising) rec.body.play('kneel', { blend: 1 });
    showsAs(e, hero.root, () => rec.body.clip?.name ?? null);
    return { rec, born: worldNow(), rose: !rising, dust: rising ? worldNow() : -1, x: e.position.x, z: e.position.z, yaw: e.rotation, ahead: 0, left: 0, lit: !rising && e.missionLit ? 1 : 0, fell: 0 };
  }, [e, hero, moves]);
  useEffect(() => { hero.fistR.add(edge.current!); const own = edge.current!; return () => { own.removeFromParent(); }; }, [hero]);
  useFrame(({ camera }, delta) => {
    const g = root.current, m = skin.current;
    if (!g || !m || gone.current) return;
    const now = worldNow(), dt = worldDelta(delta), { rec } = me;
    const guard = secrets.knight.frame(e, now);
    if (e.dyingUntil && !me.fell) me.fell = now;
    // He was sent back to his post, or he has yielded and it is over.
    if ((me.fell && now - me.fell > DEATH_DISSOLVE_MS) || (!me.fell && !secrets.knight.up(e))) { gone.current = true; onGone(); return; }
    // He is drawn after his place in the world, which moves fifteen times a second.
    const k = Math.min(1, dt * (e.rushing ? 22 : 10)), dx = (e.position.x - me.x) * k, dz = (e.position.z - me.z) * k;
    me.x += dx; me.z += dz;
    me.yaw += Math.atan2(Math.sin(e.rotation - me.yaw), Math.cos(e.rotation - me.yaw)) * Math.min(1, dt * 8);
    if (dt > 0) {
      const s = Math.sin(me.yaw), c = Math.cos(me.yaw), ease = Math.min(1, dt * 10);
      me.ahead += ((dx * s + dz * c) / dt - me.ahead) * ease;
      me.left += ((dx * c - dz * s) / dt - me.left) * ease;
    }
    g.position.set(me.x, e.position.y - FEET_M, me.z);
    g.rotation.y = me.yaw;
    chips.current?.position.copy(g.position);
    // On his knee, then up with his sword before him; the same salute at half his strength.
    if (!me.rose && now - me.born > 500) { me.rose = true; if (!e.dyingUntil) rec.body.play('wake', { blend: 420 }); }
    if (e.missionLit && !me.lit) { me.lit = now; rec.body.play('wake', { blend: 160, rate: 1.4 }); }
    rec.body.wear(guard && !rec.body.clip ? 'guard' : null);
    stepRecorded(rec, e, dt, me.ahead / TALL, performance.now(), now, me.left / TALL);
    hero.loose(dt);
    hero.far = Math.hypot(camera.position.x - me.x, camera.position.z - me.z) > 24;
    const mat = m.material as THREE.MeshStandardMaterial & { userData: { rim?: { uFlash: { value: number } } } };
    mat.envMapIntensity = skyLevel.value * 0.42;
    if (mat.userData.rim) mat.userData.rim.uFlash.value = Math.max(0, 1 - (performance.now() - (e.lastHit || -1e9)) / 90) * 0.7;
    const ends = me.fell ? smooth((now - me.fell - 900) / 600) : 0;
    g.scale.setScalar(TALL * Math.max(0.001, 1 - ends));
    glow.opacity = me.lit ? smooth((now - me.lit) / 600) * (1 - ends) * (0.85 + 0.15 * Math.sin(now / 60)) : 0;
    if (edge.current) edge.current.visible = glow.opacity > 0.01;
  });
  const crumbles = () => (me.fell ? me.fell + 900 : -1);
  return (
    <>
      <group ref={root}>
        <primitive object={hero.root} />
        <skinnedMesh ref={skin} name="sworn-body" geometry={geometry} skeleton={hero.skeleton} castShadow receiveShadow dispose={null}
          onBeforeRender={() => drawAs(geometry, hero.far ? 'far' : 'near')} onBeforeShadow={() => drawAs(geometry, 'far')} onUpdate={(o) => o.bind(hero.skeleton, _identity)}>
          <MobRealMaterial like={like} vertexColors metalness={0} />
        </skinnedMesh>
        <HeldOutside weapon={weapon} size={1.25} right={{ bone: hero.fistR, position: [0, 0, 0] }} left={{ bone: hero.fistL, position: [0, 0, 0] }} />
        <mesh ref={edge} geometry={shapes().edge} material={glow} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.3]} visible={false} dispose={null} renderOrder={5} />
      </group>
      <group ref={chips}>
        <Burst when={() => me.dust} n={34} ring={0.7} up={3.2} out={1.6} size={0.09} secs={1.3} look={CHIPS} />
        <Burst when={crumbles} n={70} ring={0.4} up={4.6} out={2.2} size={0.12} secs={1.6} look={CHIPS} />
      </group>
    </>
  );
}
