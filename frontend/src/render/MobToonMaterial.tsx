// The toon surface as an element: the shared 2-band gradient and the fresnel rim (render/mobNodeMaterials.ts), one for each body. `rimStrength`
// defaults to RIM.strength at every tier; a caller may set its own (0: no rim).
import type { ColorRepresentation } from 'three';
import { extend, type ThreeElements } from '@react-three/fiber';
import { RIM, type RimUniforms } from './characterStyle.ts';
import { MobToonNodeMaterial } from './mobNodeMaterials.ts';
import { skyFrameRef } from './mood.ts';

extend({ MobToonNodeMaterial });
/** It takes what three's own toon material does. */
const Material = 'mobToonNodeMaterial' as string as 'meshToonMaterial';

export function MobToonMaterial({ color, rimStrength = RIM.strength, rimColor, moonlit = false, ...props }: ThreeElements['meshToonMaterial'] & { rimStrength?: number; rimColor?: ColorRepresentation; moonlit?: boolean }) {
  return (
    <Material
      attach="material"
      color={color}
      onUpdate={(self) => {
        const rim: RimUniforms | undefined = self.userData.rim;
        if (rim) {
          rim.uRimStrength.value = rimStrength;
          // The beast wears its element's colour along its edge; the mobs keep the sky's.
          if (rimColor) rim.uRimColor.value.set(rimColor);
          // `moonlit`: the sky's own rim colour, live, for what stands in the world and says nothing with its edge.
          else if (moonlit) rim.uRimColor.value = skyFrameRef.current.rim;
        }
      }}
      {...props}
    />
  );
}
