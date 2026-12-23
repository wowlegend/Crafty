import type { Ally, Mob } from '../ecs/entity.ts';
import { canBind } from './allegiance.ts';
import { MOB_TYPES } from './mobTypes.ts';
import { SNARE_HP_FRAC } from './soulbind.ts';

// Pure nametag model: given an ECS entity + planar distance to the player, returns the billboard
// label model (text/color/health-bar). A common hostile shows a bar once it is hurt, and no name: the one aimed at is named at the
// top of the screen (ui/TargetFrame.tsx), and a pack that all wear theirs hides the fight. One of rank or of a mission wears both,
// within ~30m; NPCs/passives show name-only; bound allies read jade (friendly). Keeps the render layer (render/Nametags.jsx) dumb.
const HOSTILE_RANGE = 30;
const NPC_RANGE = 24;

/** What the tag shows; no more than `visible` where there is nobody. */
interface Tag { visible: boolean; text?: string; showBar?: boolean; color?: string; hpFrac?: number }

// `snareHpFrac` is the share of health a hostile binds at (game/verbMods.js; Communion raises it), so the jade tell below
// marks exactly the hostiles the snare would take.
// `name` is what the one shown is called in the player's language (render/Nametags.jsx).
export function nametagFor(entity: Mob | Ally | null | undefined, dist: number, snareHpFrac = SNARE_HP_FRAC, name = ''): Tag {
  if (!entity) return { visible: false };
  const cfg = MOB_TYPES[entity.type];
  const isPassive = entity.passive ?? cfg?.passive;
  const range = isPassive ? NPC_RANGE : HOSTILE_RANGE;
  const visible = dist <= range;
  const baseName = name || entity.npcName || cfg?.displayName || (entity.type ? entity.type.charAt(0).toUpperCase() + entity.type.slice(1) : 'Unknown');
  // M-AMBIENT.2: hub NPCs carry an interactable glyph (?/!/+) — prepend it to the floating nametag so the
  // overhead label reads as a "talk to me" cue (e.g. "?  Bram the Trader"). Other entities have no glyph.
  const text = entity.glyph ? `${entity.glyph}  ${baseName}` : baseName;
  if (entity.isAlly || entity.isCompanion) return { visible, text, showBar: false, color: '#3DFFB0', hpFrac: 1 };
  if (isPassive) return { visible, text, showBar: false, color: '#E8E0C8', hpFrac: 1 };
  const hpFrac = Math.max(0, Math.min(1, (entity.health || 0) / (entity.maxHealth || 1)));
  // S2-B3-M4 snareable tell (ported from the deleted MobModel plane bar): a hostile weak enough to bind reads soulbind
  // jade -- an honest "bindable" cue + the danger ladder's last rung. Else a white->gold ramp.
  // What never binds never wears the tell: an elite, a mission's own (game/allegiance.ts). An ally has left by now.
  const color = hpFrac <= snareHpFrac && canBind(entity as Mob) ? '#3DFFB0' : hpFrac > 0.5 ? '#F2F2F2' : '#F5D76E';
  const known = !canBind(entity as Mob);
  return { visible: visible && (known || hpFrac < 1), text: known ? text : '', showBar: true, color, hpFrac };
}
