// BossEntity.tsx — the Shadow Dragon R3F render (extracted from AdvancedGameFeatures S3-M4 p4 T4; byte-exact); its
// terrain smash is world/bossSmash.js.
import { eyeOf } from './playerEye.ts';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
// The boss's body light and each fireball's light mount with them: from the fixed light pool (render/lightPool.jsx).
import { PooledLight } from './lightPool.tsx';
import { useGameStore } from '../store/useGameStore.tsx';
import { dragonEdge } from './characterStyle.ts';
import { BOSS_CONFIG } from '../game/bossConfig.ts';
import { bossTierStats, tierDamage } from '../game/bossTier.ts';
import { dragonFoe } from '../fight/dragonFoe.ts';
import { fightHurts } from '../fight/hurts.ts';
import { bossCombat, resetBossCombat } from '../game/bossCombat.ts';
import { tellMs, dashUnderWay, DRAGON_MOVES, launchFireball, stepFireball, fireballSource, lavaBurns } from '../game/dragonMoves.ts';
import { LANDED_Y } from '../game/dragonFlight.ts';
import { dragonStep, lavaAt } from '../game/dragonStep.ts';
import { DragonFire, makeFire } from './DragonFire.tsx';
import { worldDelta, isWorldFrozen, worldNow } from '../game/worldClock.ts';
import { dragonFalls } from '../game/slowMo.ts';
import { windupRamp } from '../game/attackTelegraph.ts';
import { DRAGON_HEARD_M, dragonVoice } from '../audio/dragonVoice.ts';
import { lookbookDragonHold } from './lookbookState.ts';
import { dragonModel, loadDragonModel } from './dragonModel.ts';
import { decalFor, decalOpacity, decalSpin, placeDecal, DECAL_GEOMETRY, DECAL_LIFT } from './dragonTelegraphs.ts';
import { UI } from '../theme/tokens.ts';
import { registerTestHook } from '../devtest/testBridge.ts';
import { whileAway } from '../net/heartbeat.ts';
import type { BossCombat } from '../game/bossCombat.ts';
import type { DragonMove, Flight } from '../game/dragonMoves.ts';
import type { Decal } from './dragonTelegraphs.ts';
import type { DragonBody } from './DragonBody.tsx';
import type { DragonHold } from './lookbookSeam.ts';
import type { Point, Triple } from '../types/place.ts';

// M2 #4 Slice 3: boss lava-AoE telegraph. The lava ring (already a ground decal) now appears + grows as
// a HARMLESS warning for this window before it arms (starts dealing damage), so the player can read it
// and step out -- it used to spawn instantly at the player's feet (undodgeable). Heavier than the mob
// 380ms windup: it's a big AoE you must walk clear of. Tunable -> Kevin FEEL #50.
const LAVA_WINDUP_MS = 750;

/** How far off its roar and its landing shake the camera. */
const FELT_M = 48;
/** The longest step it flies out of sight, seconds. */
const AWAY_STEP_S = 0.1;
/** The tail goes all the way round in this long. */
const SWEEP_MS = 380;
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

// The stagger pose: head down.
const STAGGER_PITCH = 0.3;
// The head's emissive at rest (the declarative value) and at the strike of a windup.
const HEAD_REST_GLOW = 0.6;
const HEAD_TELL_GLOW = 3.0;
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
/** Between two askings for its body, each of which already tries for half a minute (utils/askAgain.ts). */
const ASKS_AGAIN_MS = 10_000;
/** It circles once in view before its first fireball. */
const ENTERS_MS = 2200;
const finite = (y: number | null | undefined): y is number => Number.isFinite(y);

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
    bossPhase: number; bossTier?: number;
}

export const BossEntity = React.memo(({ bossActive, dying = false, bossPositionRef, bossPhase, bossTier = 0 }: BossProps) => {
    const bossHealth = useGameStore((s) => s.bossHealth);
    // C3: a returning dragon's per-phase speed and damage are its TIER's (game/bossTier.js); tier 0 is BOSS_CONFIG.
    const { phases: tierPhases, health: fullHealth } = useMemo(() => bossTierStats(bossTier), [bossTier]);
    const meshRef = useRef<THREE.Group>(null);
    const headMatRef: HeadGlow = useRef(null);
    const { camera } = useThree();

    const prevHealth = useRef(bossHealth);
    const flashTime = useRef(0);
    // Until its body is here (render/dragonModel.ts) only its eyes are, in the dark. A download that will not come is asked for again.
    const [model, setModel] = useState(dragonModel);
    const [asked, askAgain] = useState(0);
    useEffect(() => {
        if (model) return undefined;
        let timer: ReturnType<typeof setTimeout> | undefined, live = true;
        void loadDragonModel().then((m) => { if (!live) return; if (m) setModel(m); else timer = setTimeout(() => askAgain((n) => n + 1), ASKS_AGAIN_MS); });
        return () => { live = false; clearTimeout(timer); };
    }, [model, asked]);

    useEffect(() => {
        if (bossHealth < prevHealth.current) flashTime.current = 0.18; // red for 180 ms
        prevHealth.current = bossHealth;
    }, [bossHealth]);

    // The shared record (game/bossCombat.js) outlives this component; an unmount (the kill, a give-up) must not leave an
    // active record with a pending windup for a perfect dodge to "parry". A fight opens with the dragon circling: its
    // first move comes after ENTERS_MS, not on the frame it wakes.
    useEffect(() => {
        bossCombat.nextAt = worldNow() + ENTERS_MS;
        return () => { resetBossCombat(bossCombat); };
    }, []);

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

    // The leader looks at another tab, and friends are still in the fight: it flies on, with nothing drawn or heard here.
    const away = useRef<(dt: number) => void>(() => {});
    away.current = (dt) => {
        const pos = bossPositionRef.current;
        if (!bossActive || !pos || !bossCombat.active) return;
        const at = placeRef.current, phase = tierPhases[bossPhase] ?? tierPhases[0]!, eye = eyeOf(camera).position;
        at.x = pos[0]; at.y = pos[1]; at.z = pos[2]; at.yaw = bossCombat.yaw;
        bossCombat.health = bossHealth;
        for (let left = Math.min(dt, 2); left > 1e-4; left -= AWAY_STEP_S) dragonStep(at, { tier: bossTier, phase: bossPhase, speed: phase.speed, damage: phase.damage, eye, away: true }, worldNow(), Math.min(left, AWAY_STEP_S));
        bossPositionRef.current = [at.x, at.y, at.z];
    };
    useEffect(() => { const f = (dt: number) => away.current(dt); whileAway.add(f); return () => { whileAway.delete(f); }; }, []);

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
            showDecal(null, 0, 0); // the blow it warned of will not come
            if (!bossCombat.dyingAt) {
                bossCombat.dyingAt = worldNow();
                useGameStore.getState().playSpatialSound?.('death:dragon', bossPositionRef.current, 1, DRAGON_HEARD_M);
            }
            const fall = dragonFalls(worldNow() - bossCombat.dyingAt);
            const [bx, by, bz] = bossPositionRef.current;
            const gy = useGameStore.getState().getMobGroundLevel?.(bx, bz);
            const floor = finite(gy) ? gy + LANDED_Y : by;
            const mesh = meshRef.current;
            // It dies by its own clip (render/dragonPose.ts), level and on the ground: it falls toward what is below it, never up into the air.
            mesh.position.set(bx, by - Math.max(0, by - floor) * fall, bz);
            mesh.rotation.x = leanRef.current.pitch * (1 - fall);
            mesh.rotation.z = leanRef.current.roll * (1 - fall);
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
            glowHead(headMatRef.current, flashTime.current > 0, ramp);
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
        const eye = eyeOf(camera).position;
        // --- Step 1: its body flies, and its machine does what it does (game/dragonStep.ts) ---
        const downed = rec.staggerUntil > now || rec.knockdownUntil > now;
        const at = placeRef.current, was = rec.yaw;
        at.x = bx; at.y = by; at.z = bz; at.yaw = rec.yaw;
        const { ground: currentGroundY, met, events, player } = dragonStep(at, { tier: bossTier, phase: bossPhase, speed: phase.speed, damage: phase.damage, eye }, now, delta);
        const nextX = at.x, nextY = at.y, nextZ = at.z;

        bossPositionRef.current = [nextX, nextY, nextZ];
        meshRef.current.position.set(nextX, nextY, nextZ);
        // It banks into its turns and noses down into a dive; the tail's sweep takes the whole body round.
        const turned = Math.atan2(Math.sin(at.yaw - was), Math.cos(at.yaw - was));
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

        const hx = Math.sin(at.yaw), hz = Math.cos(at.yaw);
        // --- Step 2: what it did, seen and heard here, and landed on the player at this page ---
        const s = useGameStore.getState();
        const felt = Math.hypot(camera.position.x - nextX, camera.position.z - nextZ) < FELT_M; // a friend may fight it across the map
        for (const ev of events) {
            const voice = dragonVoice(ev);
            if (voice) s.playSpatialSound?.(voice[0], [nextX, nextY, nextZ], voice[1], DRAGON_HEARD_M);
            if (ev.type === 'windup') {
                showDecal(decalFor(ev, rec.position), ev.until, ev.until - now);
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
                const [x, y, z] = lavaAt(ev.at);
                spawnLavaZone(new THREE.Vector3(x, y + 0.05, z));
            } else if (ev.type === 'barrage') {
                for (const m of ev.marks) rainRef.current.push({ at: m, due: now + m.afterMs });
            } else if (ev.type === 'fall') {
                if (felt) s.triggerCameraShake?.(0.8);
            } else if (ev.type === 'crash') {
                if (felt) s.triggerCameraShake?.(1.8);
                fire.burst(nextX + hx * 2.5, nextY + 0.5, nextZ + hz * 2.5, 30, 8, 2.4, 0.9, 'dust', -4);
                s.playSpatialSound?.('slam', [nextX, nextY, nextZ], 0.7, DRAGON_HEARD_M);
            }
            if ((ev.type === 'strike' || ev.type === 'whiff') && ev.move === 'diveBomb') {
                // The dive-bomb lands whether or not it caught the player: the ground breaks at its mark.
                if (felt) s.triggerCameraShake?.(1.6);
            }
            if ((ev.type === 'strike' || ev.type === 'whiff') && (ev.move === 'roar' || ev.move === 'rage')) {
                // The roar happened whether or not it reached the player: the camera shakes (the trauma model, which
                // decays itself) and the blocks break around the dragon, where they are.
                if (felt) s.triggerCameraShake?.(1.8);
            }
        }

        if (met === 'landed') {
            // Shot or dodged out of the sky: the ground it falls on knows it.
            if (felt) s.triggerCameraShake?.(2);
            fire.burst(nextX, currentGroundY + 0.3, nextZ, 44, 11, 2.8, 1.1, 'dust', -5);
            s.playSpatialSound?.('slam', [nextX, nextY, nextZ], 0.6, DRAGON_HEARD_M);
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
        glowHead(headMatRef.current, flashTime.current > 0, ramp);

        // --- Step 3: High-Performance Visual Bullets Solver Loops ---

        // 1. Fly the fireballs to their marks; each bursts on its mark, hitting the player only if they stand on it.
        let hasDeadFireball = false;
        fireballsRef.current.forEach(f => {
            const outcome = stepFireball(f.flight, delta, player);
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
            if (!forming && lavaBurns(l.position, player) && now - l.lastDamageTime > 500) {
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

        if (flashTime.current > 0) flashTime.current -= delta;
        // A staggered or knocked-down dragon droops its head.
        if (downed) meshRef.current.rotation.x = STAGGER_PITCH;
    });

    if (!(bossActive || dying) || !bossPositionRef?.current) return null;

    const phase = tierPhases[bossPhase] ?? tierPhases[0]!;

    const edgeColor = dragonEdge(bossPhase).color;

    return (
        <group name="crafty:dragon-chunk">
            {/* --- Dragon Core 3D Mesh Representation --- */}
            <group ref={meshRef} position={bossPositionRef.current}>
                {model && (
                    <model.Body
                        gltf={model.gltf}
                        edgeColor={edgeColor}
                        bossPhase={bossPhase}
                        glowIntensity={HEAD_REST_GLOW}
                        headMatRef={headMatRef}
                        holdRamp={HOLD_RAMP}
                    />
                )}
                {!model && [-0.3, 0.3].map((x) => (
                    <mesh key={x} position={[x, 3.5, 3.1]}>
                        <sphereGeometry args={[0.11, 10, 8]} />
                        <meshBasicMaterial color={edgeColor} toneMapped={false} />
                    </mesh>
                ))}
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
