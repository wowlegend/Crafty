// ShipBody.tsx: how the player's ship looks. The parent places it; it draws in the ship's own space (shipShape.ts) and
// nothing until her model has come (a lazy file of its own: preloadShip() fetches it early).
//
// `look` (ship.ts) is a plain object the game rewrites each frame, read here in the frame and never through React:
//   set      0..1  how far her sails are raised        fill    0..1  how full of wind they stand
//   side    -1..1  where the boom swings (+1 starboard) wheel  radians  rudder  radians (+ its tail to starboard)
//   gunYaw, gunPitch  radians (+ to port, + up)          recoil  0..1    night  0..1 how bright her lamps burn
import { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Object3D } from 'three';
import { worldNow } from '../game/worldClock.js';
import { PooledLight } from '../render/lightPool.jsx';
import type { look as shipLook } from './ship.ts';
import { loadShip, makeShip } from './shipModel.js';
import glb from './models/ship.glb?url';
import color from './textures/ship-color.webp?url';
import normal from './textures/ship-normal.webp?url';
import orm from './textures/ship-orm.webp?url';
import sails from './textures/sails-color.webp?url';
import cloth from './textures/cloth-normal.webp?url';
import glass from './textures/ship-glass.webp?url';

let assets: ReturnType<typeof loadShip> | null = null;

/** Fetch her model and pictures ahead of need. Resolves to what makeShip takes; a failed fetch may be asked again. */
export function preloadShip() {
  assets ??= loadShip({ glb, color, normal, orm, sails, cloth, glass }).catch((err) => { assets = null; throw err; });
  return assets;
}

type Ship = ReturnType<typeof makeShip>;

export function ShipBody({ look }: { look: Readonly<typeof shipLook> }) {
  const [ship, setShip] = useState<Ship | null>(null);
  const lamp = useRef<Object3D & { intensity: number }>(null);
  useEffect(() => {
    let gone = false, made: Ship | null = null;
    preloadShip().then((a) => { if (gone) return; made = makeShip(a); setShip(made); }).catch((err) => console.warn('the ship did not load', err));
    return () => { gone = true; made?.dispose(); };
  }, []);
  useFrame(() => {
    if (!ship) return;
    ship.pose(look, worldNow() / 1000);
    if (lamp.current) lamp.current.intensity = look.night * 9;
  });
  if (!ship) return null;
  return (
    <>
      <primitive object={ship.group} />
      <PooledLight ref={lamp} position={[0, 4.7, 8.1]} color="#ffb258" intensity={0} distance={13} decay={1.7} />
    </>
  );
}
