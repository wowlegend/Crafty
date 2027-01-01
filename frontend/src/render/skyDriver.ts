import { aurora, auroraNow } from './aurora.ts';
import * as THREE from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { eclipseBands } from './eclipse.ts';
import { lawPalette } from './lawSky.ts';
import { cloudMap, type CloudState } from './cloudMapNode.ts';
import { advanceClouds, cloudLive } from './cloudShape.ts';
import { sampleSkyPalette, type SkyPalette } from './skyPalette.ts';
import type { skyUniforms } from './skyDomeNodeMaterial.ts';
import type { SkyFrame } from './mood.ts';
import type { Tier } from './tierGovernor.ts';
import { solarPhase } from './colourScript.ts';
import { countryNow, hazed, litBy, shownAt } from './countryAir.ts';
import { skyWeather, strikeNow } from './skyWeather.ts';
import { noSky } from './country.ts';
import { makeBreak, MOON_TAKES, stormBreak } from './stormBreak.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { LAIR_SITE } from '../world/heightAt.ts';
import { lawHere } from '../world/climate.ts';

// skyDriver.ts: what the sky does each frame: it moves the clouds, gives the dome its colours for the hour and the weather, turns the
// stars, looses a shooting star now and then, and has the cloud map draw its next columns. The game (SkyLife.tsx) and the workbench page
// both run this one class.

type SkyUniforms = typeof skyUniforms;
interface Frame {
  renderer: WebGPURenderer; eye: THREE.Vector3; sky: SkyFrame; mood: number; cycle: number; day?: number; uniforms: SkyUniforms;
  tier: Tier; delta: number;
}

const smooth = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);
const LAIR = new THREE.Vector2(LAIR_SITE.x, LAIR_SITE.z);

export class SkyDriver {
  palette: SkyPalette | undefined = undefined;
  state: CloudState = {
    eye: new THREE.Vector3(), sun: new THREE.Vector3(0, 1, 0), lair: LAIR, cover: 0, deck: 0, anvil: 0, rain: 0, cirrus: 0.5, boss: 0, spin: 0, gap: 0, way: new THREE.Vector2(1, 0),
  };
  gap = makeBreak();
  lastCycle: number | null = null;
  lastEye = new THREE.Vector3(Infinity, 0, 0);
  lastLeap = -1;
  lastBoss: number | undefined = undefined;
  meteor = { at: 14, life: 0, span: 1, gain: 0 };

  /**
   * `sky` the resolved sky frame (render/mood.ts skyFrameRef.current), `mood` its danger (0..2), `cycle` the clock's
   * fraction, `day` the count of days, `uniforms` the dome's.
   */
  update({ renderer, eye, sky, mood, cycle, day = 0, uniforms: u, tier, delta }: Frame) {
    const w = skyWeather;
    const boss = Math.min(1, Math.max(0, mood - 1));
    const { s } = solarPhase(cycle);
    advanceClouds(delta);
    const st = this.state;
    st.eye.copy(eye);
    st.cover = w.cover; st.deck = Math.max(w.deck, countryNow.deck, w.snow * 0.9, w.dust * 0.6); st.anvil = w.anvil; st.rain = Math.max(w.rain, w.snow * 0.5);
    st.cirrus = w.cirrus; st.boss = boss;
    st.spin = (st.spin + delta * 0.05) % (Math.PI * 2);
    cloudLive.cover = st.cover; cloudLive.deck = st.deck; cloudLive.shade = (1 - boss) * cloudMap.rise.value;
    const gap = stormBreak(sky, w, boss, this.gap);
    st.gap = cloudLive.gap = gap.much; st.way.set(gap.x, gap.z);
    u.gap.value.set(gap.x, gap.z, gap.much, w.deck); u.gapColor.value.copy(gap.color);
    // The clouds are lit by the sun until it is well under the horizon (its light still climbs the sky), then by the moon.
    const moonlit = s < MOON_TAKES;
    st.sun.fromArray(moonlit ? sky.moonDir : sky.sunDir);

    cloudMap.setTier(tier);
    // The tools' own: play-perf.mjs prices the clouds, and local-eyes.mjs, whose frames take a second, wants a new sky whole.
    const { __craftyPasses: off, __craftySkyAtOnce: atOnce } = window as { __craftyPasses?: Set<string>; __craftySkyAtOnce?: boolean };
    // Their three programs are a fifth of what the first picture would wait for, so they are asked for once it is there.
    if (!off?.has('clouds') && (atOnce || useGameStore.getState().worldDrawn)) {
      // From a shut hall or deep in a cave nobody sees it: no more of it is drawn, and all that changed meanwhile is one jump once it is seen again.
      if (cloudMap.new && noSky()) cloudMap.show(st);
      else {
        const turned = this.lastCycle === null ? 1 : Math.abs(cycle - this.lastCycle);
        const jump = Math.min(turned, 1 - turned) > 0.02 || this.lastEye.distanceTo(eye) > 400 || this.lastLeap !== w.leaps
          || Math.abs(boss - (this.lastBoss ?? boss)) > 0.2;
        this.lastCycle = cycle; this.lastEye.copy(eye); this.lastLeap = w.leaps; this.lastBoss = boss;
        cloudMap.update(renderer, st, jump, !!atOnce && (jump || cloudMap.fresh));
      }
    }
    // Ready before anybody looks they are simply there; later than that they gather.
    cloudMap.rise.value = !cloudMap.new ? 0 : atOnce || !useGameStore.getState().worldDrawn ? 1 : Math.min(1, cloudMap.rise.value + delta / 1.5);

    // The colours.
    const grey = Math.min(1, Math.max(w.deck * 0.85, w.storm));
    const p = (this.palette = sampleSkyPalette(cycle, { exposure: sky.exposure, grey, boss, blood: sky.blood * (1 - boss) }, this.palette));
    for (const k in p) u[k as keyof SkyPalette].value.copy(p[k as keyof SkyPalette]);
    const here = shownAt(sky.daylight, sky.blood) * (1 - boss) * (1 - grey * 0.6);
    for (const k of ['near0', 'near1', 'far1'] as const) hazed(u[k].value, here);
    for (const k of ['near2', 'far2'] as const) hazed(u[k].value, here * countryNow.sky);
    litBy(u.sunlit.value, countryNow.light, here * 0.6);
    const dark = Math.max(w.storm - 0.1, 0) * (1 - boss);
    u.sunlit.value.multiplyScalar(1 - dark * 0.55);
    u.shade.value.multiplyScalar(1 - dark * 0.52);
    u.sunlit.value.lerp(gap.color, gap.much * 0.85).multiplyScalar(1 - gap.much * 0.22);
    // What of it lies in the shade is slate, over against the gold.
    u.shade.value.multiply(_c.setRGB(1 - 0.3 * gap.much, 1 - 0.1 * gap.much, 1 + 0.08 * gap.much));
    if (w.dust > 0.01) for (const k of ['near0', 'near1', 'near2', 'far1', 'far2', 'sunlit', 'shade'] as const) u[k].value.lerp(sky.skyHorizon, w.dust * 0.85);
    u.fogged.value = Math.min(1, w.fog) * (1 - boss) * (1 - w.storm * 0.6);
    if (w.fog > 0.01) for (const k of ['near0', 'near1', 'far1'] as const) u[k].value.lerp(sky.skyHorizon, w.fog * 0.6);
    lawPalette(u, sky.daylight);
    u.halo.value.multiplyScalar(1 - 0.8 * grey);
    eclipseBands(u);
    u.lightDir.value.copy(st.sun);
    u.sunFace.value.copy(sky.sunColor).lerp(WHITE, smooth(0.05, 0.5, s) * 0.6).multiplyScalar(4.2 * (1 - boss));

    // The night.
    u.starTurn.value = cycle * Math.PI * 0.5; // a quarter turn a night: any faster and the stars are seen to crawl
    u.moonPhase.value = MOON_AGE[day % MOON_AGE.length];
    const great = day % 3 === 0, lights = lawHere() === 'night' ? 0.8 * (1 - smooth(-0.12, 0.02, s)) : Math.max(w.cold * (great ? 1 : 0.65), great ? 0.5 : 0) * (1 - smooth(-0.5, -0.2, s));
    auroraNow.value = lights * (1 - grey) * (1 - boss) * (1 - sky.blood);
    if (!noSky()) aurora.update(renderer, tier, u.uTime.value, !!atOnce);
    // Lightning lights the cloud it came from.
    const k = strikeNow;
    const reach = Math.hypot(k.x - eye.x, k.z - eye.z) || 1;
    _v.set((k.x - eye.x) / reach, 0.4, (k.z - eye.z) / reach).normalize();
    u.strike.value.set(_v.x, _v.y, _v.z, k.flash);
    _v.set(k.sheet.x, k.sheet.y, k.sheet.z).normalize();
    u.sheet.value.set(_v.x, _v.y, _v.z, k.sheet.flash);
    this.shoot(u, delta, s < -0.2);
  }

  shoot(u: SkyUniforms, delta: number, on: boolean) {
    const m = this.meteor;
    if (!on) { u.meteor.value.set(0, 0); m.life = 0; return; }
    if (m.life <= 0) {
      m.at -= delta;
      u.meteor.value.set(0, 0);
      if (m.at > 0) return;
      const a = Math.random() * Math.PI * 2;
      const from = u.meteorFrom.value.set(Math.cos(a), 0.55 + Math.random() * 0.6, Math.sin(a)).normalize();
      const turn = a + (Math.random() - 0.5) * 1.4;
      u.meteorTo.value.set(from.x + Math.cos(turn) * 0.4, from.y - 0.22, from.z + Math.sin(turn) * 0.4).normalize();
      m.span = 0.55 + Math.random() * 0.6;
      m.life = m.span;
      m.gain = 2 + Math.random() * 5;
      m.at = 9 + Math.random() * 32;
    }
    m.life -= delta;
    const t = 1 - Math.max(0, m.life) / m.span;
    u.meteor.value.set(t * 1.3, m.gain * Math.sin(Math.PI * Math.min(1, t)));
  }
}

const _v = new THREE.Vector3(), _c = new THREE.Color();
const WHITE = new THREE.Color(1, 1, 1);
/** The moon's age by the day, as the angle its light comes round from: the first nights near full, then a crescent. */
const MOON_AGE = [0.35, 0.1, -0.35, -0.8, -1.35, -1.9, 1.95, 1.4, 0.85] as const;
