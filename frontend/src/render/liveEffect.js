/**
 * PURE. The effect of class `Effect` in the passes the composer runs NOW, or null. Found every frame (a handful of passes),
 * never kept: a chain that is rebuilt leaves a kept effect driven and undrawn.
 */
export function liveEffect(composer, Effect) {
  for (const pass of composer?.passes ?? []) {
    if (!Array.isArray(pass?.effects)) continue;
    for (const e of pass.effects) if (e instanceof Effect) return e;
  }
  return null;
}
