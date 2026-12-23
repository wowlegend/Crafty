/**
 * PURE. The effect of class `Effect` in the passes the composer runs NOW, or null. Found every frame (a handful of passes),
 * never kept: a chain that is rebuilt leaves a kept effect driven and undrawn.
 */
export function liveEffect<E>(composer: { passes?: readonly object[] } | null | undefined, Effect: new (...args: never[]) => E): E | null {
  for (const pass of composer?.passes ?? []) {
    const effects = (pass as { effects?: unknown } | null)?.effects; // an EffectPass keeps its list to itself
    if (!Array.isArray(effects)) continue;
    for (const e of effects) if (e instanceof Effect) return e;
  }
  return null;
}
