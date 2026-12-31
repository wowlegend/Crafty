import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  Fn, If, acos, uniform, varying, vec2, vec3, vec4, float, floor, fract, sin, cos, dot, max, min, pow, mix, smoothstep, length, exp, abs,
  normalize, cross, clamp, sqrt, sign, select, step, dFdx, dFdy, positionLocal, modelViewProjection,
} from 'three/tsl';
import * as THREE from 'three';
import { eclipsedSun, sunWhole } from './eclipse.ts';
import { starfall } from './starfall.ts';
import { nearMoon, withNearMoon } from './nearMoon.ts';
import { aurora, auroraNow } from './aurora.ts';
import { billowNode } from './cloudFieldNode.ts';
import { cloudMap } from './cloudMapNode.ts';
import { lawLook } from './lawLook.ts';
import { faceFromBelow } from './seaOver.ts';
import { makeSkyPalette, type SkyPalette } from './skyPalette.ts';
import { MOON_NOON } from './keyLight.ts';
import { skyInDark } from './theDark.ts';
import type { Float, Tint, Vec2, Vec3, Vec4 } from '../types/nodes.ts';

// THE SKY: the hour's colours, the sun, the night (stars, the Milky Way, the moon, a rare
// aurora, the blood moon), and over them the clouds of cloudMapNode.js, lit by the hour. Everything here is worked out per
// pixel from the view direction; by day it costs two texture reads.

/**
 * THE BLOOD MOON, in the numbers it is painted by. Colours are
 * linear light. `sinR` is the disc's radius, 8 degrees, two and three quarter times the pale moon's. The face runs from
 * `hot` at its upper left to `deep` at its lower right, as an eclipsed moon's does, with darker seas, and only its hot
 * edge clears the bloom's threshold: a disc that bloomed all over would be a lamp with no face. `ember` is the light
 * along the horizon, strongest under the moon, and `halo` the glow round it.
 */
export const BLOOD_MOON = {
  sinR: Math.sin((8 * Math.PI) / 180),
  hot: [1.4, 0.14, 0.08],
  deep: [0.5, 0.022, 0.03],
  sea: [0.24, 0.16, 0.4], // a sea's share of the light round it: darker, and colder
  ember: [0.52, 0.045, 0.02],
  halo: [0.7, 0.045, 0.04],
  clear: 0.7, // how much of the cloud in front of it is held back
} as const;

/** Half the sun's and the moon's width in the sky, radians: far larger than life, as a painter draws them. */
const SUN_R = 0.026;
const MOON_R = 0.052;
/** The pole the stars turn about, and the plane the Milky Way lies in. */
const POLE = new THREE.Vector3(0.18, 0.62, -0.76).normalize();
const GALAXY = new THREE.Vector3(0.78, 0.32, 0.54).normalize();

const hash31 = (p: Vec2) => {
  const a = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973))).toVar();
  a.addAssign(dot(a, a.yzx.add(33.33)));
  return fract(a.xxy.add(a.yzz).mul(a.zyx));
};
const toSquare = (d: Vec3) => {
  const p = d.xz.div(abs(d.x).add(abs(d.y)).add(abs(d.z)));
  const folded = vec2(1).sub(abs(p.yx)).mul(vec2(select(p.x.greaterThanEqual(0), 1, -1), select(p.y.greaterThanEqual(0), 1, -1)));
  return select(d.y.greaterThanEqual(0), p, folded);
};
const fromSquare = (p: Vec2) => {
  const y = float(1).sub(abs(p.x)).sub(abs(p.y));
  const t = clamp(y.negate(), 0, 1);
  return normalize(vec3(p.x.sub(sign(p.x).mul(t)), y, p.y.sub(sign(p.y).mul(t))));
};

/** One layer of stars: a grid laid over the sky, at most one star a cell, each its own brightness, colour and twinkle. */
const starLayer = Fn(([d, cells, share, size, gain, px, time]: [Vec3, Float, Float, Float, Float, Float, Float]) => {
  const g = toSquare(d).mul(cells);
  const cell = floor(g);
  const h = hash31(cell.add(cells.mul(1.7)));
  const k = hash31(cell.add(cells.mul(3.1)).add(41));
  const at = fromSquare(cell.add(h.xy.mul(0.6).add(0.2)).div(cells));
  const bright = pow(k.x, 5).mul(0.95).add(0.07);
  // A star is never smaller than a pixel, or it would flicker as the view moves; its light is kept.
  const r = size.mul(bright.mul(0.7).add(0.6));
  const drawn = max(r, px.mul(0.8));
  const off = length(d.sub(at)).div(drawn);
  const twinkle = sin(time.mul(k.y.mul(3).add(1.2)).add(k.z.mul(40))).mul(0.32).add(0.82);
  const light = exp(off.mul(off).negate()).mul(bright).mul(r.div(drawn).mul(r.div(drawn))).mul(twinkle).mul(gain);
  const hue = mix(vec3(0.62, 0.76, 1.15), vec3(1.2, 0.86, 0.6), smoothstep(0.35, 1, k.z));
  return select(h.z.lessThan(share), hue.mul(light), vec3(0));
});

const palette = Object.fromEntries(Object.entries(makeSkyPalette()).map(([k, c]) => [k, uniform(c)])) as unknown as Record<keyof SkyPalette, Tint>;
/** The dome's uniforms, one set for the page: Atmosphere.tsx writes the hour's each frame, and the sky driver (render/skyDriver.ts) the rest. */
export const skyUniforms = {
  topColor: uniform(new THREE.Color('#2E4A7A')) as unknown as Tint,
  midColor: uniform(new THREE.Color('#6FB7C9')) as unknown as Tint,
  horizonColor: uniform(new THREE.Color('#FFD9A0')) as unknown as Tint,
  sunDir: uniform(new THREE.Vector3(0.3, 0.6, 0.3)),
  uStar: uniform(0),
  uMoonDir: uniform(new THREE.Vector3(...MOON_NOON).normalize()),
  uTime: uniform(0),
  uBlood: uniform(0),
  ...palette,
  lightDir: uniform(new THREE.Vector3(0.3, 0.6, 0.3)), // what lights the clouds: the sun, then the moon
  sunFace: uniform(new THREE.Color(1, 1, 1)) as unknown as Tint,
  starTurn: uniform(0),
  moonPhase: uniform(0.4),
  meteorFrom: uniform(new THREE.Vector3(0, 1, 0)),
  meteorTo: uniform(new THREE.Vector3(1, 1, 0)),
  meteor: uniform(new THREE.Vector2(0, 0)), // how far along, how bright
  strike: uniform(new THREE.Vector4(0, 1, 0, 0)), // where lightning is, and how bright
  sheet: uniform(new THREE.Vector4(0, 1, 0, 0)),
  gap: uniform(new THREE.Vector4(1, 0, 0, 0)), // the level way to where a storm ends, how much light comes in there (stormBreak.ts), and how closed the sky is
  gapColor: uniform(new THREE.Color(1, 1, 1)) as unknown as Tint,
  fogged: uniform(0), // how thick a fog lies (skyWeather.ts)
  ring: uniform(0), // the ring that ice in the air draws round the sun (lawSky.ts)
};

/** The band low in the sky that a view direction meets, warmer on the sun's side: 1 toward the sun, 0 away. */
const sunward = (dir: Vec3) => {
  const flat = (v: Vec3) => normalize(v.xz.add(vec2(1e-5, 0)));
  const sun = normalize(skyUniforms.sunDir);
  const around = dot(flat(dir), flat(sun)).mul(0.5).add(0.5);
  return smoothstep(0.35, 1, around).mul(float(1).sub(smoothstep(0.3, 0.75, sun.y).mul(0.7)));
};
/** How much of the clear band where a storm ends is seen along `dir`. */
export const throughGap = (dir: Vec3) => {
  const side = dot(normalize(dir.xz.add(vec2(1e-5, 0))), skyUniforms.gap.xy).mul(0.5).add(0.5);
  return smoothstep(0.45, 0.97, side).mul(skyUniforms.gap.z);
};
/** `col` of the sky along `dir` with that band in it: gold on the land, and higher up the pale green of clear sky after rain. */
const broken = (col: Vec3, dir: Vec3) => {
  const h = dir.y;
  return mix(col, skyUniforms.gapColor.mul(mix(vec3(1.18, 1.08, 0.94), vec3(0.62, 0.86, 0.94), smoothstep(0.03, 0.2, h))), throughGap(dir).mul(float(1).sub(smoothstep(0.16, 0.42, h))));
};
/** The colour of the air at the horizon along a view direction: what the farthest land should fade to, so that a ridge
 *  under a sunset glows as the sky behind it does. No texture read. */
export const horizonAirNode = (dir: Vec3) => mix(mix(skyUniforms.horizonColor, skyUniforms.near0, sunward(dir).mul(0.85)), skyUniforms.gapColor, throughGap(dir).mul(0.8));

/** The hour's own colours in the direction `dir`, no sun, no stars, no cloud: the sun's side and the far side each have
 *  their own bands low down, and overhead they meet. What the sky is as a light too (render/skyLightNode.ts). */
export const skyGradientNode = Fn(([dir]: [Vec3]) => {
  const u = skyUniforms;
  const h = dir.y;
  const near = sunward(dir).toVar();
  const col = mix(horizonAirNode(dir), mix(u.far1, u.near1, near), smoothstep(0, 0.12, h)).toVar();
  col.assign(mix(col, mix(u.far2, u.near2, near), smoothstep(0.07, 0.3, h)));
  col.assign(mix(col, u.midColor, smoothstep(0.2, 0.52, h)));
  return broken(mix(col, u.topColor, smoothstep(0.34, 0.95, h)), dir);
});

const speck = (p: Vec2) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));
const smoothNoise = (p: Vec2) => {
  const i = floor(p), q = fract(p);
  const w = q.mul(q).mul(q.mul(-2).add(3));
  return mix(mix(speck(i), speck(i.add(vec2(1, 0))), w.x), mix(speck(i.add(vec2(0, 1))), speck(i.add(vec2(1, 1))), w.x), w.y);
};
const roughNoise = (p: Vec2) => smoothNoise(p).mul(0.65).add(smoothNoise(p.mul(2.3).add(vec2(17, 9))).mul(0.35));

/** The dome's place among the solid things. */
export const SKY_LAST = 1000;
/** The sky dome's node material. */
export function createSkyDomeNodeMaterial() {
  const u = skyUniforms;
  const vDir = varying(normalize(positionLocal), 'vDir');

  const sky = Fn(() => {
    const dir = normalize(vDir).toVar();
    const px = length(dFdx(dir)).max(length(dFdy(dir))).toVar();
    const h = dir.y;
    const sun = normalize(u.sunDir);
    const s = max(dot(dir, sun), 0).toVar();

    // THE HOUR.
    const near = sunward(dir).toVar();
    const b0 = horizonAirNode(dir);
    const air = broken(mix(b0, mix(u.far1, u.near1, near), smoothstep(0, 0.12, h)), dir).toVar(); // what far cloud fades to
    // Under the horizon the dome is the colour the farthest land fades to along the same line, so no seam shows past its edge.
    // Looking well down it is land seen through that air: where ground is still on its way, its place is green and not a
    // white hole.
    const down = mix(b0, vec3(dot(b0, vec3(0.2126, 0.7152, 0.0722))).mul(vec3(0.2, 0.34, 0.13)).mul(smoothstep(-0.05, 0.3, sun.y).mul(0.7).add(0.3)), smoothstep(0.05, 0.3, h.negate()).mul(0.8));
    const col = mix(down, skyGradientNode(dir), smoothstep(-0.012, 0.012, h)).toVar();

    // The sun: a wide warmth, a halo, and the disc.
    const glare = u.halo.mul(pow(s, 5).mul(0.2).add(pow(s, 28).mul(0.5)).add(pow(s, 260).mul(0.7))).toVar();
    col.addAssign(glare);
    If(u.ring.greaterThan(0.004), () => {
      // Ice in the air bends it by 22 degrees: a ring, red inside and blue out; a second sun to each side of it, as high as it is, with a tail; and a bar of light that joins them.
      const away = acos(min(s, 1)).toVar(), at = away.sub(0.386).toVar(), level = h.sub(sun.y).toVar(), up = smoothstep(-0.01, 0.05, h);
      const band = vec3(exp(at.add(0.007).div(0.011).mul(at.add(0.007).div(0.011)).negate()), exp(at.div(0.013).mul(at.div(0.013)).negate()), exp(at.sub(0.01).div(0.018).mul(at.sub(0.01).div(0.018)).negate()));
      const beside = exp(level.div(0.022).mul(level.div(0.022)).negate()).mul(smoothstep(0.36, 0.39, away)).mul(exp(max(at, 0).mul(-9)));
      const bar = exp(level.div(0.007).mul(level.div(0.007)).negate()).mul(smoothstep(0.9, 0.3, away)).mul(0.22);
      col.addAssign(u.sunlit.mul(band.mul(0.3).add(mix(vec3(1.25, 0.72, 0.42), vec3(0.8, 0.95, 1.15), smoothstep(0, 0.05, at)).mul(beside).mul(1.15)).add(bar)).mul(u.ring).mul(up));
      col.assign(mix(col, col.mul(0.94), smoothstep(0.38, 0.3, away).mul(u.ring).mul(smoothstep(0.05, 0.12, away)))); // and within it the sky is a little darker
    });
    const disc = float(1).sub(u.gap.w).max(0).mul(sunWhole).mul(lawLook.deep.oneMinus()).mul(smoothstep(Math.cos(SUN_R * 1.06), Math.cos(SUN_R * 0.9), s)).mul(smoothstep(-0.012, 0.004, h));
    col.assign(mix(col, u.sunFace, disc));

    If(u.uStar.greaterThan(0.004), () => {
      const bare = col.toVar();
      // The night turns about the pole, so the stars rise and set.
      const c = cos(u.starTurn);
      const n = sin(u.starTurn);
      const pole = vec3(...POLE.toArray());
      const d = dir.mul(c).add(cross(pole, dir).mul(n)).add(pole.mul(dot(pole, dir)).mul(float(1).sub(c))).toVar();
      const up = smoothstep(0, 0.22, h).mul(u.uStar).toVar();
      const g = vec3(...GALAXY.toArray());
      const cloudy = billowNode(d.mul(0.55).add(0.3)).toVar();
      const fine = billowNode(d.mul(1.7).add(0.61));
      const across = dot(d, g).add(cloudy.x.sub(0.6).mul(0.22)).toVar();
      const band = exp(across.div(0.2).mul(across.div(0.2)).negate()).toVar();
      const lane = exp(across.sub(0.02).div(0.055).mul(across.sub(0.02).div(0.055)).negate()).mul(smoothstep(0.45, 0.8, fine.x));
      const heart = exp(across.div(0.09).mul(across.div(0.09)).negate());
      const milk = band.mul(cloudy.x.mul(0.7).add(fine.x.mul(0.6))).mul(float(1).sub(lane.mul(0.72)));
      col.addAssign(mix(vec3(0.1, 0.19, 0.36), vec3(0.46, 0.36, 0.44), heart).mul(milk).mul(up).mul(0.42));
      const more = band.mul(0.3);
      col.addAssign(starLayer(d, float(150), more.add(0.26), float(0.0011), float(1.1), px, u.uTime).mul(up));
      col.addAssign(starLayer(d, float(61), float(0.17), float(0.0019), float(2.8), px, u.uTime).mul(up));
      col.addAssign(starLayer(d, float(23), float(0.1), float(0.003), float(5), px, u.uTime).mul(up));

      // A shooting star.
      const run = u.meteorTo.sub(u.meteorFrom);
      const along = dot(dir.sub(u.meteorFrom), run).div(dot(run, run));
      const wide = dot(dir, normalize(cross(u.meteorFrom, u.meteorTo))).div(0.0016);
      const tail = smoothstep(u.meteor.x.sub(0.42), u.meteor.x, along).mul(float(1).sub(smoothstep(u.meteor.x, u.meteor.x.add(0.012), along)));
      col.addAssign(vec3(0.8, 0.95, 1.2).mul(exp(wide.mul(wide).negate())).mul(tail.mul(tail)).mul(u.meteor.y).mul(up));

      // THE MOON: a globe with its seas, its phase, and the light it spills into the air round it.
      const moon = normalize(u.uMoonDir);
      const m = max(dot(dir, moon), 0).toVar();
      const risen = smoothstep(-0.05, 0.05, moon.y).mul(u.uStar).mul(float(1).sub(min(u.uBlood.mul(4).add(nearMoon.at.w), 1))).toVar();
      const spilt = vec3(0.42, 0.55, 0.86).mul(pow(m, 9).mul(0.07).add(pow(m, 90).mul(0.2)).add(pow(m, 900).mul(0.35))).mul(risen).toVar();
      col.addAssign(spilt);
      If(m.greaterThan(Math.cos(MOON_R * 1.08)), () => {
        const right = normalize(cross(vec3(0, 1, 0), moon));
        const top = cross(moon, right);
        const p = vec2(dot(dir, right), dot(dir, top)).div(Math.sin(MOON_R)).toVar();
        const rr = dot(p, p);
        const z = sqrt(max(float(1).sub(rr), 0));
        const ball = vec3(p, z);
        const seas = billowNode(ball.mul(0.13).add(vec3(0.13, 0.57, 0.2))).x.mul(0.65).add(billowNode(ball.mul(0.31).add(vec3(0.7, 0.1, 0.4))).x.mul(0.35));
        const pits = billowNode(ball.mul(0.4).add(vec3(0.4, 0.2, 0.7)));
        const face = mix(vec3(1.02, 1, 0.92), vec3(0.42, 0.5, 0.66), smoothstep(0.56, 0.7, seas)).mul(smoothstep(0.35, 0.9, pits.x).mul(0.2).add(0.86));
        const day = smoothstep(-0.06, 0.24, dot(ball, normalize(vec3(sin(u.moonPhase), 0.18, cos(u.moonPhase)))));
        const edge = float(1).sub(smoothstep(0.94, 1.02, sqrt(rr)));
        // It stands beyond the air and before the stars: on its dark side one sees the sky's own blue, with no star in it.
        col.assign(mix(col, bare.add(spilt.mul(0.6)).add(face.mul(day.mul(0.74).add(0.012))), edge.mul(risen)));
      });

      // Nearer than any moon: the night they all fall, and the northern lights (aurora.ts).
      col.addAssign(starfall(dir, px).mul(u.uStar));
      If(auroraNow.greaterThan(0.004).and(h.greaterThan(0.02)), () => {
        col.addAssign(aurora.node(dir).mul(auroraNow).mul(smoothstep(0.03, 0.2, h)).mul(u.uStar));
      });
    });

    col.assign(withNearMoon(col, dir, u.uStar, b0));
    const darkMoon = eclipsedSun(col, dir, sun, vec3(u.sunFace), SUN_R, float(1).sub(u.gap.w).max(0).mul(smoothstep(-0.012, 0.004, h)));

    // THE BLOOD MOON in the pale one's place (BLOOD_MOON): the ember
    // along the horizon under it, its halo, and a huge painted face with ragged seas and one crater.
    const moonClear = float(0).toVar(), moonLit = float(0).toVar();
    If(u.uBlood.greaterThan(0.001), () => {
      const hot = vec3(...BLOOD_MOON.hot), halo = vec3(...BLOOD_MOON.halo);
      const m = normalize(u.uMoonDir).toVar();
      const toward = max(dot(dir, m), 0).toVar();
      const side = dot(normalize(dir.xz.add(1e-5)), normalize(m.xz)).mul(0.5).add(0.5).max(0);
      const risen = smoothstep(-0.12, 0.06, m.y).mul(u.uBlood).toVar();
      col.addAssign(vec3(...BLOOD_MOON.ember).mul(exp(abs(h).mul(-8)).mul(pow(side, 3)).mul(u.uBlood)));
      moonLit.assign(pow(toward, 12).mul(risen));
      col.addAssign(halo.mul(moonLit.mul(0.3).add(pow(toward, 80).mul(0.55).mul(risen))));
      const right = normalize(cross(m, vec3(0, 1, 0)));
      const p = vec2(dot(dir, right), dot(dir, cross(right, m))).div(BLOOD_MOON.sinR).toVar();
      const r = length(p).add(step(0.5, toward).oneMinus().mul(9)).toVar();
      moonClear.assign(float(1).sub(smoothstep(0.9, 1.9, r)).mul(u.uBlood));
      If(r.lessThan(1.02), () => {
        const slope = clamp(dot(p, vec2(-0.55, 0.83)).mul(0.5).add(0.5), 0, 1).toVar();
        const face = mix(vec3(...BLOOD_MOON.deep), hot, slope.mul(slope)).toVar();
        const q = p.mul(1.25).add(vec2(smoothNoise(p.mul(2.2).add(3.1)), smoothNoise(p.mul(2.2).add(19.4))).mul(0.7));
        const sea = smoothstep(0.44, 0.6, roughNoise(q.mul(1.35).add(vec2(15.5, 12.5))).add(p.y.mul(0.1)));
        const crater = length(p.sub(vec2(0.16, -0.6)));
        face.mulAssign(mix(vec3(1), vec3(...BLOOD_MOON.sea), sea).mul(roughNoise(p.mul(6).add(3)).mul(0.52).add(0.74)));
        face.addAssign(hot.mul(smoothstep(0.86, 1, r).mul(slope).mul(0.5).add(exp(crater.mul(crater).mul(-45)).mul(0.35))));
        const drawn = float(1).sub(smoothstep(0.985, 1.012, r)).mul(smoothstep(-0.03, 0, h)).mul(smoothstep(0, 0.45, u.uBlood));
        col.assign(mix(col, face, drawn));
      });
    });

    // THE CLOUDS, lit by the hour: the sun on them, the sky in their shade, a bright rim where it stands behind them.
    const cloud = cloudMap.node(dir).mul(lawLook.deep.oneMinus()).toVar(); // and none in the sea
    If(cloud.w.greaterThan(0.01).and(h.greaterThan(0.2)), () => { cloud.mulAssign(cloudMap.threads(dir, cloud.w)); });
    const cover = cloud.w;
    const p = max(dot(dir, normalize(u.lightDir)), 0);
    const thin = cover.mul(float(1).sub(cover)).mul(4);
    const rim = pow(p, 8).mul(0.5).add(pow(p, 40).mul(0.4));
    // The shade is the sky's colour and the light the sun's, one giving way to the other as a painter lays them.
    const full = max(cover, 0.001);
    const haze = min(cloud.z.div(full), 1).toVar();
    const close = float(1).sub(smoothstep(0.05, 0.42, haze));
    const lit = clamp(cloud.x.div(full).mul(1.12).sub(0.03), 0, 1).toVar();
    const light = mix(u.shade.mul(cloud.y), u.sunlit.mul(cloud.y.mul(0.5).add(cover.mul(0.52))), lit).mul(pow(p, 6).mul(0.2).add(1)).add(u.sunlit.mul(thin.mul(rim).mul(close)))
      .add(u.ember.mul(cloud.y.mul(cloud.y)).mul(exp(max(h, 0).mul(-6)).mul(near.mul(0.5).add(0.5)))).toVar();
    const bolt = (b: Vec4, tight: number) => { const c = dot(dir, b.xyz); return exp(c.sub(1).mul(tight)).mul(b.w); };
    light.addAssign(vec3(0.72, 0.8, 1.15).mul(bolt(u.strike, 40).mul(0.7).add(bolt(u.strike, 4).mul(0.3)).add(bolt(u.sheet, 14).mul(0.6)))
      .mul(cloud.y.mul(cloud.y).mul(0.8).add(cover.mul(0.12))));
    light.addAssign(vec3(...BLOOD_MOON.halo).mul(moonLit.mul(0.5).mul(cover)));
    // Cloud lost in the far air glows with the sun behind it rather than hiding it.
    const seen = mix(light, air.add(glare).mul(cover), haze);
    const over = smoothstep(-0.03, 0.01, h);
    const hides = cover.mul(float(1).sub(smoothstep(0.45, 0.95, haze).mul(disc).mul(0.75))).mul(over).mul(float(1).sub(moonClear.mul(BLOOD_MOON.clear))).toVar();
    col.assign(col.mul(float(1).sub(hides)).add(seen.mul(over).mul(float(1).sub(moonClear.mul(BLOOD_MOON.clear)))));
    // So near the sun the eye is dazzled: its glare lies over the clouds round it too.
    col.addAssign(u.halo.mul(pow(s, 14).mul(0.1).add(pow(s, 90).mul(0.42)).add(pow(s, 600).mul(0.5))).mul(cover.mul(over)));
    col.mulAssign(darkMoon.mul(0.82).oneMinus());
    // In a fog one sees up through it: white along the land, thin overhead, and bright where the sun stands behind it.
    If(u.fogged.greaterThan(0.01), () => {
      const up = max(h, 0), veil = u.fogged.mul(exp(up.mul(up).mul(-7).sub(up.mul(0.9))));
      col.assign(mix(col, b0.mul(mix(float(1), float(1.12), up.mul(3).min(1))).add(u.halo.mul(pow(s, 9).mul(0.16).add(pow(s, 160).mul(0.6)))), veil));
    });
    If(lawLook.deep.greaterThan(0.01), () => { col.assign(faceFromBelow(col, dir, sun, smoothstep(-0.1, 0.25, sun.y).mul(0.94).add(0.06))); });
    return vec4(skyInDark(col, dir), 1);
  });

  const material = new MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  material.colorNode = sky();
  // As far off as the picture goes, so that what stands before it hides it: drawn after all of that (SKY_LAST), it is worked out where it is seen and nowhere else.
  const at = vec4(modelViewProjection as never);
  material.vertexNode = vec4(at.xy, at.w, at.w);
  material.name = 'sky dome';
  return Object.assign(material, { uniforms: u });
}
