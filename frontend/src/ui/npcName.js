// The short name a hub villager goes by in the player's language ("Mara", for Mara the Smith), by role; a villager with no
// role of their own goes by the name they carry.
const ROLES = new Set(['guide', 'smith', 'healer', 'merchant']);

export const npcName = (t, role, name) => (ROLES.has(role) ? t(`npc.${role}`) : String(name || t('compass.villager')).split(' the ')[0]);
