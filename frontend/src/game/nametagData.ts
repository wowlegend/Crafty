import type { Ally, Mob } from '../ecs/entity.ts';
import { canBind } from './allegiance.ts';
import { MOB_TYPES } from './mobTypes.ts';
import { SNARE_HP_FRAC } from './soulbind.ts';

// nametagData.ts: what floats over a creature's head. A common hostile shows a bar once it is hurt, and no name: the one aimed at is named at the top of
// the screen (ui/TargetFrame.tsx), and a pack that all wear theirs hides the fight. One of rank or of a mission wears both; people and livestock their name.
const HOSTILE_RANGE = 30;
const NPC_RANGE = 24;

/** What the tag shows; no more than `visible` where there is nobody. */
interface Tag { visible: boolean; text?: string; showBar?: boolean; color?: string; hpFrac?: number }

/** `name` is what it is called in the player's language, `binding` whether the player has learned to bind. */
export function nametagFor(entity: Mob | Ally | null | undefined, dist: number, name = '', binding = true): Tag {
  if (!entity) return { visible: false };
  const cfg = MOB_TYPES[entity.type];
  const isPassive = entity.passive ?? cfg?.passive;
  const range = isPassive ? NPC_RANGE : HOSTILE_RANGE;
  const visible = dist <= range;
  const baseName = name || entity.npcName || cfg?.displayName || (entity.type ? entity.type.charAt(0).toUpperCase() + entity.type.slice(1) : 'Unknown');
  // Someone to talk to wears a sign before the name.
  const text = entity.glyph ? `${entity.glyph}  ${baseName}` : baseName;
  if (entity.isAlly || entity.isCompanion) return { visible, text, showBar: false, color: '#3DFFB0', hpFrac: 1 };
  if (isPassive) return { visible, text, showBar: false, color: '#E8E0C8', hpFrac: 1 };
  const hpFrac = Math.max(0, Math.min(1, (entity.health || 0) / (entity.maxHealth || 1)));
  // Jade marks what the snare would take: weak enough, and one that can be bound at all.
  const color = binding && hpFrac <= SNARE_HP_FRAC && canBind(entity as Mob) ? '#3DFFB0' : hpFrac > 0.5 ? '#F2F2F2' : '#F5D76E';
  const known = !canBind(entity as Mob);
  return { visible: visible && (known || hpFrac < 1), text: known ? text : '', showBar: true, color, hpFrac };
}
