// spoilsViews.tsx: how a weapon crate looks in the world (spoils.ts): tumbling out, squashing as it lands, then rattling until it is struck; and what the player's
// blows make of it (crateBreak.ts): it jumps, its lid gives a little more each time, and its light goes to the colour of what may be in it, until it flies open
// and the weapon comes out at its true size, turns once in the light, and goes to whoever broke it. Every pose is read off its own age, which runs on the world's clock.
import { memo, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { LootDrop } from '../ecs/entity.ts';
import { BREAKING, goesAfter } from '../game/crates.ts';
import { tells } from './crateBreak.ts';
import { mouth } from './crateBites.ts';
import { EAGER } from './crateHops.ts';
import { CRATE_RARITIES } from '../game/weapons.ts';
import { CRATE_LIGHT, CrateModel, type CratePose } from '../render/CrateModel.tsx';
import { heldBlade } from '../render/heldItems.ts';
import { useHeldModel } from '../render/playerRender.jsx';
import { players } from '../net/players.ts';
import { useGameStore } from '../store/useGameStore.jsx';
import { RARITY_FILL } from '../theme/tokens.ts';

const CRATE_SCALE = 1.2; // the crate stands clear of the tall grass
const MIDDLE = 0.35 * CRATE_SCALE;
const POP_S = 1.05; // about how long it is in the air: it lands as it comes upright
const LAND_S = 0.32;
const RATTLE_EVERY_S = 2.4, RATTLE_S = 0.4;
/** A struck one is so long in the air, and goes so high for each blow it has had. */
const HOP_S = 0.26, HOP_M = 0.13;
/** Open: the weapon has risen, and goes to the player for so long, seconds. */
const RISEN_S = 0.42, HOME_S = 0.3;
const LIGHT = Object.fromEntries(Object.entries(RARITY_FILL).map(([k, v]) => [k, new THREE.Color(v.ring).multiplyScalar(2.6)])) as Record<string, THREE.Color>;
const ease = (u: number) => 1 - (1 - Math.min(1, Math.max(0, u))) ** 3;

export const CrateDropRender = memo(({ entity }: { entity: LootDrop }) => {
  const root = useRef<THREE.Group>(null), body = useRef<THREE.Group>(null), faces = useRef<THREE.Group>(null);
  const [weapon, setWeapon] = useState<string | null>(null);
  const pose = useMemo<CratePose>(() => ({ tongue: false, lid: 0, torn: -1, force: 0, light: CRATE_LIGHT.clone() }), []);
  useFrame(() => {
    const b = body.current, it = entity.strike;
    if (!root.current || !b) return;
    root.current.position.copy(entity.position);
    if (faces.current) faces.current.rotation.y = (entity.spin ?? 0) + Math.PI;
    root.current.scale.setScalar(entity.age > 0 ? Math.min(1, 0.3 + entity.age * 3) : 0.001); // it comes out of something smaller
    const since = entity.landedAt === undefined ? -1 : entity.age - entity.landedAt;
    b.position.set(0, 0, 0);
    b.scale.setScalar(CRATE_SCALE);
    if (it && !weapon) setWeapon(it.won.weapon.name); // its model is fetched from the first blow on
    if (since < 0) {
      const k = Math.min(1, entity.age / POP_S), turn = (1 - (1 - k) ** 1.7) * Math.PI * 2;
      // It turns about its middle, not its foot.
      b.rotation.set(turn, 0, 0);
      b.position.set(0, MIDDLE - Math.cos(turn) * MIDDLE, -Math.sin(turn) * MIDDLE);
    } else if (it) {
      const after = entity.age - it.at, open = it.burstAt === undefined ? -1 : entity.age - it.burstAt, hop = Math.min(1, after / HOP_S), n = it.n;
      const shown = entity.bites && open < 0 && n < 3 ? CRATE_LIGHT : LIGHT[open >= 0 ? it.won.weapon.rarity : tells(entity)];
      pose.light.lerp(shown, 0.25);
      if (open < 0) {
        const settle = Math.exp(-after * 5), hum = n > 1 ? 0.012 * n : 0;
        b.position.y = Math.sin(hop * Math.PI) * HOP_M * (1 + n);
        b.rotation.set(Math.sin(after * 31) * 0.1 * settle, Math.sin(after * 23 + n) * 0.16 * settle, Math.sin(after * 27 + 1) * 0.2 * settle + Math.sin(after * 61) * hum);
        b.scale.set(1 + 0.12 * settle, 1 - 0.16 * settle, 1 + 0.12 * settle).multiplyScalar(CRATE_SCALE);
        // What is in there pushes at the lid.
        pose.lid = 0.07 * n + Math.abs(Math.sin(after * 17)) * 0.05 * n * (0.35 + settle);
        pose.tongue = entity.made === 'bite';
        if (entity.bites) { const m = mouth(entity); pose.lid = m.lid; b.position.y += m.up; b.rotation.x += m.lid * 0.12; }
      } else {
        pose.torn = open; pose.force = CRATE_RARITIES.indexOf(it.won.weapon.rarity) / 4;
        const kick = Math.exp(-open * 7), away = Math.max(0, (open - goesAfter(it.won.weapon.rarity) - BREAKING.goneS + 0.3) / 0.3);
        b.rotation.set(-0.12 * kick, 0, 0);
        b.scale.set(1 + 0.2 * kick, 1 - 0.26 * kick, 1 + 0.2 * kick).multiplyScalar(CRATE_SCALE * Math.max(0.001, 1 - away));
      }
    } else if (entity.hop) { // nose up, and nose down again
      const k = Math.min(1, (entity.age - entity.hop.at) / EAGER.hopS);
      b.rotation.set(0.34 * Math.cos(k * Math.PI), 0, 0.05 * Math.sin(k * 9));
      pose.lid = 0.3 * Math.sin(k * Math.PI);
    } else {
      pose.lid = 0;
      const hopped = entity.age - (entity.hoppedAt ?? Infinity), down = hopped >= 0 ? Math.min(since, hopped) : since;
      const squash = down < LAND_S ? Math.sin((down / LAND_S) * Math.PI) * 0.26 * (1 - down / LAND_S) : 0;
      b.scale.set(1 + squash * 0.6, 1 - squash, 1 + squash * 0.6).multiplyScalar(CRATE_SCALE);
      const into = since % RATTLE_EVERY_S - (RATTLE_EVERY_S - RATTLE_S);
      const shake = into > 0 ? Math.sin((into / RATTLE_S) * Math.PI) : 0;
      b.rotation.set(0, 0, Math.sin(since * 46) * 0.055 * shake);
      b.position.y = Math.abs(Math.sin(since * 23)) * 0.045 * shake;
    }
  });
  return (
    <group ref={root}>
      <group ref={faces}><group ref={body} scale={CRATE_SCALE}><CrateModel made={entity.made} pose={pose} /></group></group>
      {weapon && <Rising name={weapon} entity={entity} />}
    </group>
  );
});

const _to = new THREE.Vector3();
/** Who broke it, for the weapon to go to. */
const whose = ({ of }: LootDrop) => (of === undefined ? null : players().find((q) => q.id === of)) ?? useGameStore.getState().playerPosition;
/** The weapon it held: out of the crate, turning, until it shows its broad side to whoever looks; and then to the player's hand. */
function Rising({ name, entity }: { name: string; entity: LootDrop }) {
  const blade = heldBlade(name), model = useHeldModel(blade?.model ?? ''), at = useRef<THREE.Group>(null);
  const size = (blade?.scale ?? 1) * 1.75;
  // Forged with its grip at its foot; it turns about its middle, its broad side to the front.
  const { side, middle } = useMemo(() => {
    if (!model) return { side: 0, middle: 0 };
    const box = new THREE.Box3().setFromObject(model.gltf.scene), d = box.getSize(_to);
    return { side: d.z > d.x ? Math.PI / 2 : 0, middle: (box.min.y + box.max.y) / 2 };
  }, [model]);
  useFrame(({ camera }) => {
    const g = at.current, from = entity.strike?.burstAt;
    if (!g) return;
    const s = from === undefined ? -1 : entity.age - from, home = Math.min(1, Math.max(0, (s - goesAfter(entity.strike!.won.weapon.rarity)) / HOME_S));
    g.visible = s >= 0 && home < 1;
    if (!g.visible) return;
    const up = ease(s / RISEN_S), p = whose(entity), faces = Math.atan2(camera.position.x - entity.position.x, camera.position.z - entity.position.z);
    g.position.set(0, 0.2 + (BREAKING.risesM - 0.2) * up + Math.sin(s * 3.2) * 0.04 * up, 0);
    g.rotation.set(0, faces - (1 - ease(s / 1.1)) * 11 + Math.sin(s * 1.7) * 0.25, 0);
    g.scale.setScalar(size * (0.3 + 0.7 * ease(s / 0.3)) * (1 - 0.6 * home));
    if (home > 0) { _to.set(p.x, p.y, p.z).sub(entity.position); g.position.lerp(_to, home * home); }
  });
  if (!model) return null;
  const { Held } = model.kit;
  return <group ref={at} visible={false}>{(blade?.pair ? [-0.5, 0.5] : [-0.5]).map((lean) => <group key={lean} rotation={[0, 0, lean]}><group rotation={[0, side, 0]} position={[0, -middle, 0]}><Held gltf={model.gltf} shadow /></group></group>)}</group>;
}
