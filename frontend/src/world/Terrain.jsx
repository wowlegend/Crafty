import React, { useRef, useState, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore';
import { useGameSounds } from '../SoundManager';
import { RigidBody, TrimeshCollider, useRapier, useAfterPhysicsStep } from '@react-three/rapier';
import TerrainWorker from './terrain.worker.js?worker';
import { BlockParticleSystem } from './BlockParticleSystem';
import { activeTerrainMaterial } from './terrainMaterial.js';
import { isCaptureMode } from '../devtest/captureMode';
import { GameMethods } from '../GameMethods';
import { getInput } from '../input/inputState';
import { moodRef, skyFrameRef, sunDirRef, cloudCoverRef } from '../render/mood';
import { registerTestHook } from '../devtest/testBridge.js';
import { renderDistanceFor } from '../render/tierGovernor.js';
import { markShadowWorldChanged } from '../render/shadowSchedule.js';
// A chest beacon mounts and unmounts with its chest: from the fixed light pool, so the light count never changes.
import { HubRender } from '../render/HubRender';
import { LookoutSlot } from '../travel/LookoutSlot.jsx';
import { LAND_ONLY } from './structureColliders.js';
import { placeAtHit } from './placeAtHit.js';
import { mineAtHit, creditBrokenBlock } from './mineAtHit.js';
import { createCellEdits } from './cellEdits.js';
import { mineTarget } from './buildTarget.js';
import { readReticle } from '../input/reticle.js';
import { castBuildRay as castBuildRayFrom, castRayNearest } from './buildRay.js';
import { createPlacedCellColliders, createEditSeq } from './placedCellColliders.js';
import { markChunkLoaded, markChunkUnloaded, loadedChunkSet, CHUNK_SIZE } from './loadedChunks.js';
import { createChunkStreamer, footingChunks } from './chunkStreamer.js';
import { createGroundIndex } from './groundIndex.js';
import { groundMode } from './groundMode.js';
import { travelLead } from '../travel/travel.js';
import { loadedTrees } from './loadedTrees.js';
import { PanelBoundary } from '../ui/panels/lazyPanels.js';
import { loadedCover } from './loadedCover.js';

const Chests = React.lazy(() => import('../render/Chests.tsx'));
const LandmarkModels = React.lazy(() => import('../render/LandmarkModels.jsx'));
// The trees load after the world first draws (render/trees).
const TreeField = React.lazy(() => import('../render/TreeField.jsx'));
// What grows on the ground too: its shaders and geometry come in one lazy chunk, and the land draws bare until it lands.
const GroundCover = React.lazy(() => import('../render/GroundCover.jsx'));

// How often the streamer looks at where the player is. A base run crosses a chunk in over a second.
const FOLLOW_MS = 100;
const SPAWN_CORNER = Object.freeze({ x: 0, z: 0 });

/** @type {import('./landMessages.ts').LandWorker} */
const worker = new TerrainWorker();
worker.postMessage({ type: 'init', payload: { seed: useGameStore.getState().worldSeed, ground: groundMode() } });
// The placement numbering the worker echoes on its meshes lives exactly as long as the worker (world/placedCellColliders.js).
const nextEditSeq = createEditSeq();
// The build verbs' answers from the worker (a batch's cells_edited, a lone removal's block_broken), heard for as long as
// the worker lives, not while Terrain is mounted, so what a click spent or took is paid back and recorded whatever
// unmounts before the answer (world/cellEdits.js). A player's lone mine is heard by the break sound MinecraftWorld hands in
// while it is mounted, its sound hook's; one answered after it unmounts is paid and counted, unheard.
const breakHeard = { play: null };
const cellEdits = createCellEdits((msg) => worker.postMessage(msg), { onBroken: (b) => creditBrokenBlock(b, breakHeard.play) });
worker.addEventListener('message', (e) => cellEdits.heard(e.data));

const ChunkMesh = React.memo(({ cx, cz, meshData, onMount, onUnmount, placedCells, ground }) => {
    // Rules-of-Hooks: do NOT early-return before the hooks below. An empty<->non-empty meshData
    // change (now reachable by mining ocean/water-adjacent columns, since Ocean owns the water
    // surface) would change the hook count and HARD-CRASH the render tree. Compute the flag, keep
    // every hook unconditional, and gate only the JSX output.
    const empty = !meshData || !meshData.positions || meshData.positions.length === 0;

    // A LAYOUT effect (review #3, R4.3): the far field hole-punches itself by this registry, so a chunk must be
    // registered before its first painted frame and unregistered before its last — a passive effect runs after
    // paint, leaving a frame where the ring overlapped the new chunk (or left a hole where an old one went).
    React.useLayoutEffect(() => {
        if (empty) return undefined; // empty chunks don't register (preserves prior behavior)
        const key = `${cx}_${cz}`;
        if (onMount) onMount(key);
        return () => {
            if (onUnmount) onUnmount(key);
        };
    }, [cx, cz, onMount, onUnmount, empty]);
    // W2: the mesher emits NO water faces now (the Ocean.jsx Gerstner plane owns the water surface),
    // so every emitted quad is opaque LAND -> one geometry built straight from the full index buffer
    // (the old opaque/water index split is dead).
    const opaqueGeometry = React.useMemo(() => {
        if (empty || !meshData.indices || meshData.indices.length === 0) return null;
        const opaqueGeom = new THREE.BufferGeometry();
        opaqueGeom.setAttribute('position', new THREE.BufferAttribute(meshData.positions, 3));
        opaqueGeom.setAttribute('normal', new THREE.BufferAttribute(meshData.normals, 3));
        if (meshData.uvs) {
            opaqueGeom.setAttribute('uv', new THREE.BufferAttribute(meshData.uvs, 2));
        }
        // Bind the standard colors array directly to the 'color' attribute
        opaqueGeom.setAttribute('color', new THREE.BufferAttribute(meshData.colors, 3));
        opaqueGeom.setAttribute('aAO', new THREE.BufferAttribute(meshData.ao, 1)); // S1 vertex AO
        opaqueGeom.setIndex(new THREE.BufferAttribute(meshData.indices, 1));
        const [x, y, z, r] = meshData.sphere; // the worker's (world/chunkPayload.js)
        opaqueGeom.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, y, z), r);
        return opaqueGeom;
    }, [meshData, empty]);

    React.useEffect(() => {
        return () => {
            if (opaqueGeometry) opaqueGeometry.dispose();
        };
    }, [opaqueGeometry]);
    // The sun's shadow renders on demand (render/shadowSchedule.js): a chunk whose mesh mounts, changes (a block edit
    // remeshes it) or leaves must re-render it. A LAYOUT effect, so the render it asks for sees the committed mesh.
    React.useLayoutEffect(() => {
        markShadowWorldChanged();
        return () => markShadowWorldChanged();
    }, [opaqueGeometry]);
    // The trimesh built from this mesh exists here: a child's passive effects run before its parent's, and
    // @react-three/rapier creates the TrimeshCollider in one. So the placed cells this mesh holds (its editSeq, from the
    // worker) can give their stand-in colliders up after the next step, and until that step the new trimesh is one the
    // controller's sweep cannot see (world/placedCellColliders.js).
    const trimeshRef = useRef(null);
    React.useEffect(() => {
        placedCells?.landed(cx, cz, meshData?.editSeq ?? 0, empty ? null : trimeshRef.current);
        ground?.setChunk(cx, cz, meshData);
    }, [placedCells, ground, cx, cz, meshData, empty]);
    React.useEffect(() => () => {
        placedCells?.dropChunk(cx, cz);
        ground?.dropChunk(cx, cz);
    }, [placedCells, ground, cx, cz]);
    // The chunk's standing trees join the instanced tree field (render/TreeField.jsx) for as long as this mesh is drawn:
    // the worker took their cells out of it, so the field and the mesh change in the same commit. An edit that touches no
    // tree keeps the array (world/chunkStreamer.js keepUnchanged), and the field keeps its trees.
    const trees = meshData?.trees;
    React.useLayoutEffect(() => {
        if (!trees || trees.length === 0) return undefined;
        const key = `${cx}_${cz}`;
        loadedTrees.set(key, trees);
        return () => loadedTrees.delete(key);
    }, [cx, cz, trees]);
    // And its ground cover, the same way.
    const cover = meshData?.cover;
    React.useLayoutEffect(() => {
        if (!cover) return undefined;
        const key = `${cx}_${cz}`;
        loadedCover.set(key, cover);
        return () => loadedCover.delete(key);
    }, [cx, cz, cover]);

    if (empty) return null;

    return (
        <group position={[cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE]}>
            {opaqueGeometry && (
                <mesh geometry={opaqueGeometry} material={activeTerrainMaterial()} castShadow receiveShadow />
            )}
            <RigidBody type="fixed" colliders={false}>
                <TrimeshCollider ref={trimeshRef} args={[meshData.positions, meshData.indices]} />
                {meshData.treeShape && (
                    <TrimeshCollider args={[meshData.treeShape.positions, meshData.treeShape.indices]} />
                )}
            </RigidBody>
        </group>
    );
});

// --- TARGET BLOCK OUTLINE ---
const TargetOutline = () => {
    const meshRef = useRef();
    const { camera } = useThree();
    const { rapier, world } = useRapier();
    const playerRigidBodyRef = useGameStore(state => state.playerRigidBodyRef);
    const lastCast = useRef(0);
    const lastCameraPos = useRef(new THREE.Vector3());
    const lastCameraRot = useRef(new THREE.Vector3());

    const boxGeometry = React.useMemo(() => new THREE.BoxGeometry(1.01, 1.01, 1.01), []);
    const camRotVec = React.useMemo(() => new THREE.Vector3(), []);
    const direction = React.useMemo(() => new THREE.Vector3(), []);

    useFrame((state) => {
        if (!meshRef.current || !world || !getInput().active || isCaptureMode()) {
            if (meshRef.current) meshRef.current.visible = false;
            return;
        }
        // A click that strikes a mob takes no block (input/reticle.js), so the outline does not frame the wall behind it.
        // The next frame that would take one casts at once.
        if (readReticle() === 'strike') {
            meshRef.current.visible = false;
            lastCast.current = -Infinity;
            return;
        }

        const now = state.clock.elapsedTime;
        camRotVec.set(camera.rotation.x, camera.rotation.y, camera.rotation.z);
        const posDeltaSq = camera.position.distanceToSquared(lastCameraPos.current);
        const rotDeltaSq = camRotVec.distanceToSquared(lastCameraRot.current);
        
        // Throttled raycast: Only update at 20Hz OR if camera moved/rotated significantly
        if (now - lastCast.current < 0.05 && posDeltaSq < 0.001 && rotDeltaSq < 0.001) {
            return; // Skip raycast, retain current outline position
        }
        
        lastCast.current = now;
        lastCameraPos.current.copy(camera.position);
        lastCameraRot.current.copy(camRotVec);

        camera.getWorldDirection(direction);
        const rayStart = camera.position;
        
        const ray = new rapier.Ray(
            { x: rayStart.x, y: rayStart.y, z: rayStart.z },
            { x: direction.x, y: direction.y, z: direction.z }
        );
        
        const playerRigidBody = playerRigidBodyRef?.current;
        const playerHandle = playerRigidBody?.handle;
        const filterPredicate = (collider) => {
            if (playerHandle === undefined) return true;
            const parent = collider.parent();
            return !parent || parent.handle !== playerHandle;
        };
        // Every world query here passes EXCLUDE_DYNAMIC: the only dynamic bodies are the block-break debris
        // (world/BlockParticleSystem.jsx), and a ray that met them for their 2 s aimed at the empty cell they tumble through.
        // The cells placed since the last step are cast against too (world/buildRay.js): the outline frames what the click hits.
        const hit = castRayNearest(world, ray, 8.0, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, playerRigidBody, filterPredicate, GameMethods.placedCells?.unindexed(), LAND_ONLY);
        if (hit) {
            // #72 sweep fix: `timeOfImpact`, not the legacy `toi` (undefined -> NaN target ->
            // the block-target outline never resolved a real voxel).
            const hitPoint = rayStart.clone().add(direction.multiplyScalar(hit.timeOfImpact));
            const cell = mineTarget(hitPoint, direction, useGameStore.getState(), hit.normal);
            meshRef.current.position.set(cell.x + 0.5, cell.y + 0.5, cell.z + 0.5);
            meshRef.current.visible = true;
        } else {
            meshRef.current.visible = false;
        }
    });

    return (
        <lineSegments ref={meshRef} visible={false}>
            <edgesGeometry args={[boxGeometry]} />
            <lineBasicMaterial color="#ffffff" opacity={0.5} transparent depthTest={true} />
        </lineSegments>
    );
};

// The ring of a hold at a shrine (W3-B): the night chunk's (night/shrineHoldViews.jsx), mounted only while one is live.
const HoldRingSlot = () => {
    const Ring = useGameStore((s) => (s.shrineHold ? s.holdViews?.Ring : null));
    return Ring ? <Ring /> : null;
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

    // Where every column's ground is, for whatever asks (world/groundIndex.js): the chunks and the placed cells below feed it.
    const ground = React.useMemo(() => createGroundIndex(), []);
    // Each placed cell is solid from the click: a stand-in collider until its chunk's trimesh is indexed
    // (world/placedCellColliders.js). The Player loop reads the colliders its sweep cannot see yet through GameMethods.
    const placedCells = React.useMemo(() => createPlacedCellColliders(world, rapier, nextEditSeq, ground), [world, rapier, ground]);
    useEffect(() => {
        GameMethods.placedCells = placedCells;
        return () => {
            delete GameMethods.placedCells;
            placedCells.clear();
        };
    }, [placedCells]);
    // The batched cell edit, for what breaks the world's blocks from outside a build verb (missions/bell/run.js).
    useEffect(() => {
        GameMethods.editCells = cellEdits.request;
        return () => { delete GameMethods.editCells; };
    }, []);
    useAfterPhysicsStep(() => placedCells.afterStep());
    // DEV-only: how many placed cells a stand-in still holds, for tests/e2e/place-clear-of-player.spec.js to log the live
    // delay from a click to the trimesh. Tree-shaken in production with the bridge.
    useEffect(() => {
        if (!import.meta.env.DEV) return;
        registerTestHook('readPlacedCells', () => placedCells.size());
    }, [placedCells]);

    // Update shared terrain shader uniforms (the surviving LAND grade: danger-mood + aerial haze).
    // W2: the water clock (time/timeOfDay) is gone — Ocean.jsx owns the animated surface + its own
    // capture-frozen wave time now, so the land material has no time-varying term.
    useFrame((state) => {
        const mood = moodRef.current;                                   // smoothed by <Atmosphere>
        // THE PUBLISHED SKY FRAME (render/mood.js skyFrameRef): the one frame <Atmosphere> resolved at the clock's
        // cycle, so the land hazes toward the horizon of this hour; a re-sample with no cycle would be noon's. Read
        // now, never retained.
        const frame = skyFrameRef.current;
        const opaqueShader = activeTerrainMaterial().userData.shader;
        if (opaqueShader) {
            opaqueShader.uniforms.mood.value = mood;
            opaqueShader.uniforms.skyHorizon.value.copy(frame.skyHorizon); // S2 aerial haze target
            // The AO floor is the frame's `aoFloor`, aoFloorColor of the COMPOSED AMBIENT (the authored shadow tint).
            // It multiplies the albedo of every occluded corner, so a sky colour here (blue by day, navy at night)
            // would tint them all. Its luminance is AO_FLOOR's; only the hue follows the light.
            opaqueShader.uniforms.uAoFloor.value.copy(frame.aoFloor);
            // Cloud shadows: the sky dome's clock (the capture clock under capture) and the sun Atmosphere resolved.
            opaqueShader.uniforms.uTime.value = state.clock.elapsedTime;
            opaqueShader.uniforms.uSunDir.value.copy(sunDirRef.current);
            opaqueShader.uniforms.uCloudCover.value = cloudCoverRef.current;
        }
    });
    // DEV-only: the land material's LIVE sky uniforms, for tests/e2e/light-script.spec.js: `sunDir` must be the SUN at
    // every hour (ore glow, leaf translucency and cloud shadows read it), never the moon key. Null until the material
    // has compiled. Tree-shaken in production with the bridge.
    useEffect(() => {
        if (!import.meta.env.DEV) return;
        registerTestHook('readTerrainSky', () => {
            const u = activeTerrainMaterial().userData.shader?.uniforms;
            return u ? { sunDir: u.uSunDir.value.toArray(), aoFloor: u.uAoFloor.value.toArray(), skyHorizon: u.skyHorizon.value.toArray() } : null;
        });
    }, []);

    const [chunks, setChunks] = useState({});
    // Which chunks are asked for, in what order, and when each lands (world/chunkStreamer.js). One for the world's life, so a
    // wipe of the chunks is a wipe of the record of having asked for them.
    const streamer = React.useMemo(() => createChunkStreamer({
        request: (cx, cz) => worker.postMessage({ type: 'generate', payload: { cx, cz } }),
        unload: (cx, cz) => worker.postMessage({ type: 'unload', payload: { cx, cz } }),
        publish: setChunks,
    }), []);
    // DEV-only: how many chunks the streamer has asked the worker for that are not yet mounted. The worker answers an
    // edit after the generations queued before it, so a test that judges how soon a click's edit lands waits for 0 first
    // (tests/e2e/first-night.spec.js). Tree-shaken in production with the bridge.
    useEffect(() => {
        if (!import.meta.env.DEV) return;
        registerTestHook('readChunksInFlight', () => streamer.pending());
    }, [streamer]);

    // The mounted set lives in world/loadedChunks.js — the far field hole-punches itself by it (R3.9), and it is
    // the same Set getGeneratedChunks hands the spawner, so no consumer holds a private copy that can disagree.
    const handleMount = React.useCallback((key) => {
        markChunkLoaded(key);
    }, []);

    const handleUnmount = React.useCallback((key) => {
        markChunkUnloaded(key);
    }, []);

    // A load's wipe (load_modifications_done below) is committed once the chunk map has changed after it: by then every old
    // chunk's trimesh is removed (their cleanups run before this effect), so the ground probe can answer only from the new
    // world, and the Player's hold on the loaded position may ask it (store worldReloading).
    const reloadWipeRef = useRef(false);
    useEffect(() => {
        if (!reloadWipeRef.current) return;
        reloadWipeRef.current = false;
        useGameStore.setState({ worldReloading: false });
    }, [chunks]);

    // Expose chunks state for debugging
    useEffect(() => {
        useGameStore.setState({ debugChunks: chunks });
        return () => {
            useGameStore.setState({ debugChunks: null });
        };
    }, [chunks]);

    // Expose worker to Zustand store. Through the setter: a world loaded before this mount (the context-loss resume, at App
    // mount) is waiting to send its block edits, and the setter delivers them before the streamer asks for a chunk.
    useEffect(() => {
        useGameStore.getState().setTerrainWorker(worker);
        return () => {
            useGameStore.getState().setTerrainWorker(null);
        };
    }, []);

    // Worker message listener
    useEffect(() => {
        const handleMessage = (/** @type {MessageEvent<import('./landMessages.ts').FromLand>} */ e) => {
            const { type, payload } = e.data;
            if (type === 'chunk_mesh') {
                // In play a new chunk waits for its frame (the useFrame below). Before the world is built, behind the title
                // (which draws 10 frames a second) and in a hidden tab (none) it lands as it comes.
                const st = useGameStore.getState();
                streamer.arrived(payload, { hold: st.isSpawnChunkLoaded && !st.titleCovering && document.visibilityState === 'visible' });
                markSpawnReady();
            } else if (type === 'load_modifications_done') {
                // Wipe the live world so the worker can re-stream it with the save's block edits applied.
                // The loaded-chunk registry empties itself as each ChunkMesh unmounts (its layout-effect cleanup),
                // at the commit that removes it — clearing it here, BEFORE that commit, left the old chunks drawn
                // with the far field no longer punched out beneath them (review #3, R4.3).
                reloadWipeRef.current = true;
                streamer.wipe();
                placedCells.clear();
            }
        };
        // The world is built once the ground a body will stand on is in: every chunk round the spawn's corner, or round
        // the place a load stands the player (footingChunks), not the origin's chunk alone.
        const markSpawnReady = () => {
            const st = useGameStore.getState();
            if (st.isSpawnChunkLoaded) return;
            const at = st.resumeSpawn ?? SPAWN_CORNER;
            if (footingChunks(at.x, at.z).every((key) => streamer.has(key))) st.setIsSpawnChunkLoaded(true);
        };
        worker.addEventListener('message', handleMessage);
        worker.addEventListener('error', streamer.lost);
        return () => { worker.removeEventListener('message', handleMessage); worker.removeEventListener('error', streamer.lost); };
    }, [placedCells, streamer]);

    useFrame(() => streamer.landFrame());

    useEffect(() => {
        useGameStore.getState().setGetGeneratedChunks(loadedChunkSet);

        useGameStore.getState().setGetMobGroundLevel(ground.topAt);

        // The mob FLOOR beside it (review #6, R7.1): the column top above is a roof or a tree canopy wherever
        // there is one, so every mob mover snaps and plans on the floor under its feet instead.
        useGameStore.getState().setGetMobFloor(ground.floorAt);

        return () => {
            useGameStore.getState().setGetGeneratedChunks(null);
            useGameStore.getState().setGetMobGroundLevel(null);
            useGameStore.getState().setGetMobFloor(null);
        };
    }, [ground]);

    // The streamer follows the eye, or a load's place until the player stands there (so a far save streams once, round the
    // save, and never the origin first). The tier's radius is read here each tick, not subscribed (Game-Loop Isolation); on
    // a coarse pointer it is pinned to the boot tier (render/tierGovernor.js renderDistanceFor).
    useEffect(() => {
        let timer = null;
        const leadOut = { x: 0, z: 0 };
        const tick = () => {
            const tier = useGameStore.getState().qualityTier;
            const radius = renderDistanceFor(tier, useGameStore.getState().renderDistancePin);
            const e = camera.matrixWorld.elements;
            const l = Math.hypot(e[8], e[10]) || 1;
            const at = useGameStore.getState().resumeSpawn ?? camera.position;
            const lead = travelLead(radius, CHUNK_SIZE, leadOut);
            streamer.follow({ x: at.x + lead.x, z: at.z + lead.z, hx: -e[8] / l, hz: -e[10] / l, radius });
            streamer.cull();
            if (document.visibilityState !== 'visible') streamer.landAll();
            timer = setTimeout(tick, FOLLOW_MS);
        };
        tick();
        return () => clearTimeout(timer);
    }, [camera, streamer]);

    // #72 VERB ROUTER: Terrain no longer listens to the mouse (the double-fire defect — design:
    // docs/superpowers/specs/2026-06-10-crafty-72-verb-router-design.md). It OWNS the single 8m
    // build ray + the mine/place/open executors (worker + Rapier stay HERE, off the gated
    // Components path) and registers them on the GameMethods registry; the ONE Components
    // listener routes each click to exactly one verb and passes the SAME ray hit back in.
    useEffect(() => {
        // R4a: the name->id map used to be a hand-written literal HERE, and a SECOND, independent id->name
        // literal lived in the mine path below. They drifted, and the hotbar lied: diamond/gold/iron/coal
        // were all sent as 3 (STONE), water was sent as 4 (SAND), glass/cobblestone had no id at all, and an
        // unmapped name fell back to `|| 1` (GRASS). Both directions now derive from the ONE table in
        // src/world/blockIds.js, so they cannot drift again. Locked by block-id-gates.test.js.

        // The single per-click build ray (world/buildRay.js), which also sees the cells placed since the last step.
        const castBuildRay = () => castBuildRayFrom(world, rapier, camera, placedCells.unindexed());

        // The executors live in mineAtHit.js and placeAtHit.js so the unit suite drives the real verbs; the worker stays here.
        const mine = (h) => mineAtHit(h, { post: (msg) => worker.postMessage(msg), editCells: cellEdits.request, playBreak: playBlockBreak });
        const place = (h) => placeAtHit(h, { editCells: cellEdits.request, playPlace: playBlockPlace, cells: placedCells });

        const open = (h) => {
            if (!h || !h.chestTargeted) return;
            const store = useGameStore.getState();
            store.setActiveChestCoords(h.targetCoords);
            // The panel is a covering surface: InputManager gives the pointer back for every one (input/inputLive.js).
            store.setShowChestInterface(true);
        };

        // M4: parametrized world ray (the anvil wall check) — same player-filtered cast, any origin/dir.
        const castWorldRay = (origin, dir, maxToi) => {
            const playerRigidBody = useGameStore.getState().playerRigidBodyRef?.current;
            const playerHandle = playerRigidBody?.handle;
            const ray = new rapier.Ray(origin, dir);
            const filterPredicate = (collider) => {
                if (playerHandle === undefined) return true;
                const parent = collider.parent();
                return !parent || parent.handle !== playerHandle;
            };
            const h = world.castRay(ray, maxToi, true, rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, undefined, undefined, playerRigidBody, filterPredicate);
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

    // Worker `chunk_mesh` messages arrive in non-deterministic order, so the chunk
    // insertion order (and thus three.js transparent-mesh sort order for water) varies
    // per run. In dev capture mode, sort chunks by key so the rendered frame is stable.
    const renderChunks = (() => {
        const list = Object.values(chunks).filter(c => c.meshData);
        if (isCaptureMode()) {
            list.sort((a, b) => (a.cx - b.cx) || (a.cz - b.cz));
        }
        return list;
    })();

    return (
        <group>
            {renderChunks.map(chunk => (
                <React.Fragment key={`${chunk.cx}_${chunk.cz}`}>
                    <ChunkMesh
                        cx={chunk.cx}
                        cz={chunk.cz}
                        meshData={chunk.meshData}
                        onMount={handleMount}
                        onUnmount={handleUnmount}
                        placedCells={placedCells}
                        ground={ground}
                    />
                </React.Fragment>
            ))}
            <React.Suspense fallback={null}>
                <GroundCover />
            </React.Suspense>
            <React.Suspense fallback={null}>
                <TreeField />
            </React.Suspense>
            <TargetOutline />
            <BlockParticleSystem worker={worker} />
            <PanelBoundary><React.Suspense fallback={null}><Chests /></React.Suspense></PanelBoundary>
            <HubRender />
            <PanelBoundary><React.Suspense fallback={null}><LandmarkModels /></React.Suspense></PanelBoundary>
            <LookoutSlot />
            <HoldRingSlot />
            <MissionSlot />
            <ShipSlot />
        </group>
    );
});