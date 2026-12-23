import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Vector3 } from 'three';
import type * as THREE from 'three';
import type { Ally, Mob } from '../ecs/entity.ts';
import { CanvasTextComponent as Text, type CanvasText } from './canvasText.tsx';
import { mobsQuery, alliesQuery, companionsQuery } from '../ecs/world.ts';
import { nametagFor } from '../game/nametagData.ts';
import { nametagY } from '../night/eliteLook.ts';
import { useEntities } from '../systems/_npcShared.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { titleViewOn } from './titleView.ts';
import { isCaptureMode } from '../devtest/captureMode.ts';
import { skipWhileHidden } from './matrixWalk.ts';
import { t } from '../i18n/i18n.ts';
import { entityName } from '../game/creatureName.ts';

const INK = '#0B141C';
/** From here on a tag is as big as it is in the world: this far off through a right angle's view, metres. */
const FULL_M = 6;
const _eye = new Vector3();

// Billboarded overhead nametags over mobs/NPCs/allies. Drives off the LIVE miniplex entities
// (mobsQuery + alliesQuery) + entity.health/maxHealth — the data already exists; this is a pure
// render layer. Each tag takes the camera's own turn, so it faces it; <Text> is a canvas on a plane
// (render/canvasText.jsx). LOD-culled by nametagFor's range gate (transient store read of the player pos in
// useFrame, the Game-Loop-Isolation pattern — no reactive state bound to the hot loop). Capture-
// SUPPRESSED so the 20 visual baselines stay byte-identical. Color + health-bar width are written
// transiently per frame; the React tree re-renders only on entity membership change (spawn/despawn)
// via the same onEntityAdded/onEntityRemoved bridge the NPCSystem mob list uses.

// Membership-reactive subscription (systems/_npcShared.ts useEntities, SimplifiedNPCSystem's too): re-render only when
// the entity SET changes, never at render rate, so a freshly spawned mob gets a tag mounted and a removed one loses it.

type Bearer = Mob | Ally;
function Tag({ entity }: { entity: Bearer }) {
  const groupRef = useRef<THREE.Group>(null);
  const textRef = useRef<CanvasText>(null);
  const bgRef = useRef<THREE.Mesh>(null);
  const barRef = useRef<THREE.Mesh>(null);
  const barMatRef = useRef<THREE.MeshBasicMaterial>(null);
  // [rank, body, height]: the tag's height over the mob (eliteLook.ts nametagY), worked out again only if one of them changes.
  const lift = useRef<[rank: Bearer['elite'], body: number | undefined, up: number]>(null);
  // [locale, rank, name]: worked out again only if one of them changes.
  const said = useRef<[locale: string, rank: Bearer['elite'], name: string]>(null);
  useFrame(({ camera }) => {
    const g = groupRef.current;
    if (!g) return;
    const st = useGameStore.getState();
    if (titleViewOn() || isCaptureMode() || st.missionShot) { g.visible = false; return; } // the title, a captured frame and a filmed moment name no one
    const pp = st.playerPosition;
    if (!pp || !entity.position) { g.visible = false; return; }
    const dx = entity.position.x - pp.x, dz = entity.position.z - pp.z;
    const dist = Math.hypot(dx, dz);
    const locale = st.locale || 'en';
    if (!said.current || said.current[0] !== locale || said.current[1] !== entity.elite) said.current = [locale, entity.elite, entityName(t, entity)];
    const { visible, text = '', color = '', showBar = false, hpFrac = 1 } = nametagFor(entity, dist, st.getVerbMods().snareHpFrac, said.current[2]);
    // The one aimed at is named at the top of the screen (ui/TargetFrame.jsx), not twice.
    g.visible = visible && entity.health > 0 && st.targetEntity?.id !== entity.id;
    if (!g.visible) return;
    if (!lift.current || lift.current[0] !== entity.elite || lift.current[1] !== entity.bodyTop) lift.current = [entity.elite, entity.bodyTop, nametagY(entity) * (entity.missionSize || 1)];
    g.position.set(entity.position.x, entity.position.y + lift.current[2], entity.position.z);
    camera.getWorldQuaternion(g.quaternion);
    // The same size on the screen from arm's length out to a few steps, and smaller with the distance after that.
    const away = _eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(g.position) * Math.tan(((camera as THREE.PerspectiveCamera).fov ?? 70) * Math.PI / 360);
    g.scale.setScalar(Math.max(0.12, Math.min(1, away / FULL_M)));
    if (textRef.current) { textRef.current.text = text; textRef.current.color = color; }
    // name-only tags (passive mobs / NPCs / bound allies return showBar:false) must NOT render the
    // dark bar BACKGROUND either — gate it with the same flag as the fill, else a stray empty
    // rectangle floats under the name (the M-HUD.5 name-only vs name+bar distinction).
    if (bgRef.current) bgRef.current.visible = showBar;
    if (barRef.current) {
      barRef.current.visible = showBar;
      barRef.current.scale.x = Math.max(0.001, hpFrac);
      barRef.current.position.x = (hpFrac - 1) * 0.5;
    }
    // The health is red, as on every other bar, and turns the snare's jade with the label.
    if (barMatRef.current) barMatRef.current.color.set(color === '#3DFFB0' ? color : '#E0503F');
  });
  return (
    <group ref={(g) => { groupRef.current = g; skipWhileHidden(g); }} visible={false}>
      <Text ref={textRef} fontSize={0.34} anchorX="center" anchorY="bottom" outlineWidth={0.028} outlineColor={INK} position={[0, 0.08, 0]}>
        {entity.type}
      </Text>
      <mesh ref={bgRef} position={[0, 0, 0]} scale={[1.03, 0.1, 1]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial color={INK} fog={false} toneMapped={false} />
      </mesh>
      <mesh ref={barRef} position={[0, 0, 0.01]} scale={[1, 0.065, 1]}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial ref={barMatRef} color="#E0503F" fog={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

export const Nametags = React.memo(function NametagsRender() {
  const mobs = useEntities(mobsQuery);
  const allies = [...useEntities(alliesQuery), ...useEntities(companionsQuery)];
  return (
    <group>
      {mobs.map((e) => (e && e.id != null ? <Tag key={'mob-' + e.id} entity={e} /> : null))}
      {allies.map((e) => (e && e.id != null ? <Tag key={'ally-' + e.id} entity={e} /> : null))}
    </group>
  );
});
