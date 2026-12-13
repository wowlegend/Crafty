// magicWand.jsx — the wand in the first-person hands (render/playerRender.jsx). Its own module, apart from the spell
// effects (render/spellVfx.jsx): the hands draw it from the first frame, while the effects are fetched after boot
// (EnhancedMagicSystem.jsx), so the wand is all of this the boot chunk carries.
import React, { useRef, useMemo, useEffect } from 'react';
import { useFrame } from '@react-three/fiber';
import { WAND_CONFIGS } from '../game/spellVisualProfiles';
import { makeHeldMaterial } from './viewmodel.js';

export const MagicWand = React.memo(({ wandType = 'fireball', position = [0, 0, 0], rotation = [0, 0, 0] }) => {
  const wandRef = useRef();
  const gemRef = useRef();

  const config = WAND_CONFIGS[wandType] || WAND_CONFIGS.fireball;
  // The wand is held in the viewmodel (render/playerRender.jsx), so its wood and tip take the hands' value floor and
  // read at midnight like the gauntlets (render/viewmodel.js makeHeldMaterial).
  const mats = useMemo(
    () => ({ handle: makeHeldMaterial(config.handleColor), tip: makeHeldMaterial(config.tipColor) }),
    [config],
  );
  useEffect(() => () => { mats.handle.dispose(); mats.tip.dispose(); }, [mats]);

  useFrame((state) => {
    if (wandRef.current) {
      const idle = Math.sin(state.clock.elapsedTime * 2) * 0.05;
      wandRef.current.rotation.z = idle;
    }

    if (gemRef.current) {
      const pulse = 1 + Math.sin(state.clock.elapsedTime * 4) * 0.2;
      gemRef.current.scale.setScalar(pulse);
    }
  });

  return (
    <group ref={wandRef} position={position} rotation={rotation}>
      <mesh position={[0, -0.4, 0]} material={mats.handle}>
        <cylinderGeometry args={[0.03, 0.05, 0.8, 8]} />
      </mesh>

      <mesh position={[0, 0.1, 0]} material={mats.tip}>
        <cylinderGeometry args={[0.02, 0.04, 0.3, 8]} />
      </mesh>

      <mesh ref={gemRef} position={[0, 0.3, 0]}>
        <sphereGeometry args={[0.1, 8, 8]} />
        <meshBasicMaterial
          color={config.gemColor}
          transparent
          opacity={0.9}
        />
      </mesh>
    </group>
  );
});
