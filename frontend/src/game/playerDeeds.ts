// playerDeeds.ts — what the player at this browser is doing with their body, for whoever draws them on a friend's screen
// (net/play.js). The controller writes it (player/Player.tsx); the counts only grow, so a reader that misses a moment still
// sees that it happened. Read it transiently, never subscribe.
export const deeds = { grounded: true, /** On what stays where it is: neither the ship nor a giant's back. */ firm: false, dodging: false, swings: 0, step: 0, heavy: false, casts: 0, /** Times they were taken out of rock (player/place.ts). */ freed: 0 };

/** A swing went out: `step` of the light string, or a heavy. */
export function noteSwing(step: number, heavy: boolean) {
  deeds.swings += 1;
  deeds.step = step;
  deeds.heavy = heavy;
}
