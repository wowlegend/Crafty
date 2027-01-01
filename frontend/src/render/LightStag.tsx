// LightStag.tsx: the stag of light round the player (world/lightStag.ts), and the light it throws on the ground and the trunks about it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Object3D } from 'three';
import { CYCLE_UNITS, GAME_UNITS_PER_SECOND } from '../game/dayNight.ts';
import { worldDelta } from '../game/worldClock.ts';
import { GameMethods } from '../GameMethods.ts';
import { players, type Player } from '../net/players.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { shown } from '../utils/turns.ts';
import { inTheDark } from '../world/caves/eyeLight.ts';
import { getClimateSeed, surfaceBlockAt } from '../world/climate.ts';
import { BACK_M, BURSTS_S, CELL, GATHERS_S, GONE_S, GREAT, lateEnough, Round, SEEN, shyOf, stagIn } from '../world/lightStag.ts';
import { STRIDE } from './herdMaterial.ts';
import { makeLightRequest, registerPooledLight } from './lightPool.tsx';
import { LIGHTS, makeLightStag } from './lightStagLook.ts';

const MANY = { low: 620, med: 900, high: LIGHTS } as const, GLOW = 48;
const landAt = (x: number, z: number) => surfaceBlockAt(Math.floor(x), Math.floor(z));
const heightAt = (x: number, z: number) => useGameStore.getState().getMobGroundLevel?.(x, z) ?? landAt(x, z).groundY + 0.5;
/** `?stag` on the page's address has one walk before whoever is there, at any hour. */
const forced = () => typeof location !== 'undefined' && /[?&]stag\b/.test(location.search ?? '');

/** The one that is here now, for a film's director. */
export const lightStag: { x: number; z: number; apart: number; here: boolean } = { x: 0, z: 0, apart: 0, here: false };

function makeStag() {
  const look = makeLightStag(), glow = makeLightRequest(), cells = new Map<string, Round | null>(), was = new Map<Player['id'], { x: number; z: number; speed: number }>();
  glow.anchor = new Object3D(); glow.color.set('#ffb055'); glow.distance = 15; glow.decay = 1.6;
  let round: Round | null = null, looks = 9, seed: unknown, y = NaN, pitch = 0, head = 0, burst = -1;
  look.group.visible = false;
  const leave = () => { round = null; was.clear(); y = NaN; burst = -1; look.group.visible = lightStag.here = false; glow.intensity = 0; };
  return {
    look, glow,
    step(delta: number) {
      const st = useGameStore.getState(), p = st.playerPosition, here = getClimateSeed(), day = Math.floor(st.gameTime / CYCLE_UNITS), always = forced(), share = st.gameTime / CYCLE_UNITS - day;
      const late = always ? 1 : lateEnough(share);
      if (seed !== here) { seed = here; cells.clear(); leave(); }
      if (!p || !(late > 0) || inTheDark() > 0.5 || GameMethods.mission?.apart()) { if (round) leave(); return; }
      if ((looks += delta) > 0.8) {
        looks = 0;
        const cx = Math.floor(p.x / CELL), cz = Math.floor(p.z / CELL), n = Number(here) || 0;
        let near = SEEN, best: Round | null = null;
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
          const key = `${cx + i}_${cz + j}_${day}`;
          if (!cells.has(key)) { cells.set(key, stagIn(cx + i, cz + j, n, day, landAt)); if (cells.size > 60) cells.delete(cells.keys().next().value!); }
          const r = cells.get(key), d = r ? Math.hypot(r.x - p.x, r.z - p.z) : SEEN;
          if (r && d < near) { near = d; best = r; }
        }
        if (always && (!round || Math.hypot(round.x - p.x, round.z - p.z) > SEEN)) best = new Round(`asked ${p.x}`, p.x + 24, p.z + 24, (k) => (k * 0.37) % 1);
        else if (always) best = round;
        if (best?.key !== round?.key) { leave(); round = best; }
      }
      if (!round) return;
      const s = round.when((share - 0.6) * CYCLE_UNITS / GAME_UNITS_PER_SECOND + 40), size = GREAT;
      // Who comes too near too fast.
      let close = Infinity;
      for (const { id, x, z } of players()) {
        const f = was.get(id) ?? { x, z, speed: 0 };
        const went = Math.hypot(x - f.x, z - f.z);
        if (delta > 0 && went < 4) f.speed += (Math.min(30, went / delta) - f.speed) * Math.min(1, delta * 6); // further in one picture is a waking or a portal, not a run
        f.x = x; f.z = z; was.set(id, f);
        const d = Math.hypot(x - s.x, z - s.z);
        close = Math.min(close, d);
        if (burst < 0 && d < shyOf(f.speed)) burst = 0;
      }
      if (burst >= 0) {
        // It stays away while anybody is there, and then it all runs back the way it went.
        if (burst < BURSTS_S + GONE_S || close > BACK_M) burst += delta;
        if (burst > BURSTS_S + GONE_S + GATHERS_S) burst = -1;
      }
      const back = burst - BURSTS_S - GONE_S, apart = burst < 0 ? 0 : back > 0 ? 1.25 * (1 - back / GATHERS_S) ** 2 : Math.min(1.25, burst / BURSTS_S * 1.25);
      const floor = heightAt(s.x, s.z), [fx, fz] = [Math.sin(s.yaw), Math.cos(s.yaw)], tilt = Math.atan2(heightAt(s.x + fx, s.z + fz) - heightAt(s.x - fx, s.z - fz), 2);
      const soon = Number.isNaN(y) ? 1 : Math.min(1, delta * 3.5);
      y = Number.isNaN(y) ? floor : y + (floor - y) * soon;
      pitch += (Math.max(-0.4, Math.min(0.4, tilt)) - pitch) * soon;
      // Where it stands it lifts its head and looks to whoever is near.
      const to = ((Math.atan2(p.x - s.x, p.z - s.z) - s.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      head += ((close < 34 && s.walks < 0.5 ? Math.max(-1.1, Math.min(1.1, to)) : Math.sin(s.gone * 0.2) * 0.2) - head) * Math.min(1, delta * 1.6);
      look.group.position.set(s.x, y, s.z); look.place.copy(look.group.position);
      look.at.set(0, 0, 0, s.yaw);
      look.gait.set((s.gone / (STRIDE.walk * size)) % 4096, s.walks - 1, 0, 0.37);
      look.lie.set(pitch, 0, head, size);
      look.apart.value = apart; look.walks.value = s.walks;
      const far = Math.hypot(s.x - p.x, s.z - p.z), there = late * Math.min(1, Math.max(0, (SEEN + 60 - far) / 40));
      look.bright.value = there * 1.8;
      look.count(MANY[st.qualityTier as keyof typeof MANY] ?? MANY.med);
      look.group.visible = there > 0.01 && apart < 1.24;
      glow.anchor!.position.set(s.x + fx * 0.4, y + 1.5 * size, s.z + fz * 0.4); glow.anchor!.updateMatrixWorld();
      glow.intensity = look.group.visible ? GLOW * there * Math.max(0, 1 - apart) : 0;
      Object.assign(lightStag, { x: s.x, z: s.z, apart, here: look.group.visible });
    },
    dispose() { leave(); look.dispose(); },
  };
}

/** It comes once the first picture of the world is there. */
export function LightStag() {
  const [ready, setReady] = useState(false), stag = useMemo(() => (ready ? makeStag() : null), [ready]), gone = useRef(false);
  useEffect(() => { gone.current = false; void shown().then(() => { if (!gone.current) setReady(true); }); return () => { gone.current = true; }; }, []);
  useEffect(() => { if (!stag) return; const off = registerPooledLight(stag.glow); return () => { off(); stag.dispose(); }; }, [stag]);
  useFrame((_, delta) => stag?.step(Math.min(worldDelta(delta), 0.1)));
  return stag && <primitive object={stag.look.group} />;
}
