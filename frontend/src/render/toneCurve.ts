// How the frame's light becomes the screen's, for the WebGPU chain (render/nodePostFx.jsx). One curve for everything.
import { Fn, vec3, float, max, mix, exp, dot, select, pow } from 'three/tsl';

/* eslint-disable @typescript-eslint/no-explicit-any -- TSL's Fn arguments have no useful type */
type N = any;

const LUMA = vec3(0.2126, 0.7152, 0.0722);
/** Below this a colour is shown exactly as it was lit: the shade keeps its light and the sky its painted colours. */
const SHOULDER = 0.6;
/** How fast light past the shoulder runs to white. */
const TO_WHITE = 0.06;
/** How far each channel bends on its own: fire runs from orange to yellow as it burns, as it does to the eye. */
const BURN = 0.45;

/**
 * Light to screen: as it is up to the shoulder, then bent over so that nothing clips, its hue kept and its colour let go
 * a little as it nears white. Picked by eye against AgX (its greens went to olive and its sky to milk), ACES (its shade
 * went black and its skin orange) and Khronos Neutral, whose toe takes away up to 0.04 of a dark colour: that is most of
 * the light there is in open shade, and it was why the shade in this game was black.
 */
export const toneCurveNode: N = Fn(([color]: [N]) => {
  const c: N = max(color, 0).toVar();
  const peak = max(c.r, max(c.g, c.b)).toVar();
  const room = 1 - SHOULDER;
  const bent = select(peak.greaterThan(SHOULDER), float(1).sub(exp(peak.sub(SHOULDER).div(-room)).mul(room)), peak).toVar();
  const held = c.mul(bent.div(max(peak, 1e-5)));
  const own = select(c.greaterThan(SHOULDER), vec3(1).sub(exp(c.sub(SHOULDER).div(-room)).mul(room)), c);
  const white = float(1).sub(float(1).div(peak.sub(bent).mul(TO_WHITE).add(1)));
  return mix(mix(held, own, BURN), vec3(bent), white);
});

/** The grade's light touch, before the curve: `saturation` about the colour's own light, `contrast` about middle grey. */
export const gradeNode: N = Fn(([color, saturation, contrast]: [N, N, N]) => {
  const grey = vec3(dot(color, LUMA));
  const c = max(mix(grey, color, float(saturation).add(1)), 0);
  return pow(c.div(0.18), vec3(float(contrast).add(1))).mul(0.18);
});
