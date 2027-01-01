import { DriftStones } from './DriftStones.tsx';
import { LawFloor } from './LawFloor.tsx';
import { LawView } from './LawView.tsx';
import React, { useRef, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Point } from '../types/place.ts';
import type { BuildRayHit } from './buildRay.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { useGameSounds } from '../audio/SoundManager.jsx';
import { useRapier, useAfterPhysicsStep } from '@react-three/rapier';
import { startTerrain } from './terrainStream.ts';
import { breakUp } from './breakUp.ts';
import { grownColliders, saplingOnRay, treeFelled } from './chop.ts';
import { grownAt } from './breakThings.ts';
import { landMaterial } from './terrainNodeMaterial.ts';
import { GameMethods } from '../GameMethods.ts';
import { getInput } from '../input/inputState.ts';
import { moodRef, skyFrameRef, sunDirRef } from '../render/mood.ts';
import { HubRender } from '../render/HubRender.tsx';
import { LookoutSlot } from '../travel/LookoutSlot.tsx';
import { LAND_ONLY } from './structureColliders.ts';
import { movesAbout } from '../game/movingGround.ts';
import { placeAtHit } from './placeAtHit.ts';
import { mineAtHit, creditBrokenBlock } from './mineAtHit.ts';
import { createCellEdits } from './cellEdits.ts';
import { mineTarget } from './buildTarget.ts';
import { readReticle } from '../input/reticle.ts';
import { eyeOf } from '../render/playerEye.ts';
import { castBuildRay as castBuildRayFrom, castRayNearest, oreAhead, oreMeant } from './buildRay.ts';
import { createPlacedCellColliders, createEditSeq } from './placedCellColliders.ts';
import { loadedChunkSet, chunkOf, CHUNK_SIZE } from './loadedChunks.ts';
import { createLand } from './land.ts';
import { renderDistanceFor } from '../render/tierGovernor.ts';
import { createGroundIndex } from './groundIndex.ts';
import { overIce } from './winterIce.ts';
import { floorWithSteps } from '../game/mobFloor.ts';
import { stance } from '../game/stanceState.ts';
import { travelLead } from '../travel/travel.ts';
import { Later, lazySlot } from '../utils/late.ts';
import { askEyeLight } from './caves/eyeLight.ts';
import { CapLights } from '../render/CapLight.tsx';
import { MinersLight } from '../render/MinersLight.tsx';
import { pictureAsked } from '../render/snapshot.ts';
import type { ToLand } from './landMessages.ts';

const Chests = lazySlot(() => import('../drops/Chests.tsx'));
const LandmarkModels = lazySlot(() => import('../render/LandmarkModels.tsx'));
// The trees load after the world first draws (render/trees).
const TreeField = lazySlot(() => import('../render/TreeField.tsx'));
// What grows on the ground too: its shaders and geometry come in one lazy chunk, and the land draws bare until it lands.
const GroundCover = lazySlot(() => import('../render/GroundCover.tsx'));
const OreField = lazySlot(() => import('../render/ore/OreField.tsx'));
const SeaLife = lazySlot(() => import('../render/SeaLife.tsx'));

/** How many chunks each way the player sees now. */
const viewRadius = () => { const { qualityTier, renderDistancePin } = useGameStore.getState(); return renderDistanceFor(qualityTier, renderDistancePin); };

// How often the streamer looks at where the player is. A base run crosses a chunk in over a second.
const FOLLOW_MS = 100;

/** Already at work since the title (index.tsx); started here where a page has no title. */
const terrain = startTerrain();
const { worker, streamer } = terrain;
// The placement numbering the worker echoes on its meshes lives exactly as long as the worker (world/placedCellColliders.ts).
const nextEditSeq = createEditSeq();
// The build verbs' answers from the worker (a batch's cells_edited, a lone removal's block_broken), heard for as long as
// the worker lives, not while Terrain is mounted, so what a click spent or took is paid back and recorded whatever
// unmounts before the answer (world/cellEdits.ts). A player's lone mine is heard by the break sound MinecraftWorld hands in
// while it is mounted, its sound hook's; one answered after it unmounts is paid and counted, unheard.
const breakHeard: { play: ReturnType<typeof useGameSounds>['playBlockBreak'] | null } = { play: null };
const post = (msg: ToLand) => worker.postMessage(msg);
const cellEdits = createCellEdits((msg) => worker.postMessage(msg), { onBroken: (b) => creditBrokenBlock(b, breakHeard.play) });
worker.addEventListener('message', (e) => cellEdits.heard(e.data));
worker.addEventListener('message', (e) => breakUp(e.data));
/** When the land last gave way to a blow, page clock: whoever digs goes on digging. */
let dugAt = -Infinity;
const DIGGING_MS = 6000;
worker.addEventListener('message', (e) => { if (e.data.type === 'block_broken') dugAt = performance.now(); });
worker.addEventListener('message', (e) => { if (e.data.type === 'tree_felled') treeFelled(e.data.payload); });

// --- TARGET BLOCK OUTLINE ---
/** The eight corners of a block, each three short strokes along its edges: it says which one, and hides none of it. */
function cornerMarks(size = 1.01, stroke = 0.2) {
    const at: number[] = [], h = size / 2;
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) for (const axis of [0, 1, 2]) {
        const from = [x * h, y * h, z * h], to = [...from];
        to[axis] -= Math.sign(from[axis]) * stroke;
        at.push(...from, ...to);
    }
    return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
}
const TargetOutline = () => {
    const meshRef = useRef<THREE.LineSegments>(null);
    const { camera } = useThree();
    const { rapier, world } = useRapier();
    const playerRigidBodyRef = useGameStore(state => state.playerRigidBodyRef);
    const lastCast = useRef(0);
    const lastCameraPos = useRef(new THREE.Vector3());
    const lastCameraRot = useRef(new THREE.Vector3());

    const marks = React.useMemo(() => cornerMarks(), []);
    const camRotVec = React.useMemo(() => new THREE.Vector3(), []);
    const direction = React.useMemo(() => new THREE.Vector3(), []), reach = React.useMemo(() => new THREE.Vector3(), []);

    useFrame((state) => {
        if (!meshRef.current || !world || !getInput().active || useGameStore.getState().missionShot || pictureAsked()) {
            if (meshRef.current) meshRef.current.visible = false;
            return;
        }
        // Only for whoever builds or digs: on everybody else's way it was a wire cube in a meadow.
        if (!useGameStore.getState().building && performance.now() - dugAt > DIGGING_MS) { meshRef.current.visible = false; return; }
        // A click that strikes a mob takes no block (input/reticle.ts), so the outline does not frame the wall behind it.
        // The next frame that would take one casts at once.
        // In a fight it frames none: a box round the ground under a monster's feet is in the way of it.
        if (readReticle() === 'strike' || stance.engaged) {
            meshRef.current.visible = false;
            lastCast.current = -Infinity;
            return;
        }

        const now = state.clock.elapsedTime;
        camRotVec.set(eyeOf(camera).rotation.x, eyeOf(camera).rotation.y, eyeOf(camera).rotation.z);
        const posDeltaSq = eyeOf(camera).position.distanceToSquared(lastCameraPos.current);
        const rotDeltaSq = camRotVec.distanceToSquared(lastCameraRot.current);
        
        // Throttled raycast: Only update at 20Hz OR if camera moved/rotated significantly
        if (now - lastCast.current < 0.05 && posDeltaSq < 0.001 && rotDeltaSq < 0.001) {
            return; // Skip raycast, retain current outline position
        }
        
        lastCast.current = now;
        lastCameraPos.current.copy(eyeOf(camera).position);
        lastCameraRot.current.copy(camRotVec);

        eyeOf(camera).getWorldDirection(direction);
        const rayStart = eyeOf(camera).position;
        
        const ray = new rapier.Ray(
            { x: rayStart.x, y: rayStart.y, z: rayStart.z },
            { x: direction.x, y: direction.y, z: direction.z }
        );
        
        const playerRigidBody = playerRigidBodyRef?.current;
        const playerHandle = playerRigidBody?.handle;
        const filterPredicate = (collider: RAPIER.Collider) => {
            if (playerHandle === undefined) return true;
            const parent = collider.parent();
            return !parent || parent.handle !== playerHandle;
        };
        // What moves by itself is no cell to aim at: every world query here passes EXCLUDE_DYNAMIC.
        // The cells placed since the last step are cast against too (world/buildRay.ts): the outline frames what the click hits.
        const hit = castRayNearest(world, ray, 8.0, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, playerRigidBody, filterPredicate, GameMethods.placedCells?.unindexed(), LAND_ONLY);
        if (hit && !movesAbout(hit.collider)) { // a ship's deck or a giant's shell holds no block
            // #72 sweep fix: `timeOfImpact`, not the legacy `toi` (undefined -> NaN target ->
            // the block-target outline never resolved a real voxel).
            // Ore is seen by its own light, and needs no frame; nor does the bare rock beside it, whose blow lands on the ore.
            if (oreAhead(rayStart, direction, hit.timeOfImpact) || saplingOnRay(rayStart, direction, hit.timeOfImpact)) { meshRef.current.visible = false; return; }
            reach.copy(direction).multiplyScalar(hit.timeOfImpact);
            const hitPoint = rayStart.clone().add(reach), cell = mineTarget(hitPoint, reach, useGameStore.getState(), hit.normal);
            if (oreMeant(cell, hitPoint, direction, hit.collider)) { meshRef.current.visible = false; return; }
            meshRef.current.position.set(cell.x + 0.5, cell.y + 0.5, cell.z + 0.5);
            // A mission's own stone takes no blow and no block, so it is not framed (missions/ward.ts).
            // A tree or a boulder is one thing, not the cells under it.
            const grown = hit.collider && grownColliders.has(hit.collider.handle) ? grownAt(cell, hitPoint) : null;
            if (grown?.tree || grown?.thing) { meshRef.current.visible = false; return; }
            meshRef.current.visible = GameMethods.mission?.ward(cell.x, cell.y, cell.z) !== 'stone' || (useGameStore.getState().worldBlocks.get(`${cell.x}_${cell.y}_${cell.z}`) ?? 0) > 0;
        } else {
            meshRef.current.visible = false;
        }
    });

    return (
        <lineSegments ref={meshRef} geometry={marks} name="aimed-block" visible={false}>
            <lineBasicMaterial color="#ffffff" opacity={0.75} transparent />
        </lineSegments>
    );
};

// The ring of a hold at a shrine: the night chunk's (night/shrineHoldViews.tsx), mounted only while one is live.
const HoldRingSlot = () => {
    const Ring = useGameStore((s) => (s.shrineHold ? s.holdViews?.Ring : null));
    return Ring ? <Ring /> : null;
};
// The lords of the dark (night/lords): tonight's in the fire, the one that fights, and the stones of those that fell.
const LordSlot = () => {
    const World = useGameStore((s) => s.lordViews?.World ?? null);
    return World ? <World /> : null;
};
// What burns, and the dark's edge, where friends hold the night (vigil/scene.tsx).
const VigilSlot = () => {
    const World = useGameStore((s) => s.vigilViews?.World ?? null);
    return World ? <World /> : null;
};
// A mission's place while the player is near it: its water, bells, doors and lights (missions/scene.jsx), and the pup a
// mission gave them, wherever they are.
const MissionSlot = () => {
    const Scene = useGameStore((s) => s.missionViews?.Scene ?? null);
    return Scene ? <React.Suspense fallback={null}><Scene /></React.Suspense> : null;
};
// The player's ship (ship/ShipScene.tsx), once her chunk has come.
const ShipSlot = () => {
    const Scene = useGameStore((s) => s.shipViews?.Scene ?? null);
    return Scene ? <React.Suspense fallback={null}><Scene /></React.Suspense> : null;
};
export const MinecraftWorld = React.memo(function MinecraftWorldRender() {
    const { camera } = useThree();
    const { rapier, world } = useRapier();
    const { playBlockPlace, playBlockBreak } = useGameSounds();

    // Where every column's ground is, for whatever asks (world/groundIndex.ts): the chunks and the placed cells below feed it.
    const ground = React.useMemo(() => createGroundIndex(), []);
    // Each placed cell is solid from the click: a stand-in collider until its chunk's trimesh is indexed
    // (world/placedCellColliders.ts). The Player loop reads the colliders its sweep cannot see yet through GameMethods.
    const placedCells = React.useMemo(() => createPlacedCellColliders(world, rapier, nextEditSeq, ground), [world, rapier, ground]);
    useEffect(() => {
        GameMethods.placedCells = placedCells;
        return () => {
            delete GameMethods.placedCells;
            placedCells.clear();
        };
    }, [placedCells]);
    // The batched cell edit, for what breaks the world's blocks from outside a build verb (missions/bell/run.ts).
    useEffect(() => {
        GameMethods.editCells = cellEdits.request;
        return () => { delete GameMethods.editCells; };
    }, []);
    useAfterPhysicsStep(() => placedCells.afterStep());

    // The land material's own uniforms: the danger over its colours, and the air in front of it.
    useFrame((state) => {
        const mood = moodRef.current;                                   // smoothed by <Atmosphere>
        // THE PUBLISHED SKY FRAME (render/mood.ts skyFrameRef): the one frame <Atmosphere> resolved at the clock's
        // cycle, so the land hazes toward the horizon of this hour; a re-sample with no cycle would be noon's. Read
        // now, never retained.
        const frame = skyFrameRef.current;
        const u = landMaterial().userData.shader.uniforms;
        u.mood.value = mood;
        u.skyHorizon.value.copy(frame.skyHorizon); // S2 aerial haze target
        // The AO floor is the frame's `aoFloor`, aoFloorColor of the COMPOSED AMBIENT (the authored shadow tint).
        // It multiplies the albedo of every occluded corner, so a sky colour here (blue by day, navy at night)
        // would tint them all. Its luminance is AO_FLOOR's; only the hue follows the light.
        u.uAoFloor.value.copy(frame.aoFloor);
        u.uTime.value = state.clock.elapsedTime;
        u.uSunDir.value.copy(sunDirRef.current);
    });
    // The chunks that stand, drawn, solid and answering for their floor (world/land.ts). Which are asked for, in what order,
    // and when each lands is the streamer's (world/chunkStreamer.ts).
    const land = React.useMemo(() => createLand({ world, rapier, material: landMaterial(), placedCells, ground, radius: viewRadius(), touch: useGameStore.getState().renderDistancePin !== null, from: { cx: chunkOf(camera.position.x), cz: chunkOf(camera.position.z) } }), [world, rapier, placedCells, ground]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        let wiped = false;
        const leave = terrain.show({
            publish: (chunks) => {
                land.show(chunks);
                // For the debug overlay and the probes, which poll it: written in place, since telling every subscriber of the
                // store at each chunk that lands costs more than the chunk.
                useGameStore.getState().debugChunks = chunks;
                // A load wiped the old world: its ground is gone with this change, so the probes answer from the new one alone
                // and the Player's hold on the loaded position may ask them (store worldReloading).
                if (wiped) { wiped = false; useGameStore.setState({ worldReloading: false }); }
            },
            wiped: () => { wiped = true; placedCells.clear(); },
        });
        return () => {
            leave();
            land.dispose();
            useGameStore.getState().debugChunks = null;
        };
    }, [land, placedCells]);

    useFrame(terrain.landFrame);
    useFrame(() => {
        const { x, y, z } = camera.position;
        const top = ground.topAt(x, z, true); // rock: a crown over the eye is no cave's roof
        land.mesh.look(chunkOf(x), chunkOf(z), top != null && top > y);
        const rings = land.mesh.cliffRings = viewRadius();
        landMaterial().userData.shader.uniforms.uCliffs.value.set(rings * CHUNK_SIZE * 0.62, rings * CHUNK_SIZE);
        const p = useGameStore.getState().playerRigidBodyRef?.current?.translation() ?? camera.position;
        land.firm(chunkOf(p.x), chunkOf(p.z));
        askEyeLight(post, performance.now(), ground.rev());
    });

    useEffect(() => {
        useGameStore.getState().setGetGeneratedChunks(loadedChunkSet);

        useGameStore.getState().setGetMobGroundLevel(ground.topAt);

        // The mobs' floor: the column's top above may be a roof or a canopy, so whatever moves a mob asks for the
        // floor under its feet instead.
        // A mission's buried wall is no floor's air: what stands in a walker's own cell there is a wall (missions/ward.ts). A
        // spell and what lies on the ground ask with no clearance: they need no room to stand, but a crate on an island in the
        // sky lies on the island. A blow asks with no reach either, and stops there.
        useGameStore.getState().setGetMobFloor((x, z, feet, clearance, reach) => {
            const land = overIce(ground.floorAt(x, z, feet, clearance, reach), x, z, feet), on = GameMethods.mission?.stepsAt?.(x, z, feet) ?? null, steps = clearance === 0 && (on === Infinity || reach === 0) ? null : on;
            const floor = floorWithSteps(land, steps, feet);
            return (clearance !== 0 || reach === 0) && floor !== null && floor <= feet + 0.1 && GameMethods.mission?.fills?.(x, feet + 0.5, z) ? Infinity : floor;
        });
        useGameStore.getState().setGetGroundRev(ground.rev);

        return () => {
            useGameStore.getState().setGetGeneratedChunks(null);
            useGameStore.getState().setGetMobGroundLevel(null);
            useGameStore.getState().setGetMobFloor(null);
            useGameStore.getState().setGetGroundRev(null);
        };
    }, [ground]);

    // The streamer follows the eye, or a load's place until the player stands there (so a far save streams once, round the
    // save, and never the origin first). The tier's radius is read here each tick, not subscribed (Game-Loop Isolation); on
    // a coarse pointer it is pinned to the boot tier (render/tierGovernor.ts renderDistanceFor).
    useEffect(() => {
        let timer = 0;
        const leadOut = { x: 0, z: 0 };
        const tick = () => {
            const e = camera.matrixWorld.elements;
            const l = Math.hypot(e[8], e[10]) || 1;
            const { resumeSpawn, playerRigidBodyRef: self } = useGameStore.getState(), at = resumeSpawn ?? camera.position;
            terrain.follow({ x: at.x, z: at.z, body: resumeSpawn ? null : self?.current?.translation(), hx: -e[8] / l, hz: -e[10] / l, leadFor: (radius: number) => travelLead(radius, CHUNK_SIZE, leadOut) });
            streamer.cull();
            if (document.visibilityState !== 'visible') streamer.landAll();
            timer = window.setTimeout(tick, FOLLOW_MS);
        };
        tick();
        return () => clearTimeout(timer);
    }, [camera]);

    // Terrain owns the one build ray and what mines, places and opens (the worker and Rapier are here); player/keys.ts sends each click to
    // exactly one of them through GameMethods and hands the same hit back in.
    useEffect(() => {
        // The single per-click build ray (world/buildRay.ts), which also sees the cells placed since the last step.
        const castBuildRay = () => castBuildRayFrom(world, rapier, eyeOf(camera), placedCells.unindexed());

        // The executors live in mineAtHit.ts and placeAtHit.ts so the unit suite drives the real verbs; the worker stays here.
        const mine = (h: BuildRayHit | null) => mineAtHit(h, { post: (msg) => worker.postMessage(msg), editCells: cellEdits.request, playBreak: playBlockBreak });
        const place = (h: BuildRayHit | null) => placeAtHit(h, { editCells: cellEdits.request, playPlace: playBlockPlace, cells: placedCells });

        const open = (h: BuildRayHit | null) => {
            if (!h || !h.chestTargeted) return;
            const store = useGameStore.getState();
            store.setActiveChestCoords(h.targetCoords);
            // The panel is a covering surface: InputManager gives the pointer back for every one (input/inputLive.ts).
            store.setShowChestInterface(true);
        };

        // M4: parametrized world ray (the anvil wall check) — same player-filtered cast, any origin/dir.
        const castWorldRay = (origin: Point, dir: Point, maxToi: number) => {
            const playerRigidBody = useGameStore.getState().playerRigidBodyRef?.current;
            const playerHandle = playerRigidBody?.handle;
            const ray = new rapier.Ray(origin, dir);
            const filterPredicate = (collider: RAPIER.Collider) => {
                if (playerHandle === undefined) return true;
                const parent = collider.parent();
                return !parent || parent.handle !== playerHandle;
            };
            const h = world.castRay(ray, maxToi, true, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, undefined, playerRigidBody ?? undefined, filterPredicate);
            return h ? { toi: h.timeOfImpact } : null;
        };

        GameMethods.castBuildRay = castBuildRay;
        GameMethods.castWorldRay = castWorldRay;
        GameMethods.terrainVerbs = { mine, place, open };
        breakHeard.play = playBlockBreak;
        return () => {
            breakHeard.play = null;
            delete GameMethods.castBuildRay;
            delete GameMethods.castWorldRay;
            delete GameMethods.terrainVerbs;
        };
    }, [camera, rapier, world, placedCells]);

    return (
        <group matrixAutoUpdate={false}>
            <primitive object={land.mesh} dispose={null} />
            <LawFloor /><LawView /><DriftStones />
            <GroundCover />
            <TreeField />
            <OreField />
            <CapLights />
            <Later><SeaLife /></Later>
            <MinersLight />
            <TargetOutline />
            <Chests />
            <HubRender index={ground} />
            <LandmarkModels />
            <LookoutSlot />
            <HoldRingSlot />
            <LordSlot />
            <VigilSlot />
            <MissionSlot />
            <ShipSlot />
        </group>
    );
});