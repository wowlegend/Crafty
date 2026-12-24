import { useEffect, useMemo, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../store/useGameStore.tsx';
import { loadedCover } from '../world/loadedCover.ts';
import { COVER_KINDS, PROP_STRIDE } from '../world/coverKinds.ts';
import { CHUNK_SIZE } from '../world/chunkLayout.ts';
import { coverModels, leafyModel, LEAFY_KINDS, type CoverModel } from './coverModels.ts';
import { crowns, thickOn, type Leafy } from './sward/crowns.ts';
import { surfacesHere } from './surface.ts';
import { foliageLayers, foliageTextures, type FoliageTextures } from './trees/foliage.ts';
import type { CoverMap } from './coverMap.ts';
import type { createCoverPropNodeMaterial } from './coverPropNodeMaterial.ts';
import { SMALL } from './sward/swardShaders.ts';
import { listProps, propLists, type PropChunk, type PropList } from './propLists.ts';
import type { Tier } from './tierGovernor.ts';
import { markShadowCastersChanged } from './shadowSchedule.ts';
import { TIERS } from './quality.ts';
import { PiecePool, drawPiece } from './pieces.ts';

// The flowers, bushes, stones and the rest, drawn: each kind has a near and a far model, all in one pool, and their lists are
// rebuilt only when the eye has moved or turned enough to matter or a chunk has come or gone (render/propLists.ts).

/** The eye moves this far, or turns past this angle, before the lists are made again; the view is widened by as much. */
const STEP = 2;
const TURN_COS = Math.cos((7 * Math.PI) / 180);

/** Metres within which a bush's leaves are drawn as leaves (render/sward), at the high tier. */
const LEAFY_REACH = 22;

/** Every kind's two models in one pool (pieces.ts), and the two meshes that draw it: what stands in view, and what casts. */
function modelPool(material: THREE.Material, models: readonly CoverModel[]) {
  const pool = new PiecePool([{ of: Float32Array, stride: 18, parts: [['position', 3, 0], ['normal', 3, 3], ['color', 4, 6], ['aFx', 4, 10], ['aLeaf', 3, 14], ['aKind', 1, 17]] }],
    { stride: PROP_STRIDE, parts: [['iAt', 4, 0], ['iStand', 4, 4], ['iDye', 4, 8]] });
  const put = (k: number, { position, normal, color, fx, leaf, index }: CoverModel['near']) => {
    const n = position.length / 3, a = new Float32Array(n * 18);
    for (let i = 0; i < n; i++) {
      const o = i * 18;
      for (let c = 0; c < 3; c++) { a[o + c] = position[i * 3 + c]; a[o + 3 + c] = normal[i * 3 + c]; a[o + 14 + c] = leaf[i * 3 + c]; }
      for (let c = 0; c < 4; c++) { a[o + 6 + c] = color[i * 4 + c]; a[o + 10 + c] = fx[i * 4 + c]; }
      a[o + 17] = k;
    }
    return pool.add([a], index);
  };
  const shapes = models.map(({ near, far }, k) => [put(k, near), put(k, far)]);
  let leafy = false;
  /** And a leafy kind's near one without its leaves, for the bushes close enough for leaves of their own: made once a tier wants them. */
  const makeLeafy = () => {
    if (leafy) return;
    leafy = true;
    COVER_KINDS.forEach(({ name }, k) => { if (!LEAFY_KINDS.includes(name)) return; const bare = leafyModel(name); crowns.shape(name, bare.twigs); shapes[k][2] = put(k, bare.near); });
  };
  const stand = pool.mesh(material), cast = pool.mesh(material);
  stand.name = 'cover'; cast.name = 'cover-shadows';
  stand.receiveShadow = cast.receiveShadow = true;
  cast.castShadow = cast.castsOnly = true;
  return { pool, shapes, stand, cast, makeLeafy };
}

/** The bushes that wear leaves, and those that did before: a leaf is remembered by its bush (crowns.ts), so one that stays keeps its name. */
let near = new Map<string, Leafy>(), known = new Map<string, Leafy>();

/** Brings those of a leafy kind that are near enough to the front of its list and tells `crowns` of them; how many. A snowy one keeps its white model. */
function dealLeaves(kind: string, { data, count }: PropList, eye: THREE.Vector3, reach: number) {
  let n = 0;
  for (let i = 0; i < count; i++) {
    const o = i * PROP_STRIDE;
    if (Math.hypot(data[o] - eye.x, data[o + 2] - eye.z) > reach || data[o + 11] > 0.3) continue;
    const it = data.slice(o, o + PROP_STRIDE), seed = it[7], [r, g, b] = kind === 'rosebush' ? [1, 1, 1] : it.subarray(8, 11);
    data.copyWithin(o, n * PROP_STRIDE, (n + 1) * PROP_STRIDE);
    data.set(it, n++ * PROP_STRIDE);
    const key = `${kind} ${it[0]} ${it[2]}`, bush = known.get(key) ?? { shape: kind, data: [] };
    bush.data = [it[0], it[1], it[2], it[3], Math.cos(it[4]), Math.sin(it[4]), 0, 0, (5 * (r - b)) / (r + b), g * (0.9 + 0.2 * ((seed * 13.7) % 1)), seed, 1];
    near.set(key, bush);
  }
  return n;
}

const _m = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _ball = new THREE.Sphere();
const _ahead = new THREE.Vector3();

interface Given { createMaterial: typeof createCoverPropNodeMaterial; map: CoverMap; isShown(): boolean }
/** What they are drawn from: the pictures of leaves the bushes wear (render/trees/foliage.ts), and every kind's shape. */
interface Made { leaves: FoliageTextures; shapes: CoverModel[] }
export function CoverProps(props: Given) {
  const [made, setMade] = useState<Made | null>(null);
  useEffect(() => {
    let here = true;
    Promise.all([foliageLayers(), surfacesHere(['rock']), coverModels(COVER_KINDS.map(({ name }) => name), () => here)]).then(([layers, , shapes]) => {
      if (here && shapes) setMade({ leaves: foliageTextures(layers, useGameStore.getState().qualityTier), shapes });
    });
    return () => { here = false; };
  }, []);
  return made && <Props {...props} {...made} />;
}

function Props({ createMaterial, map, isShown, leaves, shapes }: Given & Made) {
  const material = useMemo(() => createMaterial(map.textures, leaves), [createMaterial, map, leaves]);
  const models = useMemo(() => modelPool(material, shapes), [material, shapes]);
  const held = useMemo(() => ({
    lists: propLists(), chunks: [] as (PropChunk & { y: number; r: number })[], version: -1, leafy: false, tier: null as Tier | null, shown: true, at: new THREE.Vector3(Infinity, 0, 0), ahead: new THREE.Vector3(),
  }), []);
  useEffect(() => () => { crowns.shrubs = []; near.clear(); known.clear(); models.pool.geometry.dispose(); material.dispose(); }, [models, material]);
  useFrame(({ camera }) => {
    const tier = useGameStore.getState().qualityTier;
    camera.getWorldDirection(_ahead);
    const shown = isShown();
    if (crowns.due && thickOn(tier)) models.makeLeafy();
    if (held.version === loadedCover.version && held.tier === tier && held.shown === shown && held.leafy === crowns.on && held.at.distanceToSquared(camera.position) < STEP * STEP && held.ahead.dot(_ahead) > TURN_COS) return;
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
    held.leafy = crowns.on;
    [known, near] = [near, known];
    near.clear();
    held.at.copy(camera.position);
    held.ahead.copy(_ahead);
    camera.updateMatrixWorld();
    _frustum.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    for (const c of held.chunks) {
      _ball.center.set((c.cx + 0.5) * CHUNK_SIZE, c.y, (c.cz + 0.5) * CHUNK_SIZE);
      _ball.radius = c.r + STEP + 0.13 * _ball.center.distanceTo(camera.position);
      c.seen = _frustum.intersectsSphere(_ball);
    }
    listProps(held.lists, shown ? held.chunks : [], { x: camera.position.x, z: camera.position.z, scale, fine: SMALL ? 0.6 : 1 }); // on a phone's glass a petal is a point at six metres
    const { pool, shapes, stand, cast } = models;
    stand.pieces.count = cast.pieces.count = 0;
    pool.roomFor(held.lists.reduce((n, [near, far]) => n + near.count + far.count, 0));
    let at = 0;
    COVER_KINDS.forEach((kind, k) => {
      material.userData.kinds[k].set(kind.reach * scale, kind.drape ? 1 : 0, kind.share ? share : 1, kind.casts ? 0 : 1);
      for (let far = 0; far < 2; far++) {
        const { data, count } = held.lists[k][far];
        if (count === 0) continue;
        const leafy = far === 0 && crowns.on && shapes[k][2] ? dealLeaves(kind.name, held.lists[k][0], camera.position, LEAFY_REACH * scale) : 0;
        pool.placed.set(data.subarray(0, count * PROP_STRIDE), at * PROP_STRIDE);
        if (leafy) drawPiece(stand.pieces, shapes[k][2], at, leafy);
        if (count > leafy) drawPiece(stand.pieces, shapes[k][far], at + leafy, count - leafy);
        if (kind.casts) drawPiece(cast.pieces, shapes[k][far], at, count);
        at += count;
      }
    });
    crowns.shrubs = [...near.values()];
    pool.sent(at);
    markShadowCastersChanged();
  });
  return <><primitive object={models.stand} /><primitive object={models.cast} /></>;
}
