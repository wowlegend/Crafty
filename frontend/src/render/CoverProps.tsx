import { useEffect, useMemo, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore.tsx';
import { loadedCover } from '../world/loadedCover.ts';
import { COVER_KINDS, PROP_STRIDE } from '../world/coverKinds.ts';
import { CHUNK_SIZE } from '../world/chunkLayout.ts';
import { coverModel } from './coverModels.ts';
import { foliageLayers, foliageTextures, type FoliageTextures } from './trees/foliage.ts';
import type { CoverMap } from './coverMap.ts';
import type { createCoverPropNodeMaterial } from './coverPropNodeMaterial.ts';
import { listProps, propLists, type PropChunk } from './propLists.ts';
import type { Tier } from './tierGovernor.ts';
import { markShadowCastersChanged } from './shadowSchedule.ts';
import { TIERS } from './quality.ts';
import { PiecePool, drawPiece } from './pieces.ts';

// The flowers, bushes, stones and the rest, drawn: each kind has a near and a far model, all in one pool, and their lists are
// rebuilt only when the eye has moved or turned enough to matter or a chunk has come or gone (render/propLists.ts).

/** The eye moves this far, or turns past this angle, before the lists are made again; the view is widened by as much. */
const STEP = 2;
const TURN_COS = Math.cos((7 * Math.PI) / 180);

/** Every kind's two models in one pool (pieces.ts), and the two meshes that draw it: what stands in view, and what casts. */
function modelPool(material: THREE.Material) {
  const pool = new PiecePool([{ of: Float32Array, stride: 18, parts: [['position', 3, 0], ['normal', 3, 3], ['color', 4, 6], ['aFx', 4, 10], ['aLeaf', 3, 14], ['aKind', 1, 17]] }],
    { stride: PROP_STRIDE, parts: [['iAt', 4, 0], ['iStand', 4, 4], ['iDye', 4, 8]] });
  const shapes = COVER_KINDS.map((kind, k) => {
    const model = coverModel(kind.name);
    return [model.near, model.far].map(({ position, normal, color, fx, leaf, index }) => {
      const n = position.length / 3, a = new Float32Array(n * 18);
      for (let i = 0; i < n; i++) {
        const o = i * 18;
        for (let c = 0; c < 3; c++) { a[o + c] = position[i * 3 + c]; a[o + 3 + c] = normal[i * 3 + c]; a[o + 14 + c] = leaf[i * 3 + c]; }
        for (let c = 0; c < 4; c++) { a[o + 6 + c] = color[i * 4 + c]; a[o + 10 + c] = fx[i * 4 + c]; }
        a[o + 17] = k;
      }
      return pool.add([a], index);
    });
  });
  const stand = pool.mesh(material), cast = pool.mesh(material);
  stand.name = 'cover'; cast.name = 'cover-shadows';
  stand.receiveShadow = cast.receiveShadow = true;
  cast.castShadow = cast.castsOnly = true;
  return { pool, shapes, stand, cast };
}

const _m = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _ball = new THREE.Sphere();
const _ahead = new THREE.Vector3();

interface Given { createMaterial: typeof createCoverPropNodeMaterial; map: CoverMap; isShown(): boolean }
/** Once the pictures of leaves the bushes wear are here (render/trees/foliage.ts). */
export function CoverProps(props: Given) {
  const [leaves, setLeaves] = useState<FoliageTextures | null>(null);
  useEffect(() => {
    let here = true;
    foliageLayers().then((layers) => { if (here) setLeaves(foliageTextures(layers, useGameStore.getState().qualityTier)); });
    return () => { here = false; };
  }, []);
  return leaves && <Props {...props} leaves={leaves} />;
}

function Props({ createMaterial, map, isShown, leaves }: Given & { leaves: FoliageTextures }) {
  const material = useMemo(() => createMaterial(map.textures, leaves), [createMaterial, map, leaves]);
  const models = useMemo(() => modelPool(material), [material]);
  const held = useMemo(() => ({
    lists: propLists(), chunks: [] as (PropChunk & { y: number; r: number })[], version: -1, tier: null as Tier | null, shown: true, at: new THREE.Vector3(Infinity, 0, 0), ahead: new THREE.Vector3(),
  }), []);
  useEffect(() => () => { models.pool.geometry.dispose(); material.dispose(); }, [models, material]);
  useFrame(({ camera }) => {
    const tier = useGameStore.getState().qualityTier;
    camera.getWorldDirection(_ahead);
    const shown = isShown();
    if (held.version === loadedCover.version && held.tier === tier && held.shown === shown && held.at.distanceToSquared(camera.position) < STEP * STEP && held.ahead.dot(_ahead) > TURN_COS) return;
    if (held.version !== loadedCover.version) {
      held.version = loadedCover.version;
      held.chunks = [];
      for (const [key, cover] of loadedCover.chunks) {
        if (cover.props.data.length === 0) continue;
        const [cx, cz] = key.split('_').map(Number);
        let lo = Infinity, hi = -Infinity;
        for (const h of cover.tile.height) { lo = Math.min(lo, h); hi = Math.max(hi, h); }
        held.chunks.push({ cx, cz, props: cover.props, seen: true, y: (lo + hi) / 2, r: Math.hypot(CHUNK_SIZE * 0.75, (hi - lo) / 2 + 2) });
      }
    }
    const { scale, share } = TIERS[tier].cover;
    held.tier = tier;
    held.shown = shown;
    held.at.copy(camera.position);
    held.ahead.copy(_ahead);
    camera.updateMatrixWorld();
    _frustum.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    for (const c of held.chunks) {
      _ball.center.set((c.cx + 0.5) * CHUNK_SIZE, c.y, (c.cz + 0.5) * CHUNK_SIZE);
      _ball.radius = c.r + STEP + 0.13 * _ball.center.distanceTo(camera.position);
      c.seen = _frustum.intersectsSphere(_ball);
    }
    listProps(held.lists, shown ? held.chunks : [], { x: camera.position.x, z: camera.position.z, scale });
    const { pool, shapes, stand, cast } = models;
    stand.pieces.count = cast.pieces.count = 0;
    pool.roomFor(held.lists.reduce((n, [near, far]) => n + near.count + far.count, 0));
    let at = 0;
    COVER_KINDS.forEach((kind, k) => {
      material.userData.kinds[k].set(kind.reach * scale, kind.drape ? 1 : 0, kind.share ? share : 1, 0);
      for (let far = 0; far < 2; far++) {
        const { data, count } = held.lists[k][far];
        if (count === 0) continue;
        pool.placed.set(data.subarray(0, count * PROP_STRIDE), at * PROP_STRIDE);
        drawPiece(stand.pieces, shapes[k][far], at, count);
        if (kind.casts) drawPiece(cast.pieces, shapes[k][far], at, count);
        at += count;
      }
    });
    pool.sent(at);
    markShadowCastersChanged();
  });
  return <><primitive object={models.stand} /><primitive object={models.cast} /></>;
}
