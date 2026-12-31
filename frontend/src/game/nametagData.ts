import type { Ally, Mob } from '../ecs/entity.ts';
import { canBind, snareTakes } from './allegiance.ts';
import { MOB_TYPES } from './mobTypes.ts';

// nametagData.ts: what floats over a creature's head. A common hostile shows a bar once it is hurt, and no name: the one aimed at is named at the top of
// the screen (ui/TargetFrame.tsx), and a pack that all wear theirs hides the fight. One of rank or of a mission wears both; people and livestock their name.
const HOSTILE_RANGE = 30;
const NPC_RANGE = 24;

/** What the tag shows; no more than `visible` where there is nobody. */
interface Tag { visible: boolean; text?: string; showBar?: boolean; color?: string; hpFrac?: number }

// The jade tell below marks exactly what the snare would take, a calm beast too.
// `name` is what the one shown is called in the player's language (render/Nametags.tsx), `binding` whether the player has learned to bind.
export function nametagFor(entity: Mob | Ally | null | undefined, dist: number, name = '', binding = true): Tag {
  if (!entity) return { visible: false };
  const cfg = MOB_TYPES[entity.type];
  const isPassive = entity.passive ?? cfg?.passive;
  const range = isPassive ? NPC_RANGE : HOSTILE_RANGE;
  const visible = dist <= range;
  const baseName = name || entity.npcName || cfg?.displayName || (entity.type ? entity.type.charAt(0).toUpperCase() + entity.type.slice(1) : 'Unknown');
  // Someone to talk to wears a sign before the name.
  const text = entity.glyph ? `${entity.glyph}  ${baseName}` : baseName;
  if (entity.isAlly && (entity as Ally).played) return { visible, text: `2P  ${baseName}`, showBar: false, color: '#8FD0FF', hpFrac: 1 };
  if (entity.isAlly || entity.isCompanion || entity.isResident) return { visible, text, showBar: false, color: '#3DFFB0', hpFrac: 1 };
  const hpFrac = Math.max(0, Math.min(1, (entity.health || 0) / (entity.maxHealth || 1)));
  const ripe = binding && snareTakes(entity as Mob);
  if (isPassive) return ripe ? { visible, text, showBar: true, color: '#3DFFB0', hpFrac } : { visible, text, showBar: false, color: '#E8E0C8', hpFrac: 1 };
  // One weak enough to bind reads soulbind jade, else a white to gold ramp.
  // What never binds never wears the tell: an elite, a mission's own (game/allegiance.ts). An ally has left by now.
  const color = ripe ? '#3DFFB0' : hpFrac > 0.5 ? '#F2F2F2' : '#F5D76E';
  const known = !canBind(entity as Mob);
  return { visible: visible && (known || hpFrac < 1), text: known ? text : '', showBar: true, color, hpFrac };
}
