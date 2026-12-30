// MobToonMaterial.tsx: the surface of the bodies made of boxes: the shared two-band toon and its lit edge (render/mobNodeMaterials.ts), one for each mesh.
import { extend, type ThreeElements } from '@react-three/fiber';
import { MobToonNodeMaterial } from './mobNodeMaterials.ts';

extend({ MobToonNodeMaterial });
/** It takes what three's own toon material does. */
const Material = 'mobToonNodeMaterial' as string as 'meshToonMaterial';

export const MobToonMaterial = ({ color }: Pick<ThreeElements['meshToonMaterial'], 'color'>) => <Material attach="material" color={color} />;
