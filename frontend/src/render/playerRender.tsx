// playerRender.tsx: the player's first-person hands (handModel.tsx), what they hold, the swing's ribbon and a spell in the hand. It
// renders inside the viewmodel's scene, in view space, so nothing here casts, receives a shadow or lights the world.
import React, { useRef, useMemo, useEffect, useState, useCallback, useSyncExternalStore, type RefObject } from 'react';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Triple } from '../types/place.ts';
import type { SwingLatch } from '../game/meleeString.ts';
import type { HandRig } from './handModel.tsx';
import type { HandHold } from './lookbookState.ts';
import { lineHand, travelPose } from '../travel/travel.ts';
import { fishPose } from '../fishing/fishPose.ts';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { fillRibbonIndices } from '../combat/ribbonIndices.js';
import { makeTrailRing, pushTrailPoint, dropExpiredTrailPoints, TRAIL_LIFE_SEC, TRAIL_CAPACITY } from '../combat/ribbonRing.js';
import { HeldBlock } from './HeldBlock.tsx';
import { useGameStore } from '../store/useGameStore';
import { MAGIC } from '../theme/tokens.ts';
import { makeRibbonMaterial } from './ribbonMaterial.ts';
import { heavyChargeLevel } from '../game/heavyAttack.ts';
import { isWorldFrozen, realDelta, worldDelta } from '../game/worldClock.ts';
import { handSwing, slashSweep } from '../game/meleeString.ts';
import { lookbookHandPose, lookbookHandPoseKind, lookbookPinned, subscribeLookbook } from './lookbookState.js';
import { HAND_REST_ROT, VIEWMODEL, handAnchors } from './viewmodel.ts';
import { WAND, edgeOf, heldBlade, type HeldBlade } from './heldItems.ts';
import { makeSway, stepSway } from './handSway.ts';
import { GameMethods } from '../GameMethods';
import { HERO_HANDS } from './heroHands.ts';
import { useOwnHero } from '../game/heroes.ts';
import { marksOn } from '../game/plus.ts';
import { frameScale, swingPose, swingFit, chargePose, chargeFit, castPose, ELBOW, type HandPose } from './handPose.ts';

/** The light at the wand's tip, by the spell in hand. */
const WAND_LIGHT = { fireball: MAGIC.fire, iceball: MAGIC.ice, lightning: MAGIC.lightning, arcane: MAGIC.arcane };

const _line = new THREE.Vector3();
const _ribbonTip = new THREE.Vector3();
const _ribbonBase = new THREE.Vector3();


/**
 * The AUTHORED rest pose of the held item, by which group is mounted, in the fist's frame. The mounted group carries its
 * own entry in userData.rest, so the frame loop resets to the pose of what is actually in the fist. Frozen so a caller
 * cannot mutate what it resets to.
 */
type Rest = { readonly position: Triple; readonly rotation: Triple };
export const HELD_REST: Readonly<Record<'weapon' | 'wand', Rest>> = Object.freeze({
  weapon: Object.freeze<Rest>({ position: Object.freeze<Triple>([0, 0.02, -0.04]), rotation: Object.freeze<Triple>([0, 0, 0]) }),
  wand: Object.freeze<Rest>({ position: Object.freeze<Triple>([0, 0.03, -0.04]), rotation: Object.freeze<Triple>([0.12, 0, -0.1]) }),
});

/**
 * The sculpted model at `url` with the module that draws it, `{ kit, gltf }`, or null while they load. The hands are not
 * in the boot chunk: they arrive while the world is still building. A hand stays on for the whole session, so nothing else
 * would ask again for one that failed: it is asked for until it comes.
 */
export function useHeldModel(url: string) {
  const [model, setModel] = useState<{ kit: typeof import('./handModel.tsx'); gltf: GLTF; url: string } | null>(null);
  useEffect(() => {
    if (!url) return undefined;
    let live = true, again: ReturnType<typeof setTimeout> | undefined;
    const load = (wait: number): Promise<void> => import('./handModel.tsx')
      .then((kit) => kit.loadHeldModel(url).then((gltf) => { if (live) setModel({ kit, gltf, url }); }))
      .catch((err) => {
        console.warn(`[hands] ${url} did not load`, err);
        if (live) again = setTimeout(() => load(Math.min(60000, wait * 2)), wait);
      });
    load(2000);
    return () => { live = false; clearTimeout(again); };
  }, [url]);
  return model && model.url === url ? model : null;
}

// Dynamic Camera-Local Sword Ribbon Trail Component
type Side = 'right' | 'left';
const ProceduralRibbonTrail = ({ handRef, side, cuts, isSwinging, blade }: { handRef: RefObject<THREE.Group | null>; side: Side; cuts: RefObject<Side>; isSwinging: boolean; blade: HeldBlade }) => {
  const meshRef = useRef<THREE.Mesh>(null);
  const geomRef = useRef<THREE.BufferGeometry>(null);
  const trailPoints = useRef(makeTrailRing()); // fixed-capacity ring of plain numbers, not objects
  // Each ribbon's own buffers at the ring's capacity, refilled in place: two knives draw two ribbons in one frame.
  const buffers = useMemo(() => ({
    positions: new Float32Array(TRAIL_CAPACITY * 2 * 3), uvs: new Float32Array(TRAIL_CAPACITY * 2 * 2), indices: new Uint16Array(Math.max(0, TRAIL_CAPACITY - 1) * 6),
  }), []);

  const uColor = useMemo(() => new THREE.Color(blade.trail), [blade]);

  const material = useMemo(() => makeRibbonMaterial(uColor), [uColor]);

  // prop-attached material -> dispose on unmount + on swap (weapon equip/unequip/change)
  useEffect(() => () => material.dispose(), [material]);

  useFrame((state) => {
    if (!handRef.current || !meshRef.current || !geomRef.current) return;

    const time = state.clock.elapsedTime;

    if (isSwinging && cuts.current === side) {
      _ribbonTip.set(0, blade.edge[1], HELD_REST.weapon.position[2]).applyMatrix4(handRef.current.matrix);
      _ribbonBase.set(0, blade.edge[0], HELD_REST.weapon.position[2]).applyMatrix4(handRef.current.matrix);
      // The RING holds plain numbers, not Vector3s: one entry per swing frame, reused forever.
      pushTrailPoint(trailPoints.current, _ribbonTip, _ribbonBase, time);
    }

    // Evict point pairs older than the trail's life, in place, for a sharp trailing edge.
    dropExpiredTrailPoints(trailPoints.current, time, TRAIL_LIFE_SEC);

    const N = trailPoints.current.count;

    if (N >= 2) {
      const { positions, uvs, indices } = buffers;

      const ring = trailPoints.current;
      for (let i = 0; i < N; i++) {
        // Base vertex
        positions[i * 6 + 0] = ring.base[i * 3];
        positions[i * 6 + 1] = ring.base[i * 3 + 1];
        positions[i * 6 + 2] = ring.base[i * 3 + 2];

        // Tip vertex
        positions[i * 6 + 3] = ring.tip[i * 3];
        positions[i * 6 + 4] = ring.tip[i * 3 + 1];
        positions[i * 6 + 5] = ring.tip[i * 3 + 2];

        // UV coordinates
        const u = i / (N - 1);
        uvs[i * 4 + 0] = u;
        uvs[i * 4 + 1] = 0;

        uvs[i * 4 + 2] = u;
        uvs[i * 4 + 3] = 1;
      }

      // The attributes are created once and then only their contents change. setDrawRange is what makes
      // a fixed-capacity buffer render a variable-length ribbon.
      if (!geomRef.current.attributes.position) {
        geomRef.current.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geomRef.current.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
        geomRef.current.setIndex(new THREE.BufferAttribute(indices, 1));
      }
      const indexCount = fillRibbonIndices(indices, N);
      geomRef.current.setDrawRange(0, indexCount);

      geomRef.current.attributes.position.needsUpdate = true;
      geomRef.current.attributes.uv.needsUpdate = true;
      if (geomRef.current.index) geomRef.current.index.needsUpdate = true;

      // A sphere is enough for frustum culling here, and it is the cheaper of the two.
      geomRef.current.computeBoundingSphere();

      meshRef.current.visible = true;
    } else {
      meshRef.current.visible = false;
    }
  });

  return (
    <mesh ref={meshRef} material={material} visible={false}>
      <bufferGeometry ref={geomRef} />
    </mesh>
  );
};

let _slash: THREE.BufferGeometry | null = null;
/** The swing's crescent, once for the page: thin at both ends, brightest along its leading edge and dying away behind it.
 *  Drawn additively, so black is nothing. */
function slashGeometry() {
  if (_slash) return _slash;
  const N = 40, from = Math.PI * 0.12, sweep = Math.PI * 0.95;
  const pos: number[] = [], col: number[] = [], index: number[] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const a = from + sweep * u;
    const wide = 0.3 * Math.sin(Math.PI * Math.min(1, u * 1.04)) ** 1.4;
    const light = Math.sin(Math.PI * u) ** 0.8 * (1 - 0.75 * u);
    for (const [r, l] of [[0.64, 1.6], [0.64 - wide * 0.22, 0.7], [0.64 - wide, 0]]) {
      pos.push(Math.cos(a) * r, Math.sin(a) * r, 0);
      col.push(l * light, l * light, l * light);
    }
    if (i < N) for (const k of [0, 1]) { const p = i * 3 + k; index.push(p, p + 3, p + 1, p + 1, p + 3, p + 4); }
  }
  _slash = new THREE.BufferGeometry();
  _slash.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  _slash.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  _slash.setIndex(index);
  return _slash;
}

// The cast orb is an HDR colour so the composer's bloom gives it its glow.
const ORB_GAIN = 2.5;
const GEM_GAIN = 2.2;
// The cast's gesture lasts while the Player holds attackType 'spell' (player/Player.tsx, 150 ms).
const CAST_S = 0.15;
// A gesture takes the hand over TAKE_S, so a swing starts from where the hand was, and gives it back over SETTLE_S: the
// arm carries through and comes home instead of jumping there.
const TAKE_S = 0.045;
const SETTLE_S = 0.26;
const _mirror = new THREE.Vector3();
// A pair's second knife takes every other cut, with the first one's stroke in a mirror.
const LEFT_CUT = { cut: 'across', dir: 1, widthMult: 1 } as const;
const _qb = new THREE.Quaternion();
const _elbow = new THREE.Vector3();
const _look = new THREE.Euler(0, 0, 0, 'YXZ');

/** What had a hand last, since when and from where: a gesture's name, '' for rest, null for nothing yet. */
interface Hold { kind: string | null; since: number; blend: number; aim: number; p: THREE.Vector3; q: THREE.Quaternion; from: THREE.Vector3; fromQ: THREE.Quaternion }
const makeHold = (): Hold => ({ kind: null, since: 0, blend: 0, aim: 0, p: new THREE.Vector3(), q: new THREE.Quaternion(), from: new THREE.Vector3(), fromQ: new THREE.Quaternion() });
/** Eases `hand`, posed for the gesture `kind`, from where the last gesture left it. `since` is when this one began. */
function takeOver(hold: Hold, hand: THREE.Object3D, kind: string, since: number, time: number, still: boolean) {
  if (still || hold.kind === null) hold.blend = 0;
  else if (kind !== hold.kind) {
    hold.since = since;
    hold.blend = kind === '' ? SETTLE_S : TAKE_S;
    hold.from.copy(hold.p);
    hold.fromQ.copy(hold.q);
  }
  hold.kind = kind;
  const b = hold.blend > 0 ? (time - hold.since) / hold.blend : 1;
  if (b < 1) {
    const e = 1 - (1 - b) ** 3;
    hand.position.lerpVectors(hold.from, hand.position, e);
    hand.quaternion.slerpQuaternions(hold.fromQ, _qb.copy(hand.quaternion), e);
  }
  hold.p.copy(hand.position);
  hold.q.copy(hand.quaternion);
}

// The hero's own hands, in view space (the viewmodel camera sits at the origin looking down -z). `wanted`: whether their models are worth a megabyte yet.
export const StableMagicHands = ({ selectedBlock, attackType, attackStartTime, wanted = true }: { wanted?: boolean; selectedBlock: string | null; attackType: 'melee' | 'spell' | null; attackStartTime: RefObject<number> }) => {
  const activeSpell = useGameStore(state => state.activeSpell) || 'fireball';
  const equippedWeapon = useGameStore(state => state.equipment?.weapon);
  // A held lookbook pose shows the cast's orb and the swing's trail as the attack it stands for; null in play.
  const stillKind: HandHold['kind'] | null = useSyncExternalStore(subscribeLookbook, lookbookHandPoseKind);
  const shownAttack = stillKind === 'cast' ? 'spell' : stillKind === 'swing' ? 'melee' : attackType;

  const rightHandRef = useRef<THREE.Group>(null);
  const leftHandRef = useRef<THREE.Group>(null);
  const wandRef = useRef<THREE.Group>(null);
  const swingLatch = useRef<SwingLatch>({ startS: -1, sweep: slashSweep(1), melee: false });
  const slashRef = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>(null); // a crescent for a swing with no blade in the hand, which leaves no trail of its own

  const currentSpellColor = WAND_LIGHT[activeSpell] || WAND_LIGHT.fireball;
  const orbColor = useMemo(() => new THREE.Color(currentSpellColor).multiplyScalar(ORB_GAIN), [currentSpellColor]);

  const hands = HERO_HANDS[useOwnHero((s) => s.hero)] ?? HERO_HANDS[0];
  const rightModel = useHeldModel(wanted ? hands.right : '');
  const leftModel = useHeldModel(wanted ? hands.left : '');
  const blade = heldBlade(equippedWeapon);
  const heldModel = useHeldModel(!wanted ? '' : blade ? blade.model : WAND.model);
  const gemMat = useMemo(() => new THREE.MeshBasicMaterial({ vertexColors: true }), []);
  useEffect(() => () => gemMat.dispose(), [gemMat]);
  useEffect(() => { gemMat.color.set(currentSpellColor).multiplyScalar(GEM_GAIN); }, [gemMat, currentSpellColor]);

  const swayRef = useRef<THREE.Group>(null);
  const leftHoldsRef = useRef(false);
  const offItemRef = useRef<THREE.Group>(null);
  const sway = useMemo(() => makeSway(), []);
  /** Each hand's own bones and clips (handModel.tsx), stepped below. */
  const fingers = useRef<Record<Side, HandRig | null>>({ right: null, left: null }).current;
  const onRight = useCallback((hand: HandRig | null) => { fingers.right = hand; }, [fingers]);
  const onLeft = useCallback((hand: HandRig | null) => { fingers.left = hand; }, [fingers]);
  // Where the last gesture left the hand, and when: what the next one, or rest, starts from.
  const hold = useMemo(() => ({ ...makeHold(), still: false, away: 0, down: 0 }), []);
  const holdLeft = useMemo(makeHold, []);
  const cuts = useRef<Side>('right'); // which hand's blade is cutting, so which one leaves a trail

  // The fists' rest positions follow the window's aspect (render/viewmodel.ts handAnchors), so both stay in frame on a
  // portrait iPad, and so do the swing and the charge (render/handPose.ts): their frame scale and their fits are
  // recomputed only when the aspect changes, each sweep's fit the first time it plays at that aspect.
  const anchors = useMemo(() => ({
    right: new THREE.Vector3(), left: new THREE.Vector3(), aspect: 0, k: { x: 1, y: 1 }, swingFit: new Map<object, number>(), chargeFit: 1,
    pose: { position: new THREE.Vector3(), rotation: [0, 0, 0] } as HandPose,
  }), []);
  const baseRightPos = anchors.right;
  const baseLeftPos = anchors.left;
  const restR = HAND_REST_ROT.right;
  const restL = HAND_REST_ROT.left;

  const bite = useRef({ start: 0, held: 0 });

  useFrame((state, delta) => {
    // On the world's clock: a hitstop holds the ease with the form it follows, as it holds the hands' key fade.
    const form = useGameStore.getState();
    if (rightHandRef.current && leftHandRef.current) {
      const aspect = state.size.height > 0 ? state.size.width / state.size.height : 1;
      if (aspect !== anchors.aspect) {
        handAnchors(aspect, VIEWMODEL.fov, anchors);
        anchors.aspect = aspect;
        anchors.k = frameScale(aspect);
        anchors.swingFit.clear();
        anchors.chargeFit = chargeFit(anchors.right, aspect, restR);
      }
      const pose = anchors.pose;
      const item = wandRef.current, held: Rest | undefined = item?.userData.rest;
      const time = state.clock.elapsedTime;
      // A lookbook still holds a pose in place of the clock (render/lookbookSeam.ts handPose); null in play.
      const still: HandHold | null = lookbookHandPose();
      const stillSweep = still?.kind === 'swing' ? slashSweep(still.step) : null;
      const swingElapsed = still?.kind === 'swing' && stillSweep ? still.t * stillSweep.durationS
        : still?.kind === 'cast' ? still.t * CAST_S
          : attackStartTime.current > 0 ? (state.clock.elapsedTime - attackStartTime.current) - bite.current.held : 0;
      // The blade stops in what it hits: while the blow freezes the world the swing waits with it.
      if (bite.current.start !== attackStartTime.current) { bite.current.start = attackStartTime.current; bite.current.held = 0; }
      else if (isWorldFrozen() && bite.current.held < 0.13) bite.current.held += realDelta(delta);

      // THE LIGHT STRING reads in the hand (game/meleeString.ts): step 1 sweeps right to left, step 2 comes back left to
      // right, the finisher sweeps wide and long. The swing in progress is a STRING swing only while the last light swing
      // is within its own sweep; otherwise (a heavy, a beast form's swing, nothing recent) the hand plays the step-1
      // sweep. handSwing chooses it once per swing and plays it out on this clock.
      const sw = still ? stillSweep
        : handSwing(swingLatch.current, attackStartTime.current, attackType === 'melee', performance.now(), swingElapsed);
      const isSwingingMelee = sw !== null;
      const onLine = lineHand.k > 0 || fishPose.rod > 0 || travelPose.mode === 'glide'; // the left hand is on a cord or a reel, its block or its knife put away
      const leftCuts = isSwingingMelee && !!blade?.pair && sw.dir < 0 && !onLine;
      if (isSwingingMelee) cuts.current = leftCuts ? 'left' : 'right';
      const isCastingSpell = still ? still.kind === 'cast' : attackType === 'spell' && swingElapsed < CAST_S;

      // Subtle high-frequency channeling vibrations on attack or cast
      const noiseX = (isSwingingMelee || isCastingSpell) ? (Math.sin(time * 65) + Math.cos(time * 87)) * 0.005 : 0;
      const noiseY = (isSwingingMelee || isCastingSpell) ? (Math.sin(time * 73) + Math.cos(time * 59)) * 0.005 : 0;
      const noiseZ = (isSwingingMelee || isCastingSpell) ? (Math.sin(time * 81) + Math.cos(time * 95)) * 0.005 : 0;

      if (isSwingingMelee) {
        const t = Math.min(1.0, swingElapsed / sw.durationS);

        // Diagonal slash sweep across the frame: right to left for dir +1, back for -1, wider for the finisher, with
        // the roll mirrored, fitted so the fist stays in frame at this aspect.
        let fit = anchors.swingFit.get(sw);
        if (fit === undefined) {
          fit = swingFit(sw, baseRightPos, aspect);
          anchors.swingFit.set(sw, fit);
        }
        swingPose(t, sw, baseRightPos, aspect, fit, pose);
        if (leftCuts) { // its own hand waits, drawn back a little
          rightHandRef.current.position.set(baseRightPos.x + 0.06 * anchors.k.x, baseRightPos.y - 0.08 * anchors.k.y, baseRightPos.z + 0.08);
          rightHandRef.current.rotation.set(restR[0] - 0.12, restR[1], restR[2]);
        } else {
          rightHandRef.current.position.set(pose.position.x + noiseX, pose.position.y + noiseY, pose.position.z + noiseZ);
          rightHandRef.current.rotation.set(pose.rotation[0], pose.rotation[1], pose.rotation[2]);
        }

        // The off hand draws back out of the blade's way, and what it carries with it.
        const away = still ? 1 : hold.away + (1 - hold.away) * (1 - Math.exp(-worldDelta(delta) * 30));
        hold.away = still ? 0 : away;
        leftHandRef.current.position.set(
          baseLeftPos.x - 0.1 * anchors.k.x * away + noiseX,
          baseLeftPos.y - 0.13 * anchors.k.y * away + noiseY,
          baseLeftPos.z + 0.1 * away + noiseZ
        );
        leftHandRef.current.rotation.set(restL[0] - 0.12 * away, restL[1], restL[2]);
        if (leftCuts) {
          _mirror.set(-baseLeftPos.x, baseLeftPos.y, baseLeftPos.z);
          let near = anchors.swingFit.get(LEFT_CUT);
          if (near === undefined) {
            near = swingFit(LEFT_CUT, _mirror, aspect);
            anchors.swingFit.set(LEFT_CUT, near);
          }
          swingPose(t, LEFT_CUT, _mirror, aspect, near, pose);
          leftHandRef.current.position.set(-pose.position.x + noiseX, pose.position.y + noiseY, pose.position.z + noiseZ);
          leftHandRef.current.rotation.set(pose.rotation[0], -pose.rotation[1], -pose.rotation[2]);
        }

        if (item && held) {
          // The held item keeps its rest pose in the fist; the swing is the hand's.
          item.rotation.set(held.rotation[0], held.rotation[1], held.rotation[2]);
          item.position.y = held.position[1];
        }
      } else if (isCastingSpell) {
        // On the cast's own clock (render/handPose.ts castPose): the wand hand pushes toward the target and tips the
        // wand forward, the off hand lifts its orb, peaking halfway through the cast.
        const t = Math.min(1, swingElapsed / CAST_S);
        castPose(t, baseRightPos, aspect, pose, restR);
        rightHandRef.current.position.set(pose.position.x + noiseX, pose.position.y + noiseY, pose.position.z + noiseZ);
        rightHandRef.current.rotation.set(pose.rotation[0], pose.rotation[1], pose.rotation[2]);

        const lift = Math.sin(Math.PI * t);
        leftHandRef.current.position.set(
          baseLeftPos.x + noiseX,
          baseLeftPos.y + 0.04 * anchors.k.y * lift + noiseY,
          baseLeftPos.z + noiseZ
        );
        leftHandRef.current.rotation.set(restL[0] - 0.1 * lift, restL[1], restL[2]);

        if (item && held) {
          item.rotation.set(held.rotation[0], held.rotation[1], held.rotation[2]);
          item.position.y = held.position[1];
        }
      } else {
        // Stable Idle
        rightHandRef.current.position.copy(baseRightPos);
        rightHandRef.current.rotation.set(restR[0], restR[1], restR[2]);
        // HEAVY MELEE charge (game/heavyAttack.ts): the sword hand draws back and up as the charge builds, and trembles
        // once it is ready — the tell that the release will land heavy. Fitted so the fist stays in frame at this
        // aspect. Level 0 is no hold.
        const charge = still?.kind === 'charge' ? still.level : heavyChargeLevel(performance.now());
        if (charge > 0) {
          const shake = charge >= 1 ? Math.sin(time * 90) * 0.006 : 0;
          chargePose(charge, baseRightPos, aspect, anchors.chargeFit, pose, restR);
          rightHandRef.current.position.set(pose.position.x, pose.position.y + shake, pose.position.z);
          rightHandRef.current.rotation.set(pose.rotation[0], pose.rotation[1], pose.rotation[2]);
        }

        hold.away = still ? 0 : hold.away * Math.exp(-worldDelta(delta) * 8);
        if (hold.away < 1e-3) hold.away = 0;
        leftHandRef.current.position.set(baseLeftPos.x - 0.1 * anchors.k.x * hold.away, baseLeftPos.y - 0.13 * anchors.k.y * hold.away, baseLeftPos.z + 0.1 * hold.away);
        leftHandRef.current.rotation.set(restL[0] - 0.12 * hold.away, restL[1], restL[2]);

        if (item && held) {
          item.rotation.set(held.rotation[0], held.rotation[1], held.rotation[2]);
          item.position.y = held.position[1];
        }
      }
      // The hook's line runs from the off hand (src/travel/HookLine.tsx), thrown out toward where it bites.
      if (lineHand.k > 0) {
        leftHandRef.current.position.lerp(_line.set(lineHand.x, lineHand.y, lineHand.z), lineHand.k);
        leftHandRef.current.rotation.x += 0.5 * lineHand.k;
      }

      if (fishPose.rod > 0) leftHandRef.current.position.lerp(_line.set(fishPose.crank.x, fishPose.crank.y, fishPose.crank.z), fishPose.rod); // on the reel

      const charging = !isSwingingMelee && !isCastingSpell && (still?.kind === 'charge' || heavyChargeLevel(performance.now()) > 0);
      const kind = isSwingingMelee ? `swing${swingLatch.current.startS}` : isCastingSpell ? 'cast' : charging ? 'charge' : '';
      const hand = rightHandRef.current;
      // On the gesture's own clock, so a frame that sees it late does not start it late.
      const since = isSwingingMelee || isCastingSpell ? time - swingElapsed : time;
      const fixed = !!still || hold.still;
      hold.still = !!still;
      takeOver(hold, hand, kind, since, time, fixed);
      if (blade?.pair) takeOver(holdLeft, leftHandRef.current, kind, since, time, fixed);
      else holdLeft.kind = null;

      // The hands' own life, held still for a lookbook's fixed pose; none for a player who turned motion down.
      const dtW = worldDelta(delta);
      if (swayRef.current && !still && !lookbookPinned()) {
        _look.setFromQuaternion(state.camera.quaternion);
        const s = stepSway(sway, dtW, _look.y, _look.x, state.camera.position, form.juiceIntensity === 0 ? 0 : 1);
        hold.down += ((form.riftChoosing ? 1 : 0) - hold.down) * (1 - Math.exp(-dtW * 7)); // out of the way of the powers to choose from
        swayRef.current.position.set(s.x, s.y - 0.42 * hold.down, s.z);
        swayRef.current.rotation.set(s.pitch, 0, s.roll);
      }
      if (fingers.right) {
        fingers.right.step(dtW, 'grip');
        const cut = isSwingingMelee && !leftCuts ? 1 : 0;
        hold.aim = still ? cut : hold.aim + (cut - hold.aim) * (1 - Math.exp(-dtW * (cut ? 45 : 9)));
        _elbow.set(ELBOW[0] * anchors.k.x, ELBOW[1] * anchors.k.y, ELBOW[2]).sub(hand.position).applyQuaternion(_qb.copy(hand.quaternion).invert());
        fingers.right.aim(_elbow, hold.aim);
      }
      if (wandRef.current) wandRef.current.visible = fishPose.rod <= 0; // the rod has this hand (fishing/scene.tsx)
      if (offItemRef.current) offItemRef.current.visible = !onLine;
      if (fingers.left) {
        fingers.left.step(dtW, onLine || blade?.pair ? 'grip' : leftHoldsRef.current ? 'hold' : 'rest', isCastingSpell ? swingElapsed / CAST_S : null);
        const cut = leftCuts ? 1 : 0;
        holdLeft.aim = still ? cut : holdLeft.aim + (cut - holdLeft.aim) * (1 - Math.exp(-dtW * (cut ? 45 : 9)));
        if (holdLeft.aim > 1e-3) {
          const left = leftHandRef.current;
          _elbow.set(-ELBOW[0] * anchors.k.x, ELBOW[1] * anchors.k.y, ELBOW[2]).sub(left.position).applyQuaternion(_qb.copy(left.quaternion).invert());
          fingers.left.aim(_elbow, holdLeft.aim);
        }
      }

      // The slash arc: sweeps diagonally, blooms in, then fades over the swing. In view space, so it reads like a blade arc.
      if (slashRef.current) {
        if (isSwingingMelee && !blade) { // a blade leaves its own trail
          const t = Math.min(1, swingElapsed / sw.durationS);
          slashRef.current.visible = true;
          slashRef.current.rotation.z = (-1.15 + t * 2.3) * sw.dir;      // diagonal sweep, mirrored with the hand
          const s = (0.85 + t * 0.5) * anchors.k.y; slashRef.current.scale.set(s * sw.dir, s, s); // grow through the arc, its bright edge leading
          slashRef.current.material.opacity = Math.sin(t * Math.PI) * 0.85; // bloom in -> fade out
        } else if (slashRef.current.visible) {
          slashRef.current.visible = false;
          slashRef.current.material.opacity = 0;
        }
      }
    }
  });

  const arena = useGameStore((s) => !!s.riftPowers); // nothing is built in the Rift
  const holdsBlock = shownAttack !== 'spell' && !!selectedBlock && !blade?.pair && !arena;
  leftHoldsRef.current = holdsBlock;
  const rest = blade ? HELD_REST.weapon : HELD_REST.wand;
  const mark = useGameStore((s) => marksOn(s.weaponTemper, s.equipment.weapon));
  const alive = heldModel && blade && heldModel.kit.lives(blade.slug, mark) && <heldModel.kit.BladeLife slug={blade.slug} mark={mark} edge={edgeOf(blade)} inHand />;

  return (
    <group ref={swayRef}>
      {blade && <ProceduralRibbonTrail handRef={rightHandRef} side="right" cuts={cuts} isSwinging={shownAttack === 'melee'} blade={blade} />}
      {blade?.pair && <ProceduralRibbonTrail handRef={leftHandRef} side="left" cuts={cuts} isSwinging={shownAttack === 'melee'} blade={blade} />}

      <mesh ref={slashRef} position={[0, -0.1, -1.0]} visible={false}>
        <primitive object={slashGeometry()} attach="geometry" />
        <meshBasicMaterial vertexColors color={blade ? blade.trail : '#cdeeff'} transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>

      <group ref={rightHandRef} name="hand-right-anchor" rotation={restR}>
        {rightModel && <rightModel.kit.Hand gltf={rightModel.gltf} onHand={onRight} />}
        {/* The transforms and userData.rest come from HELD_REST, so the authored pose and the frame loop's resets agree. */}
        <group key={blade ? 'weapon' : 'wand'} ref={wandRef} position={rest.position} rotation={rest.rotation} userData={{ rest }}>
          {heldModel && <group scale={blade?.scale || 1}><heldModel.kit.Held gltf={heldModel.gltf} />{alive}</group>}
          {heldModel && !blade && <heldModel.kit.WandGem material={gemMat} />}
        </group>
      </group>
      <group ref={leftHandRef} name="hand-left-anchor" rotation={restL}>
        {leftModel && <leftModel.kit.Hand gltf={leftModel.gltf} onHand={onLeft} />}
        {shownAttack === 'spell' && !GameMethods.powers && ( // the powers draw their own light in this hand
          <mesh position={[0, 0.14, -0.12]}>
            <sphereGeometry args={[0.07, 10, 10]} />
            <meshBasicMaterial color={orbColor} transparent opacity={0.9} />
          </mesh>
        )}
        <group ref={offItemRef}>
          {holdsBlock && <HeldBlock blockId={selectedBlock} />}
          {/* Hidden for a cast, never unmounted: in a mirror it is a pipeline of its own, too dear to build at every spell. */}
          {blade?.pair && heldModel && (
            <group visible={shownAttack !== 'spell'} position={rest.position} rotation={rest.rotation} scale={[-blade.scale, blade.scale, blade.scale]}><heldModel.kit.Held gltf={heldModel.gltf} />{alive}</group>
          )}
        </group>
      </group>
    </group>
  );
};
