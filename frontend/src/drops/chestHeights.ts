// chestHeights.ts: a chest waits in the air until the ground under it is in, and then stands on it.
/** The chests with each one that waited set on the ground, or the same array when none was: a new one would redraw whoever shows them. */
export function resolveChestHeights<C extends { resolved?: boolean; position: readonly number[] }>(chests: C[], getLevel: (x: number, z: number) => number | null): C[] {
  let settled = false;
  const next = chests.map((chest) => {
    if (chest.resolved) return chest;
    const [x, , z] = chest.position, h = getLevel(x, z);
    if (!(h! > 0)) return chest;
    settled = true;
    return { ...chest, position: [x, h! + 1, z], resolved: true };
  });
  return settled ? next : chests;
}
