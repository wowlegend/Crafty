// BossEntity.tsx — the Shadow Dragon R3F render (extracted from AdvancedGameFeatures S3-M4 p4 T4; byte-exact); its
// terrain smash is world/bossSmash.js. The capture-determinism
// freeze (if (isCaptureMode()) { ... } before the bossPositionRef movement) is preserved verbatim.
import { eyeOf } from './playerEye.ts';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Outlines } from './Outlines.tsx';
import * as THREE from 'three';
// The boss's body light and each fireball's light mount with them: from the fixed light pool (render/lightPool.jsx).
import { PooledLight } from './lightPool.tsx';
import { useGameStore } from '../store/useGameStore.tsx';
import { isCaptureMode } from '../devtest/captureMode.ts';
import { bossEmissiveIntensity, dragonEdge, OUTLINE } from './characterStyle.ts';
import { TIERS } from './quality.ts';
import { BOSS_CONFIG } from '../game/bossConfig.ts';
import { bossTierStats, tierDamage } from '../game/bossTier.ts';
import { dragonFoe } from '../fight/dragonFoe.ts';
import { fightHurts } from '../fight/hurts.ts';
import { bossCombat, den, dragonPrey, FIGHT_M, resetBossCombat } from '../game/bossCombat.ts';
import { stepDragon, dragonCtx, tellMs, dashUnderWay, DRAGON_MOVES, windUp, windupMsFor, launchFireball, stepFireball, fireballSource, lavaBurns } from '../game/dragonMoves.ts';
import { flyDragon, LANDED_Y } from '../game/dragonFlight.ts';
import { DragonFire, makeFire } from './DragonFire.tsx';
import { blightHeartSite } from '../world/blightHeart.ts';
import { worldDelta, isWorldFrozen, worldNow } from '../game/worldClock.ts';
import { dragonCollapse } from '../game/slowMo.ts';
import { destroyVoxelsInRadius } from '../world/bossSmash.ts';
import { windupRamp } from '../game/attackTelegraph.ts';
import { bossCaptureReset, BOSS_REST } from '../game/captureRest.ts';
import { DRAGON_HEARD_M, dragonVoice } from '../audio/dragonVoice.ts';
import { lookbookDragonHold } from './lookbookState.ts';
import { dragonModel, loadDragonModel } from './dragonModel.ts';
import { shadersBuiltBefore } from './useShadersBuilt.ts';
import { decalFor, decalOpacity, decalSpin, placeDecal, DECAL_GEOMETRY, DECAL_LIFT } from './dragonTelegraphs.ts';
import { UI } from '../theme/tokens.ts';
import { registerTestHook } from '../devtest/testBridge.ts';
import { simStream } from '../game/simRandom.ts';
import { mobsQuery } from '../ecs/world.ts';
import { leadsWorld, net } from '../net/role.ts';
import { followDragon } from '../net/dragonFeed.ts';
import { surfaceBlockAt } from '../world/climate.ts';
import type { BossCombat } from '../game/bossCombat.ts';
import type { DragonMove, Flight } from '../game/dragonMoves.ts';
import type { Decal } from './dragonTelegraphs.ts';
import type { DragonBody } from './DragonBody.tsx';
import type { DragonHold } from './lookbookSeam.ts';
import type { Point, Triple } from '../types/place.ts';

const SMASH = simStream('boss-smash');

// M2 #4 Slice 3: boss lava-AoE telegraph. The lava ring (already a ground decal) now appears + grows as
// a HARMLESS warning for this window before it arms (starts dealing damage), so the player can read it
// and step out -- it used to spawn instantly at the player's feet (undodgeable). Heavier than the mob
// 380ms windup: it's a big AoE you must walk clear of. Tunable -> Kevin FEEL #50.
const LAVA_WINDUP_MS = 750;

// Dragon SILHOUETTE features (iter-172, the mob-distinctness treatment for the apex creature): static
// bold-flat boxes in the dragon body-local frame (dragon faces +Z, head/eyes forward). Swept-back horns,
// a tapering down-back tail, and a back-ridge of spine spikes — the cues that push the blocky winged
// torso to read unmistakably as a DRAGON. Rendered with the torso material (flash/phase together) + the
// boss outline. Static (no anim) -> capture-frozen with the boss group, byte-deterministic.
const DRAGON_FEATURES: readonly { box: Triple; pos: Triple; rot: Triple }[] = [
  // swept-back horns off the head top (head box at [0,1.4,1.8]; tilt back = negative rot.x)
  { box: [0.22, 1.0, 0.22], pos: [-0.5, 2.3, 1.4], rot: [-0.5, 0, 0.18] },
  { box: [0.22, 1.0, 0.22], pos: [0.5, 2.3, 1.4], rot: [-0.5, 0, -0.18] },
  // tapering tail behind the torso (-Z), drooping down
  { box: [0.8, 0.8, 1.8], pos: [0, 0.05, -2.7], rot: [0.28, 0, 0] },
  { box: [0.45, 0.45, 1.7], pos: [0, -0.55, -4.05], rot: [0.5, 0, 0] },
  // back-ridge spine spikes along the torso top (y top ~1.0)
  { box: [0.16, 0.5, 0.34], pos: [0, 1.2, 1.2], rot: [0.35, 0, 0] },
  { box: [0.18, 0.62, 0.34], pos: [0, 1.28, 0.4], rot: [0.18, 0, 0] },
  { box: [0.18, 0.62, 0.34], pos: [0, 1.28, -0.4], rot: [0, 0, 0] },
  { box: [0.16, 0.5, 0.34], pos: [0, 1.2, -1.2], rot: [-0.2, 0, 0] },
];

// The dragon's flight around the move machine: how far above its ground it counts as airborne (zones and allies then
// cannot reach it, game/bossCombat.js bossTargets), where it lands when staggered, where a dive-bite takes it.
const AIRBORNE_GAP_M = 3;
/** How far off its roar and its landing shake the camera. */
const FELT_M = 48;
/** What a charge is stunned by: ground this much higher, this far ahead of it; and the lair's monolith, which is no ground. */
const WALL_UP_M = 2.4, WALL_AHEAD_M = 3.4, MONOLITH_M = 7;
/** The tail goes all the way round in this long. */
const SWEEP_MS = 380;
// Where its three melee hit points sit on the model: the head ahead of the chest, the hips behind.
const HEAD_AHEAD_M = 2.6;
const HEAD_UP_M = 1.4;
const HIPS_BEHIND_M = 2;
// The damage sources a hit reports (attribution in the DEV console; store/useGameStore.jsx damagePlayer).
const STRIKE_SOURCE: Partial<Record<DragonMove, string>> = { bite: 'Shadow Dragon Bite', swoop: 'Shadow Dragon Dive', roar: 'Shadow Dragon Shockwave',
    diveBomb: 'Shadow Dragon Dive-Bomb', tailSweep: 'Shadow Dragon Tail', breath: 'Shadow Dragon Fire', charge: 'Shadow Dragon Charge' };
// The lookbook's tells (render/lookbookSeam.js DRAGON_POSES) are held this far through their windup, and drawn this far
// from the dragon toward the camera when the tell marks the ground where the player stands.
const HOLD_RAMP = 0.7;
const HOLD_TARGET_M = 4;
const LAVA_RADIUS_M = DRAGON_MOVES.lava.radius;
// A fireball's burst and each half-second lava tick at tier 0; a returning dragon's scale with its tier (tierDamage).
const FIREBALL_DAMAGE = 18;
const LAVA_TICK_DAMAGE = 6;
// The tells' red: the HUD's danger token, so a ground decal and the boss bar speak one colour.
const DECAL_COLOR = UI.color.danger;
const DANGER = new THREE.Color(DECAL_COLOR);
const HEAD_GLOW = new THREE.Color(BOSS_CONFIG.secondaryColor);
const HIT_RED = new THREE.Color('#ef4444');

// The stagger pose: head down, wings folded down.
const STAGGER_PITCH = 0.3;
const STAGGER_WING_Z = 1.0;
// The head's emissive at rest (the declarative value) and at the strike of a windup.
const HEAD_REST_GLOW = 0.6;
const HEAD_TELL_GLOW = 3.0;
// The camera stands at the player's eye; their feet are this far below it (the Player rig's eye height).
const PLAYER_EYE_M = 1.62;
// The tells the lookbook can hold that mark the ground with a decal from the pool (the lava has its own ring).
const HELD_TELLS = ['bite', 'roar', 'summon', 'fireball'] as const;
type HeldTell = typeof HELD_TELLS[number];
/** How wide a held tell's mark is: a blow's reach, or its round. */
const tellRadius = (hold: HeldTell) => { const m: { reach?: number; radius?: number } = DRAGON_MOVES[hold]; return m.reach ?? m.radius ?? 0; };
const isHeldTell = (hold: DragonHold): hold is HeldTell => (HELD_TELLS as readonly string[]).includes(hold);
// A fireball in flight keeps its mark on the ground at the opacity a windup's decal reaches at its strike, until it bursts.
const FIREBALL_MARK_OPACITY = 0.75;
// The DEV log of fireball bursts the e2e reads keeps this many.
const BURST_LOG = 8;
const isMove = (m: string): m is DragonMove => Object.hasOwn(DRAGON_MOVES, m);
/** It circles once in view before its first fireball. */
const ENTERS_MS = 2200;
/** It calls no more skeletons while this many stand in its lair. */
const CALLED_MAX = 6;
const finite = (y: number | null | undefined): y is number => Number.isFinite(y);
const countCalled = () => {
    let n = 0;
    for (const e of mobsQuery.entities) if (e.type === 'skeleton' && e.health > 0 && Math.hypot(e.position.x - den.x, e.position.z - den.z) <= FIGHT_M) n++;
    return n;
};


type Glow = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
type HeadGlow = React.ComponentProps<typeof DragonBody>['headMatRef'];
interface Fireball { id: number; flight: Flight; position: THREE.Vector3; mark: Decal; markY: number; life: number }
interface Lava { id: number; position: THREE.Vector3; life: number; lastDamageTime: number; telegraphUntil: number }
/** The decal a windup shows; `pose` is the lookbook's held tell it stands for. */
interface Shown { mesh: Glow | null; shape: Decal['shape'] | null; until: number; windupMs: number; pose: DragonHold | null }
interface BossProps {
    bossActive: boolean;
    /** The encounter is won and the dragon still falling. */
    dying?: boolean;
    bossPositionRef: React.RefObject<Triple | null>;
    bossPhase: number; bossHealth: number; bossTier?: number;
}

export const BossEntity = React.memo(({ bossActive, dying = false, bossPositionRef, bossPhase, bossHealth, bossTier = 0 }: BossProps) => {
    // C3: a returning dragon's per-phase speed and damage are its TIER's (game/bossTier.js); tier 0 is BOSS_CONFIG.
    const { phases: tierPhases, health: fullHealth } = useMemo(() => bossTierStats(bossTier), [bossTier]);
    const meshRef = useRef<THREE.Group>(null);
    const headMatRef: HeadGlow = useRef(null);
    // The box head's own material: the box and the authored body are both up while the body's shaders build.
    const boxHeadMatRef = useRef<THREE.MeshStandardMaterial>(null);
    const { camera } = useThree();

    // Inverted-hull contour outline gate (matches mob/prop pattern). The boss keeps its
    // emissive telegraph + standard materials — the outline is purely additive ink.
    const qualityTier = useGameStore(s => s.qualityTier);
    const { charOutline } = TIERS[qualityTier];

    // Premium visual animation and hit reaction refs
    const leftWingRef = useRef<THREE.Mesh>(null);
    const rightWingRef = useRef<THREE.Mesh>(null);
    const prevHealth = useRef(bossHealth);
    const flashTime = useRef(0);
    // MEMBERSHIP STATE, not a ref. The flash is read DURING RENDER (isFlashing below), and a ref write
    // schedules nothing -- so writing flashTime in an effect meant the hit's own render had already read
    // the pre-effect 0, and useFrame decayed the timer back to zero within 180ms with no render in
    // between. The flash reached the screen only when some unrelated setEffects call happened to
    // re-render inside that window: coincidence-driven, never hit-driven. setState here runs on the rare
    // membership transition, never per frame, so Game-Loop-Isolation holds: a boss hit is a rare event, not a
    // per-frame one.
    const [isFlashing, setIsFlashing] = useState(false);
    // The authored dragon (render/dragonModel.js) replaces the box parts once it loads and its shaders are built. Until then only
    // its eyes are there in the dark; the box is for a load that failed.
    const [model, setModel] = useState(dragonModel);
    const [bodyReady, setBodyReady] = useState(() => !!model && shadersBuiltBefore(model.gltf));
    const markBodyReady = useCallback(() => setBodyReady(true), []);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        if (model) return undefined;
        let live = true;
        loadDragonModel().then((m) => { if (!live) return; if (m) setModel(m); else setFailed(true); });
        return () => { live = false; };
    }, [model]);

    useEffect(() => {
        if (bossHealth < prevHealth.current) {
            flashTime.current = 0.18; // Flash red for 180ms
            setIsFlashing(true);
        }
        prevHealth.current = bossHealth;
    }, [bossHealth]);

    // The shared record (game/bossCombat.js) outlives this component; an unmount (the kill, a give-up) must not leave an
    // active record with a pending windup for a perfect dodge to "parry". A fight opens with the dragon circling: its
    // first move comes after ENTERS_MS, not on the frame it wakes.
    useEffect(() => {
        bossCombat.nextAt = worldNow() + ENTERS_MS;
        return () => { resetBossCombat(bossCombat); };
    }, []);

    // The move machine's context, written in place each frame (game/dragonMoves.js dragonCtx).
    const ctxInRef = useRef<Parameters<typeof dragonCtx>[0]>({ bossTier: 0, shrinesLit: 0, phase: 0, player: { x: 0, y: 0, z: 0 }, playerAlive: true, invincible: false, groundY: 0, damage: 0, prey: null, follows: false });
    const preyRef = useRef({ x: 0, y: 0, z: 0 });
    const ctxRef = useRef<NonNullable<Parameters<typeof dragonCtx>[1]>>({});

    // THE GROUND DECALS (render/dragonTelegraphs.js): one mesh per shape, always mounted, one shown at a time while a
    // windup runs (one move at a time), so an idle dragon draws none of them.
    const decalMeshes = useRef<{ [Shape in Decal['shape']]?: Glow | null }>({});
    // One attacker may hurt a player twice a second (store damagePlayer), and the breath burns oftener: its licks take turns.
    const breathTick = useRef(0);
    const decalRef = useRef<Shown>({ mesh: null, shape: null, until: 0, windupMs: 0, pose: null });
    // What burns: the breath, the fireballs' trails and bursts, the lava (render/DragonFire.jsx).
    const fire = useMemo(makeFire, []);
    const rainRef = useRef<{ at: Point; due: number }[]>([]);
    const showDecal = (d: Decal | null, until: number, windupMs: number) => {
        const cur = decalRef.current;
        if (cur.mesh) cur.mesh.visible = false;
        cur.pose = null;
        const mesh = (d && decalMeshes.current[d.shape]) || null;
        cur.mesh = mesh; cur.shape = d?.shape ?? null; cur.until = until; cur.windupMs = windupMs;
        if (!mesh || !d) return;
        const groundAt = useGameStore.getState().getMobGroundLevel;
        const gy = groundAt?.(d.x, d.z);
        placeDecal(mesh, d, (finite(gy) ? gy : (bossPositionRef.current?.[1] ?? 0) - LANDED_Y) + DECAL_LIFT, groundAt);
        mesh.visible = true;
    };

    // DEV: what a spec reads of the fight (tests/e2e/coop.spec.js): the record, where the dragon is, the decal a
    // windup shows, the fireballs in flight and where the last ones burst. Registered while the dragon is mounted.
    const burstsRef = useRef<{ count: number; log: { x: number; z: number; hit: boolean; at: { x: number; z: number } }[] }>({ count: 0, log: [] });
    useEffect(() => {
        if (!import.meta.env.DEV) return undefined;
        registerTestHook('readDragon', () => {
            const r = bossCombat;
            const m = decalRef.current.mesh;
            return {
                active: r.active, health: r.health, move: r.move, windupUntil: r.windupUntil, castUntil: r.castUntil,
                staggerUntil: r.staggerUntil, knockdownUntil: r.knockdownUntil, immuneUntil: r.immuneUntil, heavyChain: r.heavyChain,
                airborne: r.airborne, pinned: r.pinned, position: { ...r.position }, now: worldNow(),
                aim: { x: r.aimX, y: r.aimY, z: r.aimZ, heading: r.aimHeading },
                facing: meshRef.current ? meshRef.current.rotation.y : null,
                stance: r.stance, strike: r.strike, strain: r.strain,
                decal: m && m.visible ? { shape: decalRef.current.shape, radius: m.scale.x, opacity: m.material.opacity,
                    colour: `#${m.material.color.getHexString()}`, at: m.position.toArray() } : null,
                fireballs: fireballsRef.current.map((f) => ({ at: { ...f.flight.at }, left: f.flight.left })),
                bursts: { count: burstsRef.current.count, log: burstsRef.current.log.slice() },
            };
        });
        return () => registerTestHook('readDragon', () => null);
    }, []);

    // High-performance bullet references to bypass React overhead
    const fireballsRef = useRef<Fireball[]>([]);
    const lavaZonesRef = useRef<Lava[]>([]);
    const fireballMeshes = useRef(new Map<number, THREE.Mesh>());
    const lavaZoneMeshes = useRef(new Map<number, Glow>());

    // Low-frequency trigger state to spawn/de-spawn bullet groups in the React tree
    const [effects, setEffects] = useState<{ fireballs: Fireball[]; lavaZones: Lava[] }>({ fireballs: [], lavaZones: [] });
    const effectId = useRef(0); // monotonic effect ids — Math.random() collided React keys + the ref-map keys

    // Instanced Spawner callbacks. A fireball flies from the mouth to its mark (game/dragonMoves.js launchFireball) and
    // keeps that mark on the ground until it bursts there; `life` caps a flight that somehow never arrives.
    const spawnFireball = useCallback((mouth: Point, at: Point) => {
        const id = effectId.current++;
        const flight = launchFireball(mouth, at);
        const gy = useGameStore.getState().getMobGroundLevel?.(at.x, at.z);
        const fireball = {
            id,
            flight,
            position: new THREE.Vector3(flight.x, flight.y, flight.z),
            mark: decalFor({ move: 'fireball', at, radius: DRAGON_MOVES.fireball.radius }, null)!, // a fireball's always has one
            markY: (finite(gy) ? gy : at.y) + DECAL_LIFT,
            life: 3.5
        };
        fireballsRef.current.push(fireball);
        setEffects(prev => ({ ...prev, fireballs: [...fireballsRef.current] }));
    }, []);

    const spawnLavaZone = useCallback((pos: THREE.Vector3) => {
        const id = effectId.current++;
        const lava = {
            id,
            position: pos.clone(),
            life: 6.0,
            lastDamageTime: 0,
            telegraphUntil: worldNow() + LAVA_WINDUP_MS // harmless warning window before it arms (world clock: a freeze holds it)
        };
        lavaZonesRef.current.push(lava);
        setEffects(prev => ({ ...prev, lavaZones: [...lavaZonesRef.current] }));
    }, []);

    // Its place and lean this frame, written in place.
    const placeRef = useRef({ x: 0, y: 0, z: 0, yaw: 0, vy: 0 });
    const leanRef = useRef({ pitch: 0, roll: 0 });

    useFrame((state, rawDelta) => {
        // Hitstop holds the WORLD, the boss included: its flight, pitch and fireballs take no step while frozen.
        const delta = worldDelta(rawDelta);
        // The kill: the encounter has ended but the dragon is still drawn, falling on the world's clock, so the
        // collapse plays in the killing blow's slow motion. Nothing steps, flies or fires, and nothing can target it.
        if (dying && !bossActive && bossPositionRef?.current && meshRef.current) {
            if (fireballsRef.current.length > 0 || lavaZonesRef.current.length > 0) {
                fireballsRef.current = [];
                lavaZonesRef.current = [];
                setEffects({ fireballs: [], lavaZones: [] });
            }
            bossCombat.active = false;
            bossCombat.move = null;
            if (!bossCombat.dyingAt) {
                bossCombat.dyingAt = worldNow();
                useGameStore.getState().playSpatialSound?.('death:dragon', bossPositionRef.current, 1, DRAGON_HEARD_M);
            }
            const k = dragonCollapse(worldNow() - bossCombat.dyingAt);
            const [bx, by, bz] = bossPositionRef.current;
            const gy = useGameStore.getState().getMobGroundLevel?.(bx, bz);
            // The authored body dies by its own clip (render/dragonPose.js), level and on the ground; the boxes tip over.
            const lies = bodyReady ? LANDED_Y : 1.5;
            const floor = finite(gy) ? gy + lies : by;
            const mesh = meshRef.current;
            // It falls toward the ground below it, never up into the air.
            mesh.position.set(bx, by - Math.max(0, by - floor) * k.fall, bz);
            mesh.rotation.x = bodyReady ? leanRef.current.pitch * (1 - k.fall) : k.pitch;
            mesh.rotation.z = leanRef.current.roll * (1 - k.fall);
            poseWings(leftWingRef.current, rightWingRef.current, k.wingZ);
            return;
        }
        bossCombat.dyingAt = 0;
        if (!bossActive || !bossPositionRef?.current || !meshRef.current) {
            // Clean up any remaining visual effects if boss becomes inactive
            if (fireballsRef.current.length > 0 || lavaZonesRef.current.length > 0) {
                fireballsRef.current = [];
                lavaZonesRef.current = [];
                setEffects({ fireballs: [], lavaZones: [] });
            }
            return;
        }
        const rec = bossCombat;

        // Capture-determinism freeze: pin the dragon to its forced spawn pose and skip
        // ALL movement / attacks / fireballs / wing-flap so the boss-closeup fixture is
        // byte-stable. No-op in gameplay (isCaptureMode() is always false there).
        if (isCaptureMode()) {
            // Declared rest pose, via the shared seam. The old inline version reset the wings and the
            // position and left ROTATION alone — while the flight loop below writes rotation.y (turn) and
            // rotation.x (pitch) every frame — so the captured dragon faced a different way each run,
            // from the very guard that existed to stop that.
            bossCaptureReset(
                { mesh: meshRef.current, leftWing: leftWingRef.current, rightWing: rightWingRef.current },
                bossPositionRef.current
            );
            return;
        }

        // The record a perfect dodge, the heavy and the systems that hit mobs read: written before the freeze below, so
        // a fight that begins inside a hitstop is already a target.
        const pos = bossPositionRef.current;
        const bx = pos[0], by = pos[1], bz = pos[2];
        rec.active = true;
        rec.health = bossHealth;
        rec.maxHealth = fullHealth;
        rec.position.x = bx; rec.position.y = by; rec.position.z = bz;

        // A dragon the lookbook holds (render/lookbookSeam.js dragon()) stays where it was woken, facing the camera, and
        // starts no attack: a frame of the fight is the same frame on every run. A held tell shows its decal and its glow
        // HOLD_RAMP of the way through its windup; 'staggered' shows the stagger.
        const hold = lookbookDragonHold();
        if (hold !== null) {
            meshRef.current.position.set(bx, by, bz);
            const yaw = Math.atan2(camera.position.x - bx, camera.position.z - bz);
            meshRef.current.rotation.set(hold === 'staggered' ? STAGGER_PITCH : 0, yaw, 0);
            rec.move = null; rec.windupUntil = 0; rec.castUntil = 0;
            poseWings(leftWingRef.current, rightWingRef.current, hold === 'staggered' ? STAGGER_WING_Z : BOSS_REST.leftWingZ);
            const toward = { x: bx + Math.sin(yaw) * HOLD_TARGET_M, z: bz + Math.cos(yaw) * HOLD_TARGET_M };
            const held: Decal | null = hold === 'lava' ? { shape: 'ring', x: toward.x, z: toward.z, radius: LAVA_RADIUS_M }
                : isHeldTell(hold) ? decalFor({ move: hold, radius: tellRadius(hold),
                    heading: yaw, at: toward }, rec.position) : null;
            // Placed (with its ground read) when the held pose changes; turned toward the camera every frame.
            if (held) {
                if (decalRef.current.pose !== hold) { showDecal(held, Infinity, 1); decalRef.current.pose = hold; }
                const m = decalRef.current.mesh;
                if (m) { m.rotation.z = held.shape === 'arc' ? decalSpin(held.heading ?? 0) : 0; m.material.opacity = 0.25 + 0.5 * HOLD_RAMP; }
            } else if (decalRef.current.mesh) {
                showDecal(null, 0, 0);
            }
            const ramp = held || hold === 'fireball' ? HOLD_RAMP : 0;
            glowHead(headMatRef.current, isFlashing, ramp);
            glowHead(boxHeadMatRef.current, isFlashing, ramp);
            return;
        }

        // FROZEN (review #3, R4.1): a hitstop holds the dragon WHOLE — no flight step, and no bite, roar, fireball,
        // lava or summon either. With only the movement scaled the dragon stood still and kept attacking through
        // the freeze its own hit had caused. Its timers read the WORLD clock below, so the freeze also HOLDS them
        // rather than spending them (review #4, R5.4: a wall-clock cooldown expired inside the freeze and fired a
        // burst of attacks on the first frame after it, and the lava's warning window was eaten).
        if (isWorldFrozen()) return;
        // And a blade in it holds it where it stands, unless it is about something.
        if (!rec.move && !rec.strike && performance.now() < dragonFoe.heldUntil) return;

        const now = worldNow();
        const phase = tierPhases[bossPhase] ?? tierPhases[0]!;
        const lead = leadsWorld();
        // It flies at whoever stands nearest, and every browser judges what lands against its own player. With nobody left to
        // fight it turns for its lair, and the encounter ends soon after (world/bossSystem.js).
        const near = dragonPrey(bx, bz);
        const prey = preyRef.current;
        const eye = !near ? den : near.self ? eyeOf(camera).position : near;
        prey.x = eye.x; prey.y = eye.y - PLAYER_EYE_M; prey.z = eye.z;

        // --- Step 1: where its body goes (game/dragonFlight.js) ---
        let currentGroundY = 16;
        const { getMobGroundLevel } = useGameStore.getState();
        if (getMobGroundLevel) {
            const gy = getMobGroundLevel(bx, bz);
            if (gy !== null && !isNaN(gy)) currentGroundY = gy;
            // Over ground that is not loaded here, it keeps to the land's own height.
            else currentGroundY = surfaceBlockAt(bx, bz).surfaceY + 1;
        }

        const downed = rec.staggerUntil > now || rec.knockdownUntil > now;
        const at = placeRef.current;
        at.x = bx; at.y = by; at.z = bz; at.yaw = rec.yaw;
        let begun: ReturnType<typeof followDragon> | null = null;
        let met: ReturnType<typeof flyDragon> = null;
        if (lead) {
            met = flyDragon(rec, at, { prey, speed: phase.speed, groundY: currentGroundY, now, dt: delta });
        } else begun = followDragon(rec, at, now, delta);
        const nextX = at.x, nextY = at.y, nextZ = at.z;

        bossPositionRef.current = [nextX, nextY, nextZ];
        meshRef.current.position.set(nextX, nextY, nextZ);
        // It banks into its turns and noses down into a dive; the tail's sweep takes the whole body round.
        const turned = Math.atan2(Math.sin(at.yaw - rec.yaw), Math.cos(at.yaw - rec.yaw));
        const lean = leanRef.current;
        if (delta > 0) {
            const flying = rec.stance === 'sky' || rec.airborne;
            const k = Math.min(1, delta * 6);
            lean.roll += ((flying ? Math.max(-0.6, Math.min(0.6, -turned / delta * 0.28)) : 0) - lean.roll) * k;
            lean.pitch += ((flying ? Math.max(-0.5, Math.min(0.7, -(nextY - by) / delta * 0.045)) : 0) - lean.pitch) * k;
        }
        const swept = rec.released === 'tailSweep' ? (now - rec.releasedAt) / SWEEP_MS : 1;
        const round = swept < 1 ? Math.PI * 2 * (1 - (1 - swept) ** 3)
            : rec.move === 'tailSweep' ? -0.7 * windupRamp(now, rec.windupUntil, DRAGON_MOVES.tailSweep.windupMs) : 0;
        meshRef.current.rotation.order = 'YXZ';
        meshRef.current.rotation.set(lean.pitch, at.yaw + round, lean.roll);

        // The record, at the dragon's new place: its centre, whether it is out of a ground fighter's reach, and the three
        // points the melee cone looks for.
        const yaw = at.yaw;
        rec.yaw = yaw;
        const hx = Math.sin(yaw), hz = Math.cos(yaw);
        rec.position.x = nextX; rec.position.y = nextY; rec.position.z = nextZ;
        rec.airborne = nextY - currentGroundY > AIRBORNE_GAP_M;
        const [head, chest, hips] = rec.hitPoints;
        head.x = nextX + hx * HEAD_AHEAD_M; head.y = nextY + HEAD_UP_M; head.z = nextZ + hz * HEAD_AHEAD_M;
        chest.x = nextX; chest.y = nextY; chest.z = nextZ;
        hips.x = nextX - hx * HIPS_BEHIND_M; hips.y = nextY; hips.z = nextZ - hz * HIPS_BEHIND_M;

        // --- Step 2: The move machine (game/dragonMoves.js): one move at a time, each with its tell ---
        const s = useGameStore.getState();
        const cin = ctxInRef.current;
        cin.bossTier = bossTier;
        cin.shrinesLit = s.litShrines?.length || 0;
        cin.phase = bossPhase;
        cin.player.x = eyeOf(camera).position.x; cin.player.y = eyeOf(camera).position.y - PLAYER_EYE_M; cin.player.z = eyeOf(camera).position.z;
        cin.follows = !lead;
        cin.prey = near ? prey : null;
        cin.playerAlive = s.isAlive !== false;
        cin.invincible = !!s.isPlayerInvincible?.();
        cin.groundY = currentGroundY;
        cin.damage = phase.damage;
        cin.wall = false;
        if (rec.move === 'charge' || rec.strike === 'charge') {
            const wx = nextX + hx * WALL_AHEAD_M, wz = nextZ + hz * WALL_AHEAD_M;
            const lair = blightHeartSite();
            cin.wall = (s.getMobGroundLevel?.(wx, wz) ?? -Infinity) > currentGroundY + WALL_UP_M || Math.hypot(wx - lair.x, wz - lair.z) < MONOLITH_M;
        }
        const ctx = dragonCtx(cin, ctxRef.current);
        let events = stepDragon(rec, ctx, now);
        if (begun?.length) events = [...events];
        for (const b of begun ?? []) {
            if (!isMove(b.m)) continue;
            // The leader's dragon is on to its next move, so the one still winding up here lands now, not never.
            if (rec.move) events.push(...stepDragon(rec, ctx, Math.max(rec.windupUntil, rec.castUntil)));
            const aim = { x: b.a[0], y: b.a[1], z: b.a[2] };
            events.push(windUp(b.m, rec, aim, now + b.w, now + b.w - windupMsFor(b.m, Math.hypot(aim.x - nextX, aim.z - nextZ))));
            if ('placeAtStart' in DRAGON_MOVES[b.m]) events.push({ type: 'lava', at: aim });
        }
        const felt = Math.hypot(camera.position.x - nextX, camera.position.z - nextZ) < FELT_M; // a friend may fight it across the map
        for (const ev of events) {
            const voice = dragonVoice(ev);
            if (voice) s.playSpatialSound?.(voice[0], [nextX, nextY, nextZ], voice[1], DRAGON_HEARD_M);
            if (ev.type === 'windup') {
                showDecal(decalFor(ev, rec.position), ev.until, ev.until - now);
                if (lead) net.dragonMove?.(ev.move, [rec.aimX, rec.aimY, rec.aimZ], Math.round(ev.until - now));
            } else if (ev.type === 'strike') {
                // The wind of its takeoff and of its rage throws and does not hurt; a blow of 0 handed on would take 1, the least any does.
                fightHurts.stood = false;
                if (ev.damage > 0) s.damagePlayer?.(ev.damage, STRIKE_SOURCE[ev.move], [nextX, nextY, nextZ], ev.move === 'breath' ? `breath ${breathTick.current = 1 - breathTick.current}` : undefined);
                if (ev.knockback && !fightHurts.stood) s.playerRigidBodyRef?.current?.applyImpulse(ev.knockback, true);
            } else if (ev.type === 'launch') {
                // From the mouth (the LOCAL offset turned by the dragon's rotation, then at its world position) to the
                // mark its windup showed, not to wherever the player has moved since.
                const mouth = new THREE.Vector3(0, 1.2, 1.5).applyEuler(meshRef.current.rotation).add(new THREE.Vector3(nextX, nextY, nextZ));
                spawnFireball(mouth, ev.at);
            } else if (ev.type === 'lava') {
                let playerGroundY = near ? prey.y : currentGroundY;
                const pgy = s.getMobGroundLevel?.(ev.at.x, ev.at.z);
                if (pgy !== null && pgy !== undefined && !isNaN(pgy)) playerGroundY = pgy;
                spawnLavaZone(new THREE.Vector3(ev.at.x, playerGroundY + 0.05, ev.at.z));
                if (lead) destroyVoxelsInRadius(new THREE.Vector3(ev.at.x, playerGroundY, ev.at.z), 5.0, Math.floor(SMASH() * 5) + 4);
            } else if (ev.type === 'barrage') {
                for (const m of ev.marks) rainRef.current.push({ at: m, due: now + m.afterMs });
            } else if (ev.type === 'fall') {
                if (felt) s.triggerCameraShake?.(0.8);
            } else if (ev.type === 'crash') {
                if (felt) s.triggerCameraShake?.(1.8);
                fire.burst(nextX + hx * 2.5, nextY + 0.5, nextZ + hz * 2.5, 30, 8, 2.4, 0.9, 'dust', -4);
                s.playSpatialSound?.('slam', [nextX, nextY, nextZ], 0.7, DRAGON_HEARD_M);
            } else if (ev.type === 'summon') {
                if (lead) for (const p of ev.at) if (countCalled() < CALLED_MAX) s.spawnMob?.(p.x, p.z, 'skeleton');
            }
            if ((ev.type === 'strike' || ev.type === 'whiff') && ev.move === 'diveBomb') {
                // The dive-bomb lands whether or not it caught the player: the ground breaks at its mark.
                if (felt) s.triggerCameraShake?.(1.6);
                if (lead) destroyVoxelsInRadius(new THREE.Vector3(rec.aimX, rec.aimY, rec.aimZ), DRAGON_MOVES.diveBomb.radius, Math.floor(SMASH() * 4) + 3);
            }
            if ((ev.type === 'strike' || ev.type === 'whiff') && (ev.move === 'roar' || ev.move === 'rage')) {
                // The roar happened whether or not it reached the player: the camera shakes (the trauma model, which
                // decays itself) and the blocks break around the dragon, where they are.
                if (felt) s.triggerCameraShake?.(1.8);
                if (lead) destroyVoxelsInRadius(new THREE.Vector3(nextX, nextY, nextZ), 5.0, Math.floor(SMASH() * 5) + 4);
            }
        }

        if (met === 'landed') {
            // Shot or dodged out of the sky: the ground it falls on knows it.
            if (felt) s.triggerCameraShake?.(2);
            fire.burst(nextX, currentGroundY + 0.3, nextZ, 44, 11, 2.8, 1.1, 'dust', -5);
            s.playSpatialSound?.('slam', [nextX, nextY, nextZ], 0.6, DRAGON_HEARD_M);
            if (lead) destroyVoxelsInRadius(new THREE.Vector3(nextX, currentGroundY, nextZ), 4, 8);
        }
        // The rain of fire, each ember let go in its turn, from high over its mark.
        const [ember] = rainRef.current;
        if (ember && now >= ember.due) {
            const { at: mark } = ember;
            rainRef.current.shift();
            spawnFireball({ x: mark.x + 9, y: mark.y + 34, z: mark.z + 5 }, mark);
        }
        if (delta > 0) burn(fire, rec, delta, nextX, nextY, nextZ);

        // The decal brightens as its windup closes, and goes when the move resolves or a perfect dodge cancels it.
        const decal = decalRef.current;
        if (decal.mesh) {
            if (!rec.move || now >= decal.until) showDecal(null, 0, 0);
            else if (dashUnderWay(rec, now)) decal.mesh.material.opacity = 0.3;
            else decal.mesh.material.opacity = decalOpacity(now, decal.until, decal.windupMs);
        }
        const ramp = rec.move ? windupRamp(now, rec.windupUntil || rec.castUntil, tellMs(rec)) : 0;
        glowHead(headMatRef.current, isFlashing, ramp);
        glowHead(boxHeadMatRef.current, isFlashing, ramp);

        // --- Step 3: High-Performance Visual Bullets Solver Loops ---

        // 1. Fly the fireballs to their marks; each bursts on its mark, hitting the player only if they stand on it.
        let hasDeadFireball = false;
        fireballsRef.current.forEach(f => {
            const outcome = stepFireball(f.flight, delta, cin.player);
            f.position.set(f.flight.x, f.flight.y, f.flight.z);
            f.life -= delta;

            // Direct mesh property manipulation to bypass React DOM updates
            const mesh = fireballMeshes.current.get(f.id);
            if (mesh) {
                mesh.position.copy(f.position);
            }

            if (delta > 0) for (let i = 0; i < 2; i++) fire.spark(f.position.x, f.position.y, f.position.z, spread(1.2), spread(1.2), spread(1.2), 1.5, 0.45);
            if (outcome !== 'flying') {
                f.life = -1;
                fire.burst(f.position.x, f.position.y - 0.6, f.position.z, 22, 7, 2, 0.6);
                s.playSpatialSound?.('magicExplosion', [f.position.x, f.position.y, f.position.z], 0.9, 25);
                if (outcome === 'hit') {
                    s.damagePlayer?.(tierDamage(FIREBALL_DAMAGE, bossTier), 'Dragon Fireball impact', fireballSource(f.flight));
                    // Camera shake via the trauma model; damagePlayer already owns the red damage vignette.
                    s.triggerCameraShake?.(1.4);
                }
                if (import.meta.env.DEV) {
                    const b = burstsRef.current;
                    b.count += 1;
                    b.log.push({ x: f.flight.x, z: f.flight.z, hit: outcome === 'hit', at: { x: f.flight.at.x, z: f.flight.at.z } });
                    if (b.log.length > BURST_LOG) b.log.shift();
                }
            }

            if (f.life <= 0) hasDeadFireball = true;
        });

        // 2. Process active lava circles
        let hasDeadLava = false;
        lavaZonesRef.current.forEach(l => {
            l.life -= delta;

            const mesh = lavaZoneMeshes.current.get(l.id);
            const forming = now < l.telegraphUntil;
            if (mesh) {
                if (forming) {
                    // TELEGRAPH: the ring grows in + blinks fast as a danger warning (no damage yet) so
                    // the player can read where the lava lands and step out before it arms.
                    const wr = windupRamp(now, l.telegraphUntil, LAVA_WINDUP_MS); // 0 -> 1 as it arms
                    mesh.material.opacity = 0.25 + 0.4 * Math.abs(Math.sin(now * 0.012));
                    mesh.scale.setScalar(0.4 + 0.6 * wr);
                } else {
                    // ARMED hot lava: fade out over its life, gentle pulse.
                    mesh.material.opacity = 0.5 * Math.max(0, l.life / 6.0);
                    mesh.scale.setScalar(1.0 + Math.sin(state.clock.elapsedTime * 4) * 0.05);
                }
            }

            // Only once armed: the forming ring is the warning and does no harm.
            if (!forming && delta > 0 && l.life > 0.6 && Math.random() < delta * 26) {
                const a = Math.random() * Math.PI * 2, r = LAVA_RADIUS_M * Math.sqrt(Math.random());
                fire.spark(l.position.x + Math.cos(a) * r, l.position.y + 0.2, l.position.z + Math.sin(a) * r, 0, 1.6, 0, 1.5, 0.8, 'flame', 2.5);
            }
            if (!forming && lavaBurns(l.position, cin.player) && now - l.lastDamageTime > 500) {
                l.lastDamageTime = now;
                s.damagePlayer?.(tierDamage(LAVA_TICK_DAMAGE, bossTier), 'Burning Lava AOE', [l.position.x, l.position.y, l.position.z]);
            }

            if (l.life <= 0) hasDeadLava = true;
        });

        // Re-mesh cleanup on bullet destruction (very low frequency compared to frame ticks)
        if (hasDeadFireball) {
            fireballsRef.current = fireballsRef.current.filter(f => f.life > 0);
            setEffects(prev => ({ ...prev, fireballs: [...fireballsRef.current] }));
        }
        if (hasDeadLava) {
            lavaZonesRef.current = lavaZonesRef.current.filter(l => l.life > 0);
            setEffects(prev => ({ ...prev, lavaZones: [...lavaZonesRef.current] }));
        }

        // Damage hit visual flash timer decay. The transition OUT is a membership change too: without
        // it the flash would latch on until the next hit re-rendered it.
        if (flashTime.current > 0) {
            flashTime.current -= delta;
            if (flashTime.current <= 0) setIsFlashing(false);
        }

        // Animate Boss wings/tail mesh. A staggered or knocked-down dragon droops its head and folds its wings.
        if (downed) {
            meshRef.current.rotation.x = STAGGER_PITCH;
            poseWings(leftWingRef.current, rightWingRef.current, STAGGER_WING_Z);
            return;
        }
        // Premium wing flapping motion
        const flapSpeed = bossPhase === 0 ? 5.5 : 2.5;
        poseWings(leftWingRef.current, rightWingRef.current, 0.2 + Math.sin(state.clock.elapsedTime * flapSpeed) * 0.4);
    });

    if (!(bossActive || dying) || !bossPositionRef?.current) return null;

    const phase = tierPhases[bossPhase] ?? tierPhases[0]!;

    // Satisfying damage indicator color values and majestic obsidian styling
    const bodyColor = isFlashing ? "#ef4444" : "#111029"; // Hyper-obsidian deep indigo black — UNCHANGED
    const bodyEmissive = isFlashing ? "#ef4444" : phase.color; // the phase colour; WHERE it lands is the fix
    // B3/Q15: emissive by surface KIND, not one value flooding the armour. See characterStyle.js —
    // plates get a sheen, membranes carry the phase colour. The old single `emissiveIntensityVal` put
    // 0.8-2.2 on the torso and 40% of that on the wings, which is backwards: the surface light should
    // pass through was dimmer than the surface it should only graze.
    const plateEmissive = bossEmissiveIntensity('plate', bossPhase, isFlashing);
    const membraneEmissive = bossEmissiveIntensity('membrane', bossPhase, isFlashing);
    const edgeColor = dragonEdge(bossPhase).color;
    const eyeColor = isFlashing ? "#ffffff" : edgeColor;

    return (
        <group name="crafty:dragon-chunk">
            {/* --- Dragon Core 3D Mesh Representation --- */}
            <group ref={meshRef} position={bossPositionRef.current} rotation={BOSS_REST.rotation}>
                {model && (
                    <model.Body
                        gltf={model.gltf}
                        edgeColor={edgeColor}
                        bossPhase={bossPhase}
                        glowIntensity={HEAD_REST_GLOW}
                        headMatRef={headMatRef}
                        holdRamp={HOLD_RAMP}
                        onReady={markBodyReady}
                    />
                )}
                {!bodyReady && !failed && [-0.3, 0.3].map((x) => (
                    <mesh key={x} position={[x, 3.5, 3.1]}>
                        <sphereGeometry args={[0.11, 10, 8]} />
                        <meshBasicMaterial color={eyeColor} toneMapped={false} />
                    </mesh>
                ))}
                {!bodyReady && failed && (
                    <>
                    {/* Torso */}
                    <mesh castShadow receiveShadow>
                        <boxGeometry args={[3, 2, 4]} />
                        <meshStandardMaterial
                            roughness={0.15}
                            metalness={0.9}
                            color={bodyColor}
                            emissive={bodyEmissive}
                            emissiveIntensity={plateEmissive}
                        />
                        {charOutline && <Outlines thickness={OUTLINE.boss.thickness} color={OUTLINE.color} toneMapped={false} />}
                    </mesh>
                    {/* Neck & Head. Its glow is the interim tell (until the segmented dragon): it climbs toward the danger red
                        as a windup closes (glowHead, written each frame), over the declarative rest value here. */}
                    <mesh castShadow receiveShadow position={[0, 1.4, 1.8]}>
                        <boxGeometry args={[1.4, 1.4, 2]} />
                        <meshStandardMaterial
                            ref={boxHeadMatRef}
                            roughness={0.15}
                            metalness={0.9}
                            color={bodyColor}
                            emissive={isFlashing ? "#ef4444" : BOSS_CONFIG.secondaryColor}
                            emissiveIntensity={isFlashing ? 3.0 : HEAD_REST_GLOW}
                        />
                        {charOutline && <Outlines thickness={OUTLINE.boss.thickness} color={OUTLINE.color} toneMapped={false} />}
                    </mesh>
                    {/* Wings (Left / Right flapping) */}
                    <mesh ref={leftWingRef} castShadow receiveShadow position={[-2.6, 0.8, 0]} rotation={[0, 0, 0.2]}>
                        <boxGeometry args={[2.2, 0.15, 3]} />
                        <meshStandardMaterial
                            roughness={0.1}
                            metalness={0.95}
                            color={isFlashing ? "#ef4444" : BOSS_CONFIG.secondaryColor}
                            emissive={isFlashing ? "#ef4444" : phase.color}
                            emissiveIntensity={membraneEmissive}
                            transparent
                            opacity={0.85}
                        />
                    </mesh>
                    <mesh ref={rightWingRef} castShadow receiveShadow position={[2.6, 0.8, 0]} rotation={[0, 0, -0.2]}>
                        <boxGeometry args={[2.2, 0.15, 3]} />
                        <meshStandardMaterial
                            roughness={0.1}
                            metalness={0.95}
                            color={isFlashing ? "#ef4444" : BOSS_CONFIG.secondaryColor}
                            emissive={isFlashing ? "#ef4444" : phase.color}
                            emissiveIntensity={membraneEmissive}
                            transparent
                            opacity={0.85}
                        />
                    </mesh>
                    {/* Glowing Eyes */}
                    <mesh castShadow receiveShadow position={[-0.4, 1.7, 2.7]}>
                        <sphereGeometry args={[0.22, 8, 8]} />
                        <meshBasicMaterial color={eyeColor} toneMapped={false} />
                    </mesh>
                    <mesh castShadow receiveShadow position={[0.4, 1.7, 2.7]}>
                        <sphereGeometry args={[0.22, 8, 8]} />
                        <meshBasicMaterial color={eyeColor} toneMapped={false} />
                    </mesh>
                    {/* iter-172 dragon silhouette features (horns / tail / back-ridge) — torso material so
                        they flash + phase-color with the body; the boss outline carries the silhouette. */}
                    {DRAGON_FEATURES.map((f, i) => (
                        <mesh key={`dragf-${i}`} castShadow receiveShadow position={f.pos} rotation={f.rot}>
                            <boxGeometry args={f.box} />
                            <meshStandardMaterial
                                roughness={0.15}
                                metalness={0.9}
                                color={bodyColor}
                                emissive={bodyEmissive}
                                emissiveIntensity={plateEmissive}
                            />
                            {charOutline && <Outlines thickness={OUTLINE.boss.thickness} color={OUTLINE.color} toneMapped={false} />}
                        </mesh>
                    ))}
                    </>
                )}
                <PooledLight color={phase.color} intensity={2.5} distance={15} />
            </group>

            {/* --- The ground decals: one per shape, hidden until a windup shows one (render/dragonTelegraphs.js). In
                world space, outside the dragon's group, so they lie where the move lands, not where the dragon turns. --- */}
            {(Object.keys(DECAL_GEOMETRY) as Decal['shape'][]).map((shape) => (
                <mesh key={shape} ref={(el: Glow | null) => { decalMeshes.current[shape] = el; }} visible={false} renderOrder={2}>
                    {shape === 'lane' ? <planeGeometry args={DECAL_GEOMETRY.lane} onUpdate={fromItsEnd} /> : <ringGeometry args={DECAL_GEOMETRY[shape]} />}
                    <meshBasicMaterial color={DECAL_COLOR} transparent opacity={0} depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
                </mesh>
            ))}
            <DragonFire fire={fire} />

            {/* --- High Performance Instanced/Mesh Effects Rendering Sheets --- */}

            {/* 1. Aerial Fireballs, each with its mark on the ground until it bursts there */}
            {effects.fireballs.map(f => (
                <React.Fragment key={f.id}>
                    <mesh ref={(el: THREE.Mesh | null) => { if (el) fireballMeshes.current.set(f.id, el); else fireballMeshes.current.delete(f.id); }} position={f.position}>
                        <sphereGeometry args={[0.32, 12, 12]} />
                        <meshBasicMaterial color="#ffd8a0" toneMapped={false} />
                        <PooledLight color="#f97316" intensity={2.0} distance={6} />
                    </mesh>
                    {/* Draped once per fireball: this ref runs on every render of the effects list. */}
                    <mesh ref={el => { if (el && el.userData.mark !== f.id) { placeDecal(el, f.mark, f.markY, useGameStore.getState().getMobGroundLevel); el.userData.mark = f.id; } }} renderOrder={2}>
                        <ringGeometry args={DECAL_GEOMETRY.disc} />
                        <meshBasicMaterial color={DECAL_COLOR} transparent opacity={FIREBALL_MARK_OPACITY} depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
                    </mesh>
                </React.Fragment>
            ))}

            {/* 2. Dynamic Burn Lava Zones */}
            {effects.lavaZones.map(l => (
                <mesh
                    key={l.id}
                    ref={(el: Glow | null) => { if (el) lavaZoneMeshes.current.set(l.id, el); else lavaZoneMeshes.current.delete(l.id); }}
                    position={l.position}
                    rotation={[-Math.PI / 2, 0, 0]}
                    receiveShadow
                >
                    <ringGeometry args={[0.1, LAVA_RADIUS_M, 32]} />
                    <meshBasicMaterial color="#ef4444" transparent opacity={0.4} depthWrite={false} />
                </mesh>
            ))}
        </group>
    );
});

/** Wings at `z` (left) and its mirror (right). */
function poseWings(left: THREE.Object3D | null, right: THREE.Object3D | null, z: number) {
    if (!left || !right) return;
    left.rotation.z = z;
    right.rotation.z = -z;
}

/** The head's glow `ramp` (0..1) of the way through a windup, toward the danger red; a hit's flash wins. An imperative
 *  write each frame, over the declarative rest value the head renders with. */
function glowHead(mat: HeadGlow['current'], flashing: boolean, ramp: number) {
    if (!mat) return;
    if (flashing) { mat.emissive.copy(HIT_RED); mat.emissiveIntensity = HEAD_TELL_GLOW; return; }
    mat.emissive.copy(HEAD_GLOW).lerp(DANGER, ramp);
    mat.emissiveIntensity = HEAD_REST_GLOW + (HEAD_TELL_GLOW - HEAD_REST_GLOW) * ramp;
}

/** A plane drawn from its near end rather than its middle, once. */
function fromItsEnd(g: THREE.BufferGeometry) {
    if (g.userData.fromEnd) return;
    g.userData.fromEnd = true;
    g.translate(0.5, 0, 0);
}

const spread = (v: number) => (Math.random() - 0.5) * 2 * v;

/** The fire at its mouth: a glow gathering through the breath's windup and a rain's or a fireball's, then the breath itself. */
function burn(fire: ReturnType<typeof makeFire>, rec: BossCombat, dt: number, x: number, y: number, z: number) {
    const hx = Math.sin(rec.yaw), hz = Math.cos(rec.yaw);
    const mx = x + hx * 3, my = y + 1.3, mz = z + hz * 3;
    if (rec.strike === 'breath') {
        const m = DRAGON_MOVES.breath;
        for (let n = Math.random() + dt * 190; n >= 1; n--) {
            const a = rec.yaw + (Math.random() - 0.5) * m.arc * 0.9, v = (m.reach / 0.48) * (0.75 + Math.random() * 0.35);
            fire.spark(mx, my, mz, Math.sin(a) * v, -0.5 + spread(1.2), Math.cos(a) * v, 0.9 + Math.random() * 1.1, 0.62, 'breath', 3);
        }
    } else if ((rec.move === 'breath' || rec.move === 'fireball' || rec.move === 'barrage') && Math.random() < dt * 40) {
        fire.spark(mx + spread(0.9), my + spread(0.7), mz + spread(0.9), -hx, 0.5, -hz, 1.1, 0.35, 'flame', 0);
    } else if (rec.move === 'rage' && Math.random() < dt * 90) {
        const a = Math.random() * Math.PI * 2;
        fire.spark(x + Math.cos(a) * 2.5, y + Math.random() * 2, z + Math.sin(a) * 2.5, Math.cos(a) * 2, 3, Math.sin(a) * 2, 1.8, 0.7, 'violet', 3);
    }
}
