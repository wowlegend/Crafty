// Chests.tsx: the treasure chests in the world, shut (the store's treasureChestsList) and opened by this player (chestsOpened), as one model in three paints
// (scripts/art/build-building.py chest; chestShape.ts), each on the ground, or on a landmark's altar, turned its own way. What is light about them is drops/view.ts.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { BoxGeometry, BufferAttribute, type BufferGeometry, Color, ConeGeometry, type Group, type Material, type Mesh, SphereGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { chestsSeen, type SeenChest } from './chestsSeen.ts';
import type { Mob } from '../ecs/entity.ts';
import type { ChestKind } from './chestFind.ts';
import { worldDelta } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { TreasureChest } from '../store/story.ts';
import { altarOf, landFace } from '../world/chestSpot.ts';
import { HINGE, chestShapes, lidAt, type ChestShape } from '../render/chestShape.ts';
import { characterModelUrl, loadCharacterModel } from '../render/characterModels.ts';
import { loadPlace } from '../render/placeModels.ts';
import { untilItComes } from '../utils/askAgain.ts';
import url from '../render/models/building-chest.glb?url';
import { createPlaceNodeMaterial } from '../render/placeNodeMaterial.ts';
import { markShadowWorldChanged } from '../render/shadowSchedule.ts';
import { PooledLight } from '../render/lightPool.tsx';

/** The light on what lies round one. */
const LAMP: Readonly<Record<ChestKind, readonly [colour: string, strength: number, reach: number]>> = { oak: ['#FFC46A', 0.9, 5], iron: ['#9FD8FF', 1.3, 5.5], gold: ['#FFB23E', 2.4, 7] };
/** A lid is still after this, seconds. */
const STILL_S = 1.6;

/** Its foot and its turn. A chest's own position is a metre over the ground it was set on (drops/chestHeights.ts). */
function standing({ id, position: [x, y, z], shrineKey }: TreasureChest) {
  const altar = altarOf(shrineKey);
  if (altar) return { at: [x, altar.y, z] as const, turn: altar.yaw };
  // The land's own height where that is what it was set on; a roof, a hall's floor or a dug pit keeps the height it found.
  const land = landFace(x, z);
  return { at: [x, Math.abs(land - (y - 1)) < 1.2 ? land : y - 1, z] as const, turn: (id * 2.399) % (Math.PI * 2) };
}

function Chest({ chest, opened, shape, paint }: { chest: TreasureChest; opened: boolean; shape: ChestShape | undefined; paint: Material }) {
  const { at, turn } = standing(chest), lid = useRef<Group>(null), seen = useRef<SeenChest | null>(null), [colour, strength, reach] = LAMP[chest.kind];
  const [x, y, z] = at;
  useEffect(() => {
    const was = seen.current;
    chestsSeen.set(chest.id, seen.current = { foot: [x, y, z], turn, kind: chest.kind, open: was?.open ?? -1, age: was?.age ?? 0 });
    return () => { chestsSeen.delete(chest.id); };
  }, [chest.id, chest.kind, x, y, z, turn]);
  useFrame((_, dt) => {
    const s = seen.current;
    if (!s) return;
    const d = worldDelta(dt);
    s.age += d;
    if (!opened) return;
    const was = s.open;
    s.open = Math.max(0, s.open) + d;
    if (was > STILL_S || !lid.current) return;
    lid.current.rotation.x = lidAt(s.open);
    markShadowWorldChanged();
  });
  return (
    <group position={[...at]} rotation={[0, turn, 0]}>
      {shape && !opened && <mesh geometry={shape.shut} material={paint} castShadow receiveShadow />}
      {shape && opened && <>
        <mesh geometry={shape.box} material={paint} castShadow receiveShadow />
        <group ref={lid} position={[0, HINGE.y, HINGE.z]}><mesh position={[0, -HINGE.y, -HINGE.z]} geometry={shape.lid} material={paint} castShadow receiveShadow /></group>
      </>}
      {!opened && <PooledLight position={[0, 1.2, 0.5]} intensity={strength} distance={reach} color={colour} />}
    </group>
  );
}

/** What sits among the chests and is none (chestFind.ts bitesAt): a gold chest to who runs past. Its breath, seconds; how far its lid goes up with one, radians. It is told by
 *  that from as far as it is heard, by its teeth and eyes in the gap from nearer; and it holds its breath while somebody bends over it. */
const BREATH_S = 4.6, SNORE = 0.24, HEARD_M = 17, STILL_M = 2.6;
/** Its eyes and its teeth are the ones it has when it is up (scripts/art, creature-lockjaw). */
const EYES = [-0.2, 0.2] as const, AMBER = new Color('#F0912B').multiplyScalar(1.5), DARK = '#160A10', BONE = '#F4ECD6', THROAT = '#4A1FA0';
let mouth: { low: BufferGeometry; high: BufferGeometry; eye: BufferGeometry; pupil: BufferGeometry; throat: BufferGeometry } | null = null;
function mouthOf() {
  if (mouth) return mouth;
  const row = (up: boolean) => mergeGeometries(Array.from({ length: up ? 6 : 5 }, (_, i) => {
    const long = (i * 5) % 3 ? 0.1 : 0.15, g = new ConeGeometry(0.045, long, 7);
    if (!up) g.rotateX(Math.PI);
    return g.translate(-0.4 + (i + (up ? 0 : 0.5)) * 0.16, HINGE.y + (up ? 1 : -1) * (long / 2 - 0.012), 0.33);
  }));
  return mouth = { low: row(true), high: row(false), eye: new SphereGeometry(0.095, 16, 12), pupil: new SphereGeometry(0.05, 12, 8).scale(1, 1.15, 0.5).translate(0, 0, 0.078), throat: new BoxGeometry(0.98, 0.03, 0.64).translate(0, 0.4, -0.02) };
}
function Sleeper({ chest, shape, wood }: { chest: TreasureChest; shape: ChestShape | undefined; wood: Material }) {
  const { at, turn } = standing(chest), [colour, strength, reach] = LAMP.gold, parts = mouthOf(), [x, y, z] = at;
  const lid = useRef<Group>(null), eyes = useRef<(Group | null)[]>([]), teeth = useRef<(Mesh | null)[]>([]);
  const s = useRef({ t: (chest.id * 1.7) % BREATH_S, snored: -1, jaw: 0 }).current;
  useEffect(() => { const body = chest.bites && characterModelUrl({ type: chest.bites } as Mob); if (body) void loadCharacterModel(body); }, [chest.bites]); // it is up at once when it is touched
  useEffect(() => {
    chestsSeen.set(chest.id, { foot: [x, y, z], turn, kind: 'gold', open: -1, age: 0 });
    return () => { chestsSeen.delete(chest.id); };
  }, [chest.id, x, y, z, turn]);
  useFrame((_, frame) => {
    const dt = worldDelta(frame), seen = chestsSeen.get(chest.id), { playerPosition: p, playSpatialSound } = useGameStore.getState();
    if (seen) seen.age += dt;
    if (!lid.current || dt <= 0) return;
    const far = Math.hypot(p.x - x, p.z - z), breath = Math.floor(s.t / BREATH_S), u = (s.t % BREATH_S) / BREATH_S, was = s.jaw;
    if (far > STILL_M || s.jaw > 0.01) s.t += dt;
    if (breath !== s.snored) { s.snored = breath; if (far < HEARD_M && far > STILL_M) playSpatialSound?.('chestSnore', [x, y + 0.5, z], 1, HEARD_M); }
    const open = u < 0.25 ? Math.sin((u / 0.25) * Math.PI * 0.5) : u < 0.6 ? Math.cos(((u - 0.25) / 0.35) * Math.PI * 0.5) : 0;
    s.jaw = far > STILL_M ? open * SNORE : Math.max(0, s.jaw - dt * 1.5);
    lid.current.rotation.x = -s.jaw;
    // Shut, its teeth are drawn in: nothing of them shows on a chest. Every third breath it has a look whether anybody comes.
    const k = Math.min(1, s.jaw / 0.2);
    for (const m of teeth.current) if (m) { m.visible = k > 0.05; m.scale.y = Math.max(0.01, k); m.position.y = HINGE.y * (1 - k); }
    for (const e of eyes.current) if (e) { e.visible = breath % 3 === 2 && k > 0.2; e.scale.y = Math.max(0.05, k); e.rotation.y = Math.sin(s.t * 2) * 0.5; }
    if (Math.abs(was - s.jaw) > 0.002 && far < 40) markShadowWorldChanged();
  });
  return (
    <group position={[...at]} rotation={[0, turn, 0]}>
      {shape && <>
        <mesh geometry={shape.box} material={wood} castShadow receiveShadow />
        <mesh geometry={parts.throat}><meshStandardMaterial color={THROAT} roughness={0.8} /></mesh>
        <mesh ref={(m) => { teeth.current[0] = m; }} geometry={parts.low}><meshStandardMaterial color={BONE} roughness={0.5} /></mesh>
        {EYES.map((ex, i) => (
          <group key={ex} ref={(g) => { eyes.current[i] = g; }} position={[ex, 0.52, 0.16]} visible={false}>
            <mesh geometry={parts.eye}><meshBasicMaterial color={AMBER} /></mesh><mesh geometry={parts.pupil}><meshBasicMaterial color={DARK} /></mesh>
          </group>
        ))}
        <group ref={lid} position={[0, HINGE.y, HINGE.z]}><group position={[0, -HINGE.y, -HINGE.z]}>
          <mesh geometry={shape.lid} material={wood} castShadow receiveShadow />
          <mesh ref={(m) => { teeth.current[1] = m; }} geometry={parts.high}><meshStandardMaterial color={BONE} roughness={0.5} /></mesh>
        </group></group>
      </>}
      <PooledLight position={[0, 1.2, 0.5]} intensity={strength} distance={reach} color={colour} />
    </group>
  );
}

export default function Chests() {
  const shut = useGameStore((s) => s.treasureChestsList), open = useGameStore((s) => s.chestsOpened);
  const [shapes, setShapes] = useState<Record<ChestKind, ChestShape> | null>(null);
  const paint = useMemo(() => createPlaceNodeMaterial({ lamps: true }), []);
  useEffect(() => {
    let live = true;
    void untilItComes(() => loadPlace(url)).then(({ near }) => { if (!live || !near) return;
      near.setAttribute('lamp', new BufferAttribute(new Float32Array(near.getAttribute('position').count * 2), 2)); // no lantern lights it: the village's own program then does for it
      setShapes(chestShapes(near)); });
    return () => { live = false; paint.dispose(); };
  }, [paint]);
  const all = [...shut.map((chest) => ({ chest, opened: false })), ...open.map((chest) => ({ chest, opened: true }))].sort((a, b) => a.chest.id - b.chest.id);
  // A chest is none of the casters Atmosphere watches, so the sun's map is drawn anew when one comes or goes.
  const key = all.map((c) => c.chest.id).join('|');
  useLayoutEffect(() => {
    markShadowWorldChanged();
    return () => markShadowWorldChanged();
  }, [key, shapes]);
  return <group name="chests">{all.map((c) => (c.chest.bites ? <Sleeper key={c.chest.id} chest={c.chest} shape={shapes?.gold} wood={paint} /> : <Chest key={c.chest.id} {...c} shape={shapes?.[c.chest.kind]} paint={paint} />))}</group>;
}
