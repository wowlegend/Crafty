// glow.ts: the light of the Lantern Road's own things: soft round pictures, the stuff that only shines, and the shapes and materials its lanterns share.
import * as THREE from 'three';
import { PaintedTexture } from '../../render/paintedTexture.ts';
import { seeded } from '../../utils/maths.ts';
import { lanternShapes } from './look.ts';

export const once = <T,>(make: () => T) => { let made: T | undefined; return () => (made ??= make()); };
export const drawn = (w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) => { const map = new PaintedTexture(w, h); if (map.ctx) paint(map.ctx); map.take(); map.anisotropy = 4; return map; };
const soft = (inner: number) => drawn(128, 128, (c) => {
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 63);
  if (inner) { g.addColorStop(0, 'rgba(255,255,255,0.12)'); g.addColorStop(inner * 0.9, 'rgba(255,255,255,0.22)'); g.addColorStop(inner, 'rgba(255,255,255,1)'); }
  else { g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.35)'); }
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 128, 128);
});
/** A lump of cloud, paler above than below. */
const cloud = () => drawn(256, 160, (c) => {
  const roll = seeded(41);
  for (let i = 0; i < 70; i++) {
    const a = roll() * Math.PI * 2, d = Math.sqrt(roll()), x = 128 + Math.cos(a) * d * 84, y = 88 + Math.sin(a) * d * 34, r = 40 * (1.15 - 0.6 * d), g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(0.55, 'rgba(255,255,255,0.3)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const g = c.createLinearGradient(0, 36, 0, 132);
  g.addColorStop(0, '#FFFFFF'); g.addColorStop(0.45, '#B9BFCC'); g.addColorStop(1, '#6E7487');
  c.globalCompositeOperation = 'source-atop'; c.fillStyle = g; c.fillRect(0, 0, 256, 160);
});
export const light = (map: THREE.Texture | null, more: THREE.MeshBasicMaterialParameters = {}) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, ...more });
export const kit = once(() => ({
  ...lanternShapes(), halo: soft(0), ring: soft(0.9), cloud: cloud(),
  wood: new THREE.MeshStandardMaterial({ color: '#4A2F1E', roughness: 0.7 }), brass: new THREE.MeshStandardMaterial({ color: '#D9A441', roughness: 0.35, metalness: 0.7, emissive: '#6B4310' }),
}));
export const pulse = (now: number, ms: number, k = 0) => 0.5 + 0.5 * Math.sin((now / ms) * Math.PI * 2 + k);
