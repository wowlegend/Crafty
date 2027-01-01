// ShipBody.tsx: how the player's ship looks. The parent places it; it draws in the ship's own space (shipShape.ts) and
// nothing until her model has come (a lazy file of its own: preloadShip() fetches it early).
//
// `look` (ship.ts) is a plain object the game rewrites each frame, read here in the frame and never through React:
//   set      0..1  how far her sails are raised        fill    0..1  how full of wind they stand
//   side    -1..1  where the boom swings (+1 starboard) wheel  radians  rudder  radians (+ its tail to starboard)
//   gunYaw, gunPitch  radians (+ to port, + up)          recoil  0..1    night  0..1 how bright her lamps burn
//   sails    0..11 the suit of sails she wears (sailClothPicture.ts DYES; left out, her own)
//   sky      0..1  on the air: her sails are full of light (left out, 0)
// With `paint` her timbers are of that colour. With `ghost` she is the ghost ship: the same ship in sea-green light, her sails in rags. Two more numbers are read then:
//   ghost    0..1  how much of her is here (left out, all)  sink  0..1  going under: she flares and is gone (whoever places her tilts and lowers her)
import { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import type { Object3D } from 'three';
import { worldNow } from '../game/worldClock.ts';
import { PooledLight } from '../render/lightPool.jsx';
import type { look as shipLook } from './ship.ts';
import { ghostOf, loadShip, makeShip } from './shipModel.js';
import glb from './models/ship.glb?url';
import color from './textures/ship-color.webp?url';
import normal from './textures/ship-normal.webp?url';
import orm from './textures/ship-orm.webp?url';
import sails from './textures/sails-color.webp?url';
import cloth from './textures/cloth-normal.webp?url';
import glass from './textures/ship-glass.webp?url';
import { askAgain } from '../utils/askAgain.ts';

let assets: ReturnType<typeof loadShip> | null = null;

/** Fetch her model and pictures ahead of need. Resolves to what makeShip takes; a failed fetch may be asked again. */
export function preloadShip() {
  assets ??= askAgain(() => loadShip({ glb, color, normal, orm, sails, cloth, glass })).catch((err) => { assets = null; throw err; });
  return assets;
}

type Ship = ReturnType<typeof makeShip>;
/** What a ship of this model is drawn by, whoever sails her; the last three may be left out. */
type ShipLook = Omit<typeof shipLook, 'sails' | 'sky'> & { sails?: number; sky?: number; ghost?: number; sink?: number };

/** Every sail and line of her is worked out anew for a picture. From this far off, metres, one in three will do, and from further one in ten. */
const NEAR_M = 90, FAR_M = 260;

export function ShipBody({ look, ghost = false, paint }: { look: Readonly<ShipLook>; ghost?: boolean; paint?: string }) {
  const [ship, setShip] = useState<Ship | null>(null);
  const lamp = useRef<Object3D & { intensity: number }>(null);
  useEffect(() => {
    let gone = false, made: Ship | null = null;
    preloadShip().then(async (a) => {
      const pale = ghost ? await ghostOf(a) : null;
      if (gone) { pale?.dispose(); return; }
      made = makeShip(a, { ghost: pale, paint });
      setShip(made);
    }).catch((err) => console.warn('the ship did not load', err));
    return () => { gone = true; made?.dispose(); };
  }, [ghost, paint]);
  const frame = useRef(0);
  useFrame(({ camera }) => {
    if (!ship || ship.group.parent?.visible === false) return;
    const { elements: at } = ship.group.matrixWorld, away = Math.hypot(at[12] - camera.position.x, at[14] - camera.position.z);
    if (frame.current++ % (away < NEAR_M ? 1 : away < FAR_M ? 3 : 10) === 0) ship.pose(look, worldNow() / 1000);
    if (lamp.current) lamp.current.intensity = ghost ? (5 + 13 * look.night) * (look.ghost ?? 1) * (1 - (look.sink ?? 0)) : look.night * 9;
  });
  if (!ship) return null;
  return (
    <>
      <primitive object={ship.group} />
      <PooledLight ref={lamp} position={ghost ? [0, 3.4, 0.5] : [0, 4.7, 8.1]} color={ghost ? '#5cf0c0' : '#ffb258'} intensity={0} distance={ghost ? 22 : 13} decay={1.7} />
    </>
  );
}
