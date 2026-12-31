// LawLanternView.tsx: the pale lantern by the gate as it is drawn (lawLantern.ts decides): on its post with the name of the land it goes to, over the head of whoever it
// carries, and the light that closes about them as one land goes and the other comes.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { EYE_HEIGHT_M } from '../../combat/swingOrigin.ts';
import { worldNow } from '../../game/worldClock.ts';
import { t } from '../../i18n/i18n.ts';
import { me } from '../../net/players.ts';
import { PooledLight } from '../../render/lightPool.tsx';
import { LANDS, type Land } from '../../world/law.ts';
import type { LawLantern as Run } from './lawLantern.ts';
import { drawn, kit } from './glow.ts';
import { Lantern } from './scene.tsx';

/** What shines in it: something of each land's own light. */
const SHINES: Readonly<Record<Land | 'home', string>> = {
  winter: '#BFE4FF', moon: '#D9D4FF', bloom: '#FFB3D9', ash: '#D8D8D8', ember: '#FF8A4A', flood: '#6FE0E8', mirror: '#A9D8FF', night: '#8F8BFF', wind: '#C9FFE2', caps: '#7CFFC4', deep: '#4FC4FF', above: '#FFE2A8', home: '#FFB84A',
};
const PAPER = '#E9E3F6', SEEN_M = 160, SIGN_W = 2.3, SIGN_H = 1.5;
const signOf = (law: Land | null, been: number) => drawn(690, 450, (c) => {
  c.fillStyle = '#1C2238'; c.fillRect(0, 0, 690, 450);
  c.strokeStyle = law ? SHINES[law] : SHINES.home; c.lineWidth = 9; c.strokeRect(14, 14, 662, 422);
  c.textAlign = 'center';
  const line = (text: string, y: number, px: number, color: string) => { let s = px; do { c.font = `600 ${s}px Grenze, "XiaoWei Core", "XiaoWei Rest", "Songti SC", serif`; s -= 4; } while (c.measureText(text).width > 610 && s > 24); c.fillStyle = color; c.fillText(text, 345, y); };
  if (!law) { line(t('lanterns.wayhome'), 215, 130, '#FFF3DC'); line(t('lawland.turn'), 366, 62, '#B9C0EA'); return; }
  line(t(`law.${law}`), 170, 108, '#F4F1FF');
  // One light for each land, and those they have seen burn.
  for (let i = 0; i < LANDS.length; i++) { c.beginPath(); c.arc(345 + (i - (LANDS.length - 1) / 2) * 46, 246, 13, 0, Math.PI * 2); c.fillStyle = i < been ? '#FFC765' : 'rgba(200,205,240,0.22)'; c.fill(); }
  line(t('lawland.turn'), 366, 62, '#B9C0EA');
});

export function LawLanternView({ run }: { run: Run }) {
  const [at, setAt] = useState(run.post), [shows, setShows] = useState<{ law: Land | null; been: number } | null>(null), beats = useRef(0);
  const root = useRef<THREE.Group>(null), hold = useRef<THREE.Group>(null), sign = useRef<THREE.Group>(null), over = useRef<THREE.Group>(null), { camera } = useThree();
  useFrame(() => {
    run.frame();
    const on = run.ride(), p = me();
    if (++beats.current % 15 === 1) {
      const here = run.open() && Math.hypot(p.x - at.x, p.z - at.z) < SEEN_M, law = here ? run.next() : null, been = run.been();
      if (here !== !!shows || (shows && (shows.law !== law || shows.been !== been))) setShows(here ? { law, been } : null);
      const q = run.post(); if (Math.abs(q.y - at.y) > 0.05) setAt(q);
    }
    if (hold.current) { const lit = Math.max(0, 1 - (worldNow() - run.aglow()) / 500); hold.current.visible = !on; hold.current.position.y = 3.5 + Math.sin(worldNow() / 1100) * 0.1; hold.current.rotation.y = lit * lit * 5; hold.current.scale.setScalar(1 + 0.18 * lit); }
    if (sign.current) sign.current.rotation.y = Math.atan2(camera.position.x - at.x + 2.5, camera.position.z - at.z - 0.5);
    if (over.current) {
      over.current.visible = !!on;
      if (on) { over.current.position.set(p.x, p.y - EYE_HEIGHT_M + 3.05, p.z); over.current.rotation.z = Math.sin(worldNow() / 420) * 0.08; over.current.rotation.x = Math.sin(worldNow() / 560) * 0.07; }
    }
  }, -0.5);
  const tint = SHINES[shows?.law ?? 'home'], k = kit();
  return (
    <>
      {shows && (
        <group ref={root} position={[at.x, at.y, at.z]}>
          <group ref={hold}><Lantern size={1.75} burns={() => 1} tint={tint} paper={PAPER} handle /></group>
          <mesh material={k.wood} position={[-1.15, 2.4, 0]} castShadow><cylinderGeometry args={[0.07, 0.1, 5, 7]} /></mesh>
          <mesh material={k.wood} position={[-0.55, 4.8, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><cylinderGeometry args={[0.05, 0.06, 1.5, 6]} /></mesh>
          <group ref={sign} position={[-2.5, 1.55, 0.5]}><Sign law={shows.law} been={shows.been} /></group>
          <PooledLight position={[0, 2.6, 0.6]} intensity={3.5} distance={12} color={tint} />
        </group>
      )}
      <group ref={over} visible={false}><Lantern size={1.75} burns={() => 1} tint={tint} paper={PAPER} handle /></group>
      <Closing run={run} />
    </>
  );
}

function Sign({ law, been }: { law: Land | null; been: number }) {
  const [map, face] = useMemo(() => { const m = signOf(law, been); return [m, new THREE.MeshBasicMaterial({ map: m, toneMapped: false, fog: false, side: THREE.DoubleSide })] as const; }, [law, been]);
  useEffect(() => () => { map.dispose(); face.dispose(); }, [map, face]);
  return (
    <>
      <mesh material={face}><planeGeometry args={[SIGN_W, SIGN_H]} /></mesh>
      <mesh material={kit().wood} position={[0, 0, -0.045]}><boxGeometry args={[SIGN_W + 0.12, SIGN_H + 0.12, 0.07]} /></mesh>
      <mesh material={kit().wood} position={[0, -1.1, -0.05]}><cylinderGeometry args={[0.05, 0.06, 1, 6]} /></mesh>
    </>
  );
}

/** The light that closes about them: over everything on the screen, for the page goes under it. */
function Closing({ run }: { run: Run }) {
  const cover = useRef<HTMLDivElement | null>(null);
  useEffect(() => () => { cover.current?.remove(); cover.current = null; }, []);
  useFrame(() => {
    const k = run.closed();
    if (!k) { if (cover.current) { cover.current.remove(); cover.current = null; } return; }
    if (!cover.current) {
      const el = document.createElement('div');
      el.dataset.testid = 'law-light';
      el.style.cssText = 'position:fixed;inset:0;z-index:60;pointer-events:none;background:radial-gradient(circle at 50% 38%, #fff 0%, #eef0ff 45%, #aeb6e6 100%)';
      document.body.append(el);
      cover.current = el;
    }
    cover.current.style.opacity = String(k * k);
  });
  return null;
}
