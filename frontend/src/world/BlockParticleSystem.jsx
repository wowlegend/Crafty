import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useAfterPhysicsStep, useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { realDelta } from '../game/worldClock.js';
import { makeWarmUp } from '../render/warmUp.js';
import { debrisBursts } from './debrisBursts.js';
import { createDebrisPool, DEBRIS_CAP, DEBRIS_SIZE } from './debrisPool.js';

/** The cubes a broken block bursts into: eight Rapier bodies a block (world/debrisPool.js), drawn as one instanced mesh
 *  that is hidden while none is alive. */
export const BlockParticleSystem = ({ worker }) => {
    const { world, rapier } = useRapier();
    const meshRef = useRef(null);
    const pool = useMemo(() => createDebrisPool(world, rapier), [world, rapier]);
    const warming = useMemo(() => makeWarmUp(), []);

    useEffect(() => {
        const mesh = meshRef.current;
        const colour = new THREE.Color(0x000000);
        // The colour buffer is there from the start: one added at the first burst would be another shader program.
        for (let i = 0; i < DEBRIS_CAP; i++) mesh.setColorAt(i, colour);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

        const handleMessage = (e) => {
            for (const block of debrisBursts(e.data)) {
                colour.set(block.color);
                pool.burst(block, (i) => mesh.setColorAt(i, colour));
                mesh.instanceColor.needsUpdate = true;
            }
        };
        worker.addEventListener('message', handleMessage);
        return () => {
            worker.removeEventListener('message', handleMessage);
            pool.clear();
        };
    }, [worker, pool]);

    useAfterPhysicsStep(pool.stepped);

    useFrame((state, frameDelta) => {
        const mesh = meshRef.current;
        // REAL time on purpose: the physics step is not paused for a hitstop, so the cubes keep falling through it, and
        // their lifetime runs on the same clock as their fall.
        pool.draw(mesh, realDelta(frameDelta));
        mesh.count = pool.used();
        mesh.visible = pool.live() > 0 || warming();
    });

    return (
        // Not frustum-culled: three bounds an InstancedMesh by a sphere computed once, wherever the cubes are later.
        <instancedMesh ref={meshRef} args={[null, null, DEBRIS_CAP]} count={0} visible={false} frustumCulled={false} matrixAutoUpdate={false}>
            <boxGeometry args={[DEBRIS_SIZE, DEBRIS_SIZE, DEBRIS_SIZE]} />
            <meshStandardMaterial roughness={0.8} metalness={0.1} />
        </instancedMesh>
    );
};
