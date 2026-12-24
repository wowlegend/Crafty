// ShutIn.tsx — in a mission's rooms, wherever no open country can be seen, the country is not drawn (render/country.ts).
import { useEffect, useRef } from 'react';
import type { Object3D } from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { leaveCountryOut } from '../../render/country.ts';
import type { Blueprint } from '../blueprint.ts';
import { toLocal } from '../sites.ts';
import type { SightName } from './makers.ts';
import { workOf } from './quarry.ts';
import { seesOut, type Outlook } from './sight.ts';

type Place = Parameters<typeof toLocal>[0] & { floor: number };
/** `shut`: no way out stands open, whatever the sight says. */
export function ShutIn({ sight, plan, site, shut }: { sight: SightName; plan: Blueprint; site: Place; shut?: () => boolean }) {
  const look = useRef<Outlook | null>(null), here = useRef<Object3D>(null), scene = useThree((s) => s.scene), camera = useThree((s) => s.camera);
  useEffect(() => { let on = true; void workOf(sight).then((o) => { if (on) look.current = o; }); return () => { on = false; leaveCountryOut(scene, false); }; }, [sight, scene]);
  useFrame(() => {
    const { x, z } = toLocal(site, camera.position.x, camera.position.z), h = camera.position.y - site.floor;
    leaveCountryOut(scene, !!look.current && !(seesOut(look.current, plan, x, h, z) && !shut?.()), here.current?.parent ?? null);
  });
  return <group ref={here as never} />;
}
