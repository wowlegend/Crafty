// How the frame's light becomes the screen's, for the WebGPU chain (render/nodePostFx.jsx). One curve for everything.
import { Fn, clamp, vec3, float, max, mix, exp, dot, select, pow } from 'three/tsl';

/* eslint-disable @typescript-eslint/no-explicit-any -- TSL's Fn arguments have no useful type */
type N = any;

const LUMA = vec3(0.2126, 0.7152, 0.0722);
/** Below this a colour is shown exactly as it was lit: the shade keeps its light and the sky its painted colours. */
const SHOULDER = 0.6;
/** How fast light past the shoulder runs to white. */
const TO_WHITE = 0.06;
/** How far each channel bends on its own: fire runs from orange to yellow as it burns, as it does to the eye. */
const BURN = 0.7;

/**
 * Light to screen: as it is up to the shoulder, then bent over so that nothing clips, most of its hue kept and its colour
 * let go a little as it nears white. Picked by eye on one noon frame of the Hearth: AgX drew the sky and the grass as milk,
 * ACES paled the sky and the leaves but had the best fire, and Khronos Neutral kept the colours, turned fire pink and took
 * up to 0.04 off every dark colour, which is most of what open shade holds.
 */
export const toneCurveNode: N = Fn(([color]: [N]) => {
  const c: N = max(color, 0).toVar();
  const peak = max(c.r, max(c.g, c.b)).toVar();
  const room = 1 - SHOULDER;
  const bent = select(peak.greaterThan(SHOULDER), float(1).sub(exp(peak.sub(SHOULDER).div(-room)).mul(room)), peak).toVar();
  const held = c.mul(bent.div(max(peak, 1e-5)));
  const hot = c.add(vec3(0, 0.09, 0.02).mul(max(c.r.sub(1), 0))).toVar();
  const own = select(hot.greaterThan(SHOULDER), vec3(1).sub(exp(hot.sub(SHOULDER).div(-room)).mul(room)), hot);
  const white = float(1).sub(float(1).div(peak.sub(bent).mul(TO_WHITE).add(1)));
  return mix(mix(held, own, BURN), vec3(bent), white);
});

/** What the grade turns about: a night's middle grey, and by day as bright as sunlit grass, so its contrast is spent on
 *  deeper shade and not on brighter light. */
const PIVOT_NIGHT = 0.18, PIVOT_DAY = 0.42, CONTRAST_DAY = 0.45;

/**
 * The finish, before the curve: `saturation` about the colour's own light; `contrast` mostly of the light alone, so a leaf
 * keeps its hue from deep shade to full sun; then cool shade and warm light, a few hundredths of each.
 */
export const gradeNode: N = Fn(([color, saturation, contrast]: [N, N, N]) => {
  const c: N = max(mix(vec3(dot(color, LUMA)), color, float(saturation).add(1)), 0).toVar();
  const k: N = float(contrast).toVar(), day: N = clamp(k.div(CONTRAST_DAY), 0, 1);
  const pivot: N = mix(float(PIVOT_NIGHT), float(PIVOT_DAY), day.mul(day)).toVar();
  const light: N = max(dot(c, LUMA), 1e-5).toVar();
  const even = c.mul(pow(light.div(pivot), k)), each = pow(c.div(pivot), vec3(k.add(1))).mul(pivot);
  const out: N = mix(each, even, 0.8).toVar();
  return out.mul(mix(vec3(1), mix(vec3(0.93, 0.99, 1.09), vec3(1.03, 1, 0.95), clamp(light.div(0.35), 0, 1)), day));
});
