// StonesView.tsx: three standing stones, each with its rune burning on it in its family's colour, and the light that goes up round the player as something wakes.
// stones.ts decides when; here is what they look like. One set of shapes and stuffs for the visit; each three paints its own faces.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeStrings } from '../../night/nightStrings.js';
import { BOND_STRINGS } from '../../i18n/bondStrings.ts';
import { POWER_STRINGS } from '../../i18n/powerStrings.ts';
import { t, useT, type Line } from '../../i18n/i18n.ts';
import { GameMethods } from '../../GameMethods.ts';
import { realDelta, worldNow } from '../../game/worldClock.ts';
import { PaintedTexture } from '../../render/paintedTexture.ts';
import { PooledLight } from '../../render/lightPool.jsx';
import { surface, surfacesHere } from '../../render/surface.ts';
import { makeWarmUp } from '../../render/warmUp.ts';
import { useGameStore } from '../../store/useGameStore.jsx';
import type { Choice } from '../book.ts';
import { isCurse } from '../curses.ts';
import { familyOf } from '../runes.ts';
import { me } from '../runes/kit.ts';
import { CURSE_TONE, FAMILY_TONE } from '../tones.ts';
import { glyphOf } from './glyphs.ts';
import { EACH_MS, RISE_MS, SINK_MS, TAKE_MS, clearStones, standing, stepStones, stoneDoor, type Stone } from './stones.ts';
import { LIGHT_MS, clearWaking, heartsBy, light, stepWaking, wakes, wokenBy } from './waking.ts';

mergeStrings(POWER_STRINGS);
mergeStrings(BOND_STRINGS);

const STUFF = { color: '#8B929E', tile: 1.7, shaded: true, rough: 0.86, opens: true };
const HIGH = 2.75, WIDE = 1.24, FACE_W = 0.98, FACE_H = 1.47;
export const toneOf = (c: Choice) => (isCurse(c) ? CURSE_TONE : FAMILY_TONE[familyOf(c)]);

/** Rough-hewn, broader at the foot, its top broken off aslant: one of three, told apart by `seed`. Its front is flat for the face. */
export function hewn(seed: number) {
  const rows = 7, sides = 10, pos: number[] = [], shade: number[] = [], index: number[] = [];
  const h = (n: number) => { const s = Math.sin((n + seed * 17.3) * 127.1) * 43758.5453; return s - Math.floor(s); };
  for (let r = 0; r <= rows; r++) for (let i = 0; i < sides; i++) {
    const v = r / rows, a = (i / sides) * Math.PI * 2 + Math.PI / sides, w = WIDE * 0.5 * (1.1 - 0.2 * v - 0.12 * v ** 5) * (1 + (h(r * 13 + i) - 0.5) * 0.09), d = 0.23 * (1.15 - 0.3 * v) * (1 + (h(r * 7 + i * 3) - 0.5) * 0.16);
    const x = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.55 * w, z = Math.max(-1, Math.min(1, Math.sin(a) * 1.35)) * d;
    const y = v * HIGH + (r === rows ? -0.2 * (1 + Math.cos(a + seed * 2.1)) * 0.6 - h(i) * 0.08 : 0) - (r ? 0.12 : 0.7); // the foot goes deep, for a slope
    pos.push(x, y, z);
    shade.push(...Array(3).fill(0.62 + 0.38 * Math.min(1, v * 2.4) - 0.12 * h(r + i * 5)));
    if (r < rows) { const o = r * sides + i, n = r * sides + ((i + 1) % sides); index.push(o, o + sides, n, n, o + sides, n + sides); }
  }
  const top = pos.length / 3;
  let y = 0;
  for (let i = 0; i < sides; i++) y += pos[(rows * sides + i) * 3 + 1] / sides;
  pos.push(0, y + 0.05, 0); shade.push(1, 1, 1);
  for (let i = 0; i < sides; i++) index.push(rows * sides + i, top, rows * sides + ((i + 1) % sides));
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('color', new THREE.Float32BufferAttribute(shade, 3)).setIndex(index);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  g.dispose();
  return flat;
}

const TONES = [0, 1, 0.6, 0.34];
/** The rune as it burns in the stone, sunk in shadow so that it reads in the noon sun, and under it its name. */
export function carve(c: Choice, name: string) {
  const map = new PaintedTexture(512, 768), { ctx } = map, color = toneOf(c);
  if (ctx) {
    ctx.clearRect(0, 0, 512, 768);
    // The sunk field: soft at its edge, as if worn.
    ctx.shadowColor = 'rgba(6,8,16,0.95)'; ctx.shadowBlur = 40;
    ctx.fillStyle = 'rgba(9,11,20,0.86)';
    ctx.beginPath();
    ctx.moveTo(256, 48);
    for (const [x, y] of [[424, 130], [446, 420], [446, 690], [256, 726], [66, 690], [66, 420], [88, 130]]) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    const halo = ctx.createRadialGradient(256, 300, 10, 256, 300, 215);
    halo.addColorStop(0, `${color}66`); halo.addColorStop(0.6, `${color}1f`); halo.addColorStop(1, `${color}00`);
    ctx.fillStyle = halo;
    ctx.fillRect(40, 60, 432, 480);
    ctx.save();
    ctx.translate(256 - 168, 300 - 168);
    ctx.scale(336 / 32, 336 / 32);
    ctx.fillStyle = color; ctx.shadowColor = color;
    for (const blur of [34, 10]) for (const [d, tone] of glyphOf(c)) { ctx.shadowBlur = blur; ctx.globalAlpha = TONES[tone]; ctx.fill(new Path2D(d), 'evenodd'); }
    ctx.restore();
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.shadowColor = color; ctx.shadowBlur = 12;
    ctx.fillStyle = '#FFF6E6';
    let px = 92;
    do { ctx.font = `600 ${px}px Grenze, "XiaoWei Core", "XiaoWei Rest", "Songti SC", serif`; px -= 4; } while (ctx.measureText(name).width > 336 && px > 34);
    ctx.fillText(name, 256, 628);
  }
  map.take();
  map.anisotropy = 4;
  return map;
}
/** Light that stands up out of the ground: strongest at its foot, gone at its top and its sides. */
function shaft() {
  const map = new PaintedTexture(64, 128), { ctx } = map;
  if (ctx) {
    const px = ctx.createImageData(64, 128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) { const u = Math.abs(x - 31.5) / 32, v = 1 - y / 127, k = (1 - v) ** 1.7 * (1 - u) ** 1.6 * Math.min(1, v * 20 + 0.4), o = (y * 64 + x) * 4; px.data[o] = px.data[o + 1] = px.data[o + 2] = 255 * k; px.data[o + 3] = 255; }
    ctx.putImageData(px, 0, 0);
  }
  map.take();
  return map;
}
const added = (map: THREE.Texture, more: THREE.MeshBasicMaterialParameters = {}) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, ...more });
const once = <T,>(make: () => T) => { let made: T | undefined; return () => (made ??= make()); };
const kit = once(() => ({ stones: [0, 1, 2].map(hewn), beam: shaft(), face: new THREE.PlaneGeometry(FACE_W, FACE_H), tall: new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0) }));

const ease = (u: number) => { const v = Math.min(1, Math.max(0, u)) - 1; return 1 + 2.1 * v ** 3 + 1.1 * v ** 2; }; // a little past its height, and back

export function StandingStone({ s, i }: { s: Stone; i: number }) {
  const t = useT(), root = useRef<THREE.Group>(null), lamp = useRef<{ intensity: number } | null>(null), lit = useRef(0);
  const name = t((isCurse(s.c) ? `curse.${s.c}` : `rune.${s.c}`) as Line), tone = toneOf(s.c);
  const [map, face, beam, color] = useMemo(() => { const m = carve(s.c, name); return [m, new THREE.MeshBasicMaterial({ map: m, transparent: true, depthWrite: false, toneMapped: false, fog: false }), added(kit().beam, { side: THREE.DoubleSide }), new THREE.Color(tone)] as const; }, [s.c, name, tone]);
  useEffect(() => () => { map.dispose(); face.dispose(); beam.dispose(); }, [map, face, beam]);
  const facing = useMemo(() => { const p = me() ?? s; return Math.atan2(p.x - s.x, p.z - s.z); }, [s]);
  useFrame((_, delta) => {
    const g = root.current, now = worldNow(), dt = realDelta(delta);
    if (!g) return;
    const up = ease((now - standing.from - i * EACH_MS) / RISE_MS), mine = standing.taken === i, wait = standing.taken < 0 ? 0 : mine ? TAKE_MS : 0;
    const down = standing.sinks ? Math.min(1, Math.max(0, (now - standing.sinks - wait) / SINK_MS)) ** 2 : 0;
    // One that is walked into ducks: nobody stands inside a stone.
    const p = me(), near = p ? Math.hypot(p.x - s.x, p.z - s.z) : 9, duck = Math.min(1, Math.max(0, (near - 0.55) / 0.5));
    const shows = up * (1 - down) * (0.35 + 0.65 * duck);
    g.visible = now - standing.from > i * EACH_MS && shows > 0.01;
    const shakes = up < 1 && !down ? (1 - Math.min(1, up)) * 0.05 : 0;
    g.position.set(s.x + Math.sin(now * 0.09 + i) * shakes, s.y - (1 - shows) * (HIGH + 0.15), s.z + Math.cos(now * 0.11 + i) * shakes);
    const looked = !standing.sinks && isLooked(s), took = mine && standing.sinks ? Math.max(0, 1 - (now - standing.sinks) / TAKE_MS) : 0, want = mine && standing.sinks ? 2.6 * took : looked ? 1.75 : standing.sinks ? 0.2 : 0.95;
    lit.current += (want - lit.current) * (1 - Math.exp(-dt * 9));
    const breath = 1 + 0.12 * Math.sin(now * 0.0028 + i * 1.9), k = lit.current * breath;
    face.color.setScalar(1.15 * k * Math.min(1, up));
    beam.color.copy(color).multiplyScalar(0.34 * k + 1.3 * took);
    if (lamp.current) lamp.current.intensity = 5.5 * k * shows;
  });
  return (
    <group ref={root} rotation={[0, facing, 0]} visible={false}>
      <mesh geometry={kit().stones[i]} material={surface('rock', STUFF)} castShadow receiveShadow />
      <mesh geometry={kit().face} material={face} position={[0, 1.68, 0.275]} renderOrder={4} />
      <mesh geometry={kit().face} material={face} position={[0, 1.68, -0.275]} rotation={[0, Math.PI, 0]} renderOrder={4} />
      <mesh geometry={kit().tall} material={beam} position={[0, 0, -0.18]} scale={[2.3, 5.2, 1]} renderOrder={5} />
      <PooledLight ref={lamp} position={[0, 1.6, 0.95]} intensity={0} distance={5} color={tone} />
    </group>
  );
}
const isLooked = (s: Stone) => stoneDoor.looked() === s;

/** The light that goes up round the player: a column for each family that woke it, one inside the other. */
function Column() {
  const root = useRef<THREE.Group>(null), mats = useMemo(() => [0, 1].map(() => added(kit().beam, { side: THREE.DoubleSide })), []);
  useEffect(() => () => mats.forEach((m) => m.dispose()), [mats]);
  useFrame(() => {
    const g = root.current, u = (worldNow() - light.at) / LIGHT_MS, p = u >= 0 && u < 1 ? me() : null;
    if (!g) return;
    g.visible = !!p && light.families.length > 0;
    if (!p) return;
    g.position.set(p.x, p.y - 0.9, p.z);
    g.rotation.y = u * 2.4;
    const k = Math.min(1, u * 9) * (1 - u) ** 1.4;
    mats.forEach((m, i) => m.color.set(FAMILY_TONE[light.families[i % light.families.length] ?? 'steel']).multiplyScalar(1.1 * k));
    g.scale.set(1 + u * 1.6, 0.55 + 0.75 * Math.min(1, u * 4), 1 + u * 1.6);
  });
  return (
    <group ref={root} visible={false}>
      {[0, 1, 2, 3, 4, 5].map((i) => <mesh key={i} geometry={kit().tall} material={mats[i % 2]} rotation={[0, (i / 6) * Math.PI, 0]} position={[Math.sin((i / 3) * Math.PI) * 0.4, 0, Math.cos((i / 3) * Math.PI) * 0.4]} scale={[1.9, 9, 1]} renderOrder={6} />)}
    </group>
  );
}

/** One of each stuff, too small to see, for as long as their programs are being built: or the first stone would be late to its own rising. */
function Ahead() {
  const root = useRef<THREE.Group>(null), warm = useMemo(() => makeWarmUp(), []);
  const mats = useMemo(() => [new THREE.MeshBasicMaterial({ map: kit().beam, transparent: true, depthWrite: false, toneMapped: false, fog: false }), added(kit().beam, { side: THREE.DoubleSide })], []);
  useEffect(() => () => mats.forEach((m) => m.dispose()), [mats]);
  useFrame(() => { if (root.current) root.current.visible = warm(); });
  return (
    <group ref={root} scale={1e-4} visible={false}>
      <mesh geometry={kit().stones[0]} material={surface('rock', STUFF)} castShadow receiveShadow frustumCulled={false} />
      {mats.map((m, i) => <mesh key={i} geometry={kit().face} material={m} frustumCulled={false} renderOrder={4} />)}
    </group>
  );
}

export function Stones() {
  const [up, setUp] = useState<readonly Stone[]>([]), [ready, setReady] = useState(false);
  useEffect(() => {
    let on = true;
    void surfacesHere(['rock']).then(() => { if (on) setReady(true); });
    GameMethods.stones = stoneDoor;
    const off = useGameStore.subscribe((s, p) => {
      if (s.runeBook === p.runeBook || s.worldLoadedAt !== p.worldLoadedAt) return;
      wakes(wokenBy(s, p));
      for (const { h, worn } of heartsBy(s, p)) if (!worn) s.addNotification?.('notice.heart.ready', 'reward', { vars: { heart: t(`heart.${h}`) } });
    });
    return () => { on = false; off(); if (GameMethods.stones === stoneDoor) delete GameMethods.stones; clearStones(); clearWaking(); };
  }, []);
  useFrame(() => {
    if (ready) stepStones();
    stepWaking();
    if (standing.stones !== up) setUp(standing.stones);
  });
  return <>{up.map((s, i) => <StandingStone key={`${s.c}:${s.x}`} s={s} i={i} />)}{ready && <Ahead />}<Column /></>;
}
