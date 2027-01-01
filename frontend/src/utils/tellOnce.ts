// tellOnce.ts: a thing that a player is told once and then knows, in every world of theirs.
export function tellOnce(key: string): boolean {
  try {
    if (localStorage.getItem(key)) return false;
    localStorage.setItem(key, '1');
    return true;
  } catch { return false; } // storage blocked: better never than every time
}
