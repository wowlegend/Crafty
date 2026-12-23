import React from 'react';
import { Cube } from './mascots/voxelKit.jsx';
import { Static } from './Static.jsx';
import { CaptureNullGlow } from './captureGlow.tsx';
import { HUB_BUILDINGS, type BuildingKind } from '../world/hubLayout.ts';
import { HEARTH_Y } from '../world/homeAnchor.ts';

// The Hearth's outpost buildings (forge, stall, watchtower, cabin) ringing the raised plinth: authored, painted models
// (render/HubModels.tsx), with voxelKit Cube stand-ins until they load. The forge fire and the lookout lantern are
// CaptureNullGlow, which writes `visible` every frame: these buildings render once and never again, so a guard read in
// the render body would keep the value from mount time, before the capture harness sets its flag.
// The base is the plinth cap (HEARTH_Y + 0.5), from homeAnchor.ts; stampHub there lays a flush terrace under each.
const HEARTH_TOP = HEARTH_Y;
const PAL = { wood: '#6B4A2F', stone: '#8A8A8A', roof: '#7A3B2E', dark: '#3A2A1C', iron: '#4A4A52' };

function Forge() {
  return (
    <group>
      <Cube position={[0, 0.4, 0]} size={[3.4, 0.8, 3.0]} color={PAL.stone} castShadow={false} />
      <Cube position={[0, 1.4, -0.4]} size={[2.4, 1.6, 1.6]} color={PAL.dark} castShadow={false} />
      <Cube position={[0, 2.6, -0.4]} size={[0.7, 1.0, 0.7]} color={PAL.iron} castShadow={false} />{/* chimney */}
    </group>
  );
}
function Stall() {
  return (
    <group>
      <Cube position={[0, 1.4, 0]} size={[0.25, 2.8, 0.25]} color={PAL.wood} castShadow={false} />
      <Cube position={[2.4, 1.4, 0]} size={[0.25, 2.8, 0.25]} color={PAL.wood} castShadow={false} />
      <Cube position={[1.2, 0.5, 0]} size={[2.8, 1.0, 1.4]} color={PAL.wood} castShadow={false} />{/* counter */}
      <Cube position={[1.2, 2.9, 0]} size={[3.2, 0.3, 1.8]} color="#B23A48" castShadow={false} />{/* striped awning */}
    </group>
  );
}
function Watchtower() {
  return (
    <group>
      <Cube position={[0, 3.0, 0]} size={[2.2, 6.0, 2.2]} color={PAL.wood} castShadow={false} />
      <Cube position={[0, 6.0, 0]} size={[3.3, 0.4, 3.3]} color={PAL.stone} castShadow={false} />{/* platform */}
      <Cube position={[0, 9.4, 0]} size={[3.8, 0.9, 3.8]} color={PAL.roof} castShadow={false} />{/* roof */}
    </group>
  );
}
function Cabin() {
  return (
    <group>
      <Cube position={[0, 0.9, 0]} size={[3.0, 1.8, 2.6]} color={PAL.wood} castShadow={false} />
      <Cube position={[0, 2.1, 0]} size={[3.4, 0.5, 3.0]} color={PAL.roof} castShadow={false} />
      <Cube position={[-1.0, 0.5, 1.4]} size={[0.5, 0.5, 0.5]} color="#3E7D32" castShadow={false} />{/* herb box */}
    </group>
  );
}
const KIND: Readonly<Record<BuildingKind, () => React.JSX.Element>> = { forge: Forge, stall: Stall, watchtower: Watchtower, cabin: Cabin };
const blocks = (kind: BuildingKind) => { const C = KIND[kind]; return C ? <C /> : null; };
// The fire and the lantern stand apart from the bodies, so they glow over the authored model and its stand-in alike.
const GLOWS: Readonly<Partial<Record<BuildingKind, () => React.JSX.Element>>> = {
  forge: () => <CaptureNullGlow position={[0, 1.0, 0.8]} size={0.4} color="#FF7A1A" intensity={2.6} />,
  watchtower: () => <CaptureNullGlow position={[0, 8.55, 0]} size={0.4} color="#F5D76E" intensity={2.2} />,
};
// The authored models (scripts/art/build-building.py) and three's GLTFLoader load as one lazy chunk; the block
// stand-ins show until then, and stay for any model that fails.
const HubModels = React.lazy(() => import('./HubModels.tsx'));

function Placed({ render }: { render: (kind: BuildingKind) => React.ReactNode }) {
  return HUB_BUILDINGS.map((b, i) => (
    <Static key={i} position={[b.pos[0], 0, b.pos[1]]} rotation={[0, b.rot || 0, 0]}>{render(b.kind)}</Static>
  ));
}
const glow = (kind: BuildingKind) => { const G = GLOWS[kind]; return G ? <G /> : null; };

export const HubRender = React.memo(() => {
  return (
    <group position={[0, HEARTH_TOP + 0.5, 0]}>
      <React.Suspense fallback={<Placed render={blocks} />}>
        <HubModels buildings={HUB_BUILDINGS} fallback={blocks} />
      </React.Suspense>
      <Placed render={glow} />
    </group>
  );
});
