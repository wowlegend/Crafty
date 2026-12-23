// impactGrammar.ts: chunks of matter thrown up where something heavy lands, falling back to the ground (systems/MobHazardSystem.tsx). PURE: no
// React, no three, no store, no Math.random.

/** Debris falls under this, in m/s², harder than the sparks' 14: matter, not embers. */
export const DEBRIS_GRAVITY = 20;

type Range = readonly [from: number, to: number];
/** What is thrown up: how many, the colours to choose from, edge lengths in m, launch speeds in m/s, life in ms. */
export interface Debris { readonly count: number; readonly colors: readonly string[]; readonly size: Range; readonly speed: Range; readonly ms: number }

/**
 * The launch of `spec.count` debris from a seeded stream `rnd` (makeSeededRandom; never Math.random, so a capture
 * frame and a replay throw the same cubes): each an upward cone, its edge length, spin rates, colour index and life.
 */
export interface Launch { vx: number; vy: number; vz: number; size: number; spinX: number; spinY: number; color: number; ms: number }
export function debrisLaunch(rnd: () => number, spec: Debris) {
  const out: Launch[] = [];
  for (let i = 0; i < spec.count; i++) {
    const a = ((i + rnd() * 0.8) / spec.count) * Math.PI * 2;
    const speed = spec.speed[0] + rnd() * (spec.speed[1] - spec.speed[0]);
    const up = 0.55 + rnd() * 0.35;
    const flat = Math.sqrt(1 - up * up);
    out.push({
      vx: Math.cos(a) * flat * speed, vy: up * speed, vz: Math.sin(a) * flat * speed,
      size: spec.size[0] + rnd() * (spec.size[1] - spec.size[0]),
      spinX: (rnd() - 0.5) * 14, spinY: (rnd() - 0.5) * 14,
      color: Math.floor(rnd() * spec.colors.length) % spec.colors.length,
      ms: spec.ms * (0.8 + rnd() * 0.4),
    });
  }
  return out;
}

/**
 * One debris cube at `t` seconds of its flight from (x0, y0, z0) with launch `d`, resting on `floorY` once it lands
 * (no bounce: chunky matter thuds), and shrinking away over the last 30 % of its `life` seconds. Fills `out`
 * ({ x, y, z, rx, ry, scale }) and returns it.
 */
export function debrisPose(d: Launch, x0: number, y0: number, z0: number, floorY: number, t: number, life: number, out: { x: number; y: number; z: number; rx: number; ry: number; scale: number }) {
  const g = DEBRIS_GRAVITY;
  const rest = floorY + d.size / 2;
  // When it reaches the floor on the way down: y0 + vy t - g t^2 / 2 = rest.
  const disc = d.vy * d.vy + 2 * g * (y0 - rest);
  const land = disc >= 0 ? (d.vy + Math.sqrt(disc)) / g : Infinity;
  const tf = Math.min(t, land);
  out.x = x0 + d.vx * tf;
  out.z = z0 + d.vz * tf;
  out.y = t >= land ? rest : y0 + d.vy * tf - 0.5 * g * tf * tf;
  out.rx = d.spinX * tf;
  out.ry = d.spinY * tf;
  const k = life > 0 ? t / life : 1;
  out.scale = k >= 1 ? 0 : (k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3) * d.size;
  return out;
}
