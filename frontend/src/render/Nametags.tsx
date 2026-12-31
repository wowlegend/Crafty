import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Ally, Mob } from '../ecs/entity.ts';
import { CanvasTextComponent as Text, type CanvasText } from './canvasText.tsx';
import { mobsQuery, alliesQuery, companionsQuery } from '../ecs/world.ts';
import { nametagFor } from '../game/nametagData.ts';
import { nametagY } from '../night/eliteLook.ts';
import { useEntities } from '../systems/_npcShared.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { pictureAsked } from './snapshot.ts';
import { titleViewOn } from './titleView.ts';
import { skipWhileHidden } from './matrixWalk.ts';
import { t } from '../i18n/i18n.ts';
import { entityName } from '../game/creatureName.ts';
import { keyName } from '../input/pad.ts';

const INK = '#0B141C', HEALTH = new THREE.Color('#E0503F'), JADE = new THREE.Color('#3DFFB0'), BACK = new THREE.Color(INK);

/** Every tag's health bar, as one draw: each tag lays its own two boards in it, as it lays its name, every frame. */
class Bars {
  readonly mesh: THREE.InstancedMesh;
  constructor(room = 128) {
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ fog: false, toneMapped: false }), room);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(room * 3), 3);
    this.mesh.name = 'nametag-bars';
    this.mesh.count = 0;
    this.mesh.frustumCulled = false; // it is wherever the tags are
    this.mesh.matrixAutoUpdate = false;
  }
  /** A board `w` by `h` metres, `x` to the right of the tag at `at` and `z` before it. */
  lay(at: THREE.Object3D, x: number, z: number, w: number, h: number, color: THREE.Color) {
    const { mesh } = this;
    if (mesh.count >= mesh.instanceColor!.count) return;
    if (mesh.count === 0) { mesh.visible = true; mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true; }
    const k = at.scale.x;
    _p.set(x * k, 0, z * k).applyQuaternion(at.quaternion).add(at.position);
    mesh.setMatrixAt(mesh.count, _m.compose(_p, at.quaternion, _s.set(w * k, h * k, 1)));
    mesh.setColorAt(mesh.count++, color);
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); }
}
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _m = new THREE.Matrix4();
/** From here on a tag is as big as it is in the world: this far off through a right angle's view, metres. */
const FULL_M = 6;
const _eye = new THREE.Vector3();

// Billboarded overhead nametags over mobs/NPCs/allies. Drives off the LIVE miniplex entities
// (mobsQuery + alliesQuery) + entity.health/maxHealth — the data already exists; this is a pure
// render layer. Each tag takes the camera's own turn, so it faces it; <Text> is a canvas on a plane
// (render/canvasText.jsx). LOD-culled by nametagFor's range gate (transient store read of the player pos in
// useFrame, the Game-Loop-Isolation pattern — no reactive state bound to the hot loop).
// Text and bars are written each frame; the React tree re-renders only on entity membership change (spawn/despawn)
// via the same onEntityAdded/onEntityRemoved bridge the NPCSystem mob list uses.

// Membership-reactive subscription (systems/_npcShared.ts useEntities, SimplifiedNPCSystem's too): re-render only when
// the entity SET changes, never at render rate, so a freshly spawned mob gets a tag mounted and a removed one loses it.

let tagKey = '';
const tags = new Map<string, string>();
/** Made once a name and a key: a tag asks for it every frame. */
function bindTag(name: string): string {
  const key = keyName('X');
  if (key !== tagKey) { tagKey = key; tags.clear(); }
  let said = tags.get(name);
  if (said === undefined) tags.set(name, said = t('bind.tag', { key, name }));
  return said;
}

type Bearer = Mob | Ally;
function Tag({ entity, bars }: { entity: Bearer; bars: Bars }) {
  const groupRef = useRef<THREE.Group>(null);
  const textRef = useRef<CanvasText>(null);
  // [rank, body, height]: the tag's height over the mob (eliteLook.ts nametagY), worked out again only if one of them changes.
  const lift = useRef<[rank: Bearer['elite'], body: number | undefined, up: number]>(null);
  // [locale, rank, name]: worked out again only if one of them changes.
  const said = useRef<[locale: string, rank: Bearer['elite'], name: string, trait: Bearer['trait']]>(null);
  useFrame(({ camera }) => {
    const g = groupRef.current;
    if (!g) return;
    const st = useGameStore.getState();
    if (titleViewOn() || st.missionShot || pictureAsked()) { g.visible = false; return; } // the title, a filmed moment and a picture name no one
    const pp = st.playerPosition;
    if (!pp || !entity.position || entity.missionLord || entity.missionHidden || entity.unmade) { g.visible = false; return; } // a lord's name is at the top of the screen (night/lords/hud.tsx)
    const dx = entity.position.x - pp.x, dz = entity.position.z - pp.z;
    const dist = Math.hypot(dx, dz);
    const locale = st.locale || 'en';
    if (!said.current || said.current[0] !== locale || said.current[1] !== entity.elite || said.current[3] !== entity.trait) said.current = [locale, entity.elite, entityName(t, entity), entity.trait];
    const { visible, text = '', color = '', showBar = false, hpFrac = 1 } = nametagFor(entity, dist, said.current[2], st.binds > 0);
    // The one aimed at is named at the top of the screen (ui/TargetFrame.jsx), not twice.
    g.visible = visible && entity.health > 0 && st.targetEntity?.id !== entity.id && !entity.great; // one with a name has the bar at the top
    if (!g.visible) return;
    if (!lift.current || lift.current[0] !== entity.elite || lift.current[1] !== entity.bodyTop) lift.current = [entity.elite, entity.bodyTop, nametagY(entity)];
    g.position.set(entity.position.x, entity.position.y + lift.current[2] * (entity.missionSize || 1), entity.position.z); // a heart makes a giant of one whose tag is up already
    camera.getWorldQuaternion(g.quaternion);
    // The same size on the screen from arm's length out to a few steps, and smaller with the distance after that.
    const away = _eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(g.position) * Math.tan(((camera as THREE.PerspectiveCamera).fov ?? 70) * Math.PI / 360);
    g.scale.setScalar(Math.max(0.12, Math.min(1, away / FULL_M)));
    // One that can be bound now says so over its own head, by its name and the key.
    const ready = showBar && color === '#3DFFB0', says = ready ? bindTag(said.current[2]) : text;
    if (textRef.current) { textRef.current.visible = says !== ''; textRef.current.text = says; textRef.current.color = color; }
    // name-only tags (passive mobs / NPCs / bound allies return showBar:false) have no bar and no board behind one.
    if (!showBar) return;
    bars.lay(g, 0, 0, 1.03, 0.1, BACK);
    // The health is red, as on every other bar, and turns the snare's jade with the label.
    bars.lay(g, (hpFrac - 1) * 0.5, 0.01, Math.max(0.001, hpFrac), 0.065, color === '#3DFFB0' ? JADE : HEALTH);
  });
  return (
    <group ref={(g) => { groupRef.current = g; skipWhileHidden(g); }} visible={false}>
      <Text ref={textRef} fontSize={0.34} anchorX="center" anchorY="bottom" outlineWidth={0.028} outlineColor={INK} position={[0, 0.08, 0]} />
    </group>
  );
}

/** Clears the bars before the tags lay them: it stands before them all, so its frame comes first. */
function Board({ bars }: { bars: Bars }) {
  useFrame(() => { bars.mesh.count = 0; bars.mesh.visible = false; });
  return <primitive object={bars.mesh} />;
}

export const Nametags = React.memo(function NametagsRender() {
  const mobs = useEntities(mobsQuery);
  const allies = [...useEntities(alliesQuery), ...useEntities(companionsQuery)];
  const bars = useMemo(() => new Bars(), []);
  useEffect(() => () => bars.dispose(), [bars]);
  return (
    <group>
      <Board bars={bars} />
      {mobs.map((e) => (e && e.id != null ? <Tag key={'mob-' + e.id} entity={e} bars={bars} /> : null))}
      {allies.map((e) => (e && e.id != null ? <Tag key={`ally-${e.id}-${e.type}`} entity={e} bars={bars} /> : null))}
    </group>
  );
});
