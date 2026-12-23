// What a creature is called wherever a player reads it (its nametag, the plate over the one aimed at, a counter's title), in
// the player's language: a villager by its short name, a guardian by its own (`nameKey`, the line that holds it), any other
// by its kind.
import { npcName } from '../ui/npcName.js';

type Say = (key: string, vars?: Record<string, unknown>) => string;
type Named = { type: string; role?: string | undefined; npcName?: string | undefined; nameKey?: string | undefined };

export function entityName(t: Say, { type, role, npcName: own, nameKey }: Named): string {
  if (type === 'villager') return npcName(t, role, own);
  const key = nameKey ?? `mob.${type}.one`;
  const said = t(key);
  return said !== key ? said : own || String(type).replaceAll('_', ' ');
}
