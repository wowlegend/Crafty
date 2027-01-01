// Feast.tsx: the village's fireworks and paper lanterns on the nights that are a feast (world/feast.ts): which shells are up, the light they throw on the land, and
// their noise, which takes its time to come.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Object3D } from 'three';
import { useFrame } from '@react-three/fiber';
import { mayLight } from '../game/flashes.ts';
import { tonight } from '../game/bloodMoon.ts';
import { DAWN_RUSH_UNITS_PER_SECOND, GAME_UNITS_PER_SECOND } from '../game/dayNight.ts';
import { isWorldPaused, realDelta } from '../game/worldClock.ts';
import { PACE } from '../game/vigil.ts';
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { BURNS_S, GOES_OUT_S, intoNight, KINDS, noFeast, SHOW, shellsOf, stepFeast, type Feast as Kind, type Shell } from '../world/feast.ts';
import { HEARTH_Y } from '../world/homeAnchor.ts';
import { fireworks, hue, LANTERN_S, lanterns, LET_GO_S, SHELLS } from './feastLook.ts';
import { makeLightRequest, registerPooledLight } from './lightPool.tsx';
import { feastLight } from './mood.ts';
import { followSkyClock, makeSkyClock } from './skyClock.ts';

/** The day by the player's own calendar. A browser that a machine drives has a day with no feast in it, or every check of a night would be another on New Year's Eve. */
const today = () => (navigator.webdriver ? new Date(2027, 5, 1) : new Date());
/** How far off they are seen and heard, metres; how fast sound goes. */
const SEEN_M = 2600, HEARD_M = 900, SOUND_MPS = 340, VOICE_AT_M = 30;
const EACH = { low: 90, med: 160, high: 260 } as const, PAPER = { low: 150, med: 260, high: 420 } as const;
/** What bursts lights roofs, faces and grass from where it hangs, as far as this, and so much. */
const REACH_M = 340, GLARE = 105;
/** When the lanterns are let go, seconds into the night. */
const LET_GO = 22;

function make() {
  const sky = fireworks(), paper = lanterns(HEARTH_Y), glare = makeLightRequest();
  glare.anchor = new Object3D(); glare.distance = REACH_M; glare.decay = 1; glare.lightsHands = false;
  return { sky, paper, glare, all: [paper.mesh, sky.mesh] };
}

export function Feast() {
  const [kind, setKind] = useState<Kind | null>(null), clock = useMemo(makeSkyClock, []), time = useMemo(noFeast, []);
  const night = useRef<{ shells: Shell[]; of: number; told: boolean; heardTill: number }>({ shells: [], of: -1, told: false, heardTill: 0 });
  const kit = useMemo(() => (kind ? make() : null), [kind]);
  useEffect(() => { if (!kit) return; const off = registerPooledLight(kit.glare); return () => void off(); }, [kit]);
  useEffect(() => () => { if (kit) for (const m of kit.all) { m.geometry.dispose(); (m.material as { dispose(): void }).dispose(); } feastLight.much = 0; }, [kit]);
  useFrame(({ camera }, frameDelta) => {
    const st = useGameStore.getState(), delta = realDelta(frameDelta);
    const game = intoNight(followSkyClock(clock, st.gameTime, delta, st.dawnRush ? DAWN_RUSH_UNITS_PER_SECOND : GAME_UNITS_PER_SECOND));
    const { kind: now, night: which, at: into, over } = stepFeast(time, { night: tonight({ nightCount: st.nightCount, isDay: game < 0 }), into: st.vigil && game > 0 ? game / PACE.night : game, dark: !st.isDay && !st.dawnRush, today }, isWorldPaused() ? 0 : delta);
    if (now !== kind) setKind(now);
    feastLight.much *= Math.exp(-delta * 2.2);
    if (!kit || !now) return;
    kit.glare.intensity = feastLight.much > 0.01 ? feastLight.much * GLARE : 0;
    const n = night.current;
    if (n.of !== which) Object.assign(n, { shells: shellsOf(which), of: which, told: into > SHOW.from + 5, heardTill: into });
    const { x, y, z } = camera.position, seen = Math.hypot(x, z) < SEEN_M && !(st.missionHere === 'rift' && GameMethods.mission?.apart());
    kit.sky.mesh.visible = seen && into > SHOW.from && into < SHOW.until;
    kit.paper.mesh.visible = seen && into > LET_GO && into < LET_GO + LET_GO_S + LANTERN_S;
    kit.paper.count(PAPER[st.qualityTier as keyof typeof PAPER] ?? PAPER.med, delta);
    kit.paper.into.value = into - LET_GO;
    kit.paper.left.value = 1 - (over ?? 0) / GOES_OUT_S;
    // A night that is won has its last shells in the air and sends up no more; another game's night begins its noises where it stands.
    const till = over === null ? into : into - over;
    if (Math.abs(into - n.heardTill) > 3) n.heardTill = into;
    if (!n.told && into > 3) { n.told = true; st.addNotification?.(now === 'tenth' ? 'notice.feast.tenth' : now === 'lunar' ? 'notice.feast.lunar' : 'notice.feast.new', 'success'); }
    if (into < SHOW.from || into > SHOW.until + 4) return;
    kit.sky.count(EACH[st.qualityTier as keyof typeof EACH] ?? EACH.med);
    // A shell keeps its place among the slots while it is up: it is that of its number, for never are more of them up than there are slots.
    for (const s of kit.sky.slots) s.at.w = 1e3;
    n.shells.forEach((s, k) => {
      const age = into - s.at - s.climbs;
      if (age < -s.climbs || age > BURNS_S || s.at > till) return;
      const slot = kit.sky.slots[k % SHELLS]!, [a, b] = s.hues;
      slot.at.set(s.x, HEARTH_Y + s.high, s.z, age);
      slot.one.set(...hue(a), s.kind); slot.two.set(...hue(b), s.wide); slot.how.set(s.high - 1, s.turn, s.climbs, 0);
      // Its light on the land swells at once and sinks slowly, and never oftener than eyes can bear (game/flashes.ts).
      if (age > 0 && age < 0.2 && s.at + s.climbs > n.heardTill - 0.2 && !lit.has(s) && mayLight('glint')) {
        lit.add(s);
        const near = 1 - Math.min(1, Math.hypot(x - s.x, z - s.z) / 420), [r, g, bl] = hue(a);
        if (near > feastLight.much) { feastLight.much = near; kit.glare.anchor!.position.set(s.x, HEARTH_Y + s.high, s.z); kit.glare.anchor!.updateMatrixWorld(); kit.glare.color.setRGB(r, g, bl); feastLight.colour.setRGB(r * 0.8 + 0.2, g * 0.8 + 0.2, bl * 0.8 + 0.2); }
      }
    });
    // Its noises, each as long after as the way takes it.
    for (const s of n.shells) {
      const lag = Math.hypot(x - s.x, y - HEARTH_Y - s.high, z - s.z) / SOUND_MPS, due = (t: number) => t + lag > n.heardTill && t + lag <= into;
      if (lag * SOUND_MPS > HEARD_M || s.at > till) continue;
      const say = (name: 'fireworkUp' | 'fireworkBurst' | 'fireworkCrackle', high: number, rate: number) => {
        const dx = s.x - x, dy = HEARTH_Y + high - y, dz = s.z - z, d = Math.hypot(dx, dy, dz) || 1, k = VOICE_AT_M / d;
        st.playSpatialSound?.(name, [x + dx * k, y + dy * k, z + dz * k], rate, Math.max(8, VOICE_AT_M * 1.6 - d * 0.09), true);
      };
      if (due(s.at)) say('fireworkUp', 4, 1.9 / s.climbs);
      if (due(s.at + s.climbs)) say('fireworkBurst', s.high, 34 / (s.wide + 6));
      if (KINDS[s.kind] === 'crackle' && due(s.at + s.climbs + 1.5)) say('fireworkCrackle', s.high, 1);
    }
    n.heardTill = into;
  });
  return kit && <group name="feast">{kit.all.map((o) => <primitive key={o.name} object={o} />)}</group>;
}
/** The shells whose light has been on the land. */
const lit = new WeakSet<Shell>();
