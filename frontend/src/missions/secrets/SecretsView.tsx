import { surfaceBlockAt } from '../../world/climate.ts';
// SecretsView.tsx: what is drawn of the statues' secrets (secrets.ts), each by its own kind, for those in sight.
import { useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Rainbows } from './BowView.tsx';
import { Storms } from './GyreView.tsx';
import { LeapingCarp } from './CarpView.tsx';
import { SunkenShips } from './DeepsView.tsx';
import { GhostWhales } from './GhostWhales.tsx';
import { IsleScene } from './IsleView.tsx';
import { KingSecret } from './KingView.tsx';
import { KnightSecret } from './KnightView.tsx';
import { LionsSecret } from './LionsView.tsx';
import { LoftSecret } from './LoftView.tsx';
import { OwlSecret } from './OwlView.tsx';
import { FrozenBays } from './ListenerView.tsx';
import { BlueGrottos } from './GrottoView.tsx';
import { SkullSecret } from './SkullView.tsx';
import { SleeperSecret } from './SleeperView.tsx';
import { SpiritSecret } from './SpiritView.tsx';
import { StandsScene } from './StandsView.tsx';
import { FallingStars } from './StarsView.tsx';
import type { Secrets } from './secrets.ts';

const VIEWS = { owl: OwlSecret, king: KingSecret, head: SleeperSecret, guardian: KnightSecret, gate: LionsSecret, spirit: SpiritSecret, skull: SkullSecret, loft: LoftSecret } as const;

const Q = { key: 'here', kind: 'sand' as const, x: -350, z: -533, turn: 0 }, LIST = [Q], HERE = { near: () => LIST, at: () => ({ x: -350, y: surfaceBlockAt(-350, -533).groundY, z: -533 }), shows: () => 1, has: () => true, thick: () => 0 };
export function SecretsScene({ secrets }: { secrets: Secrets }) {
  const [near, setNear] = useState(secrets.near);
  useFrame(() => { if (secrets.near() !== near) setNear(secrets.near()); });
  return <><GhostWhales /><FallingStars stars={secrets.stars} /><Rainbows bows={secrets.bow} /><Storms gyres={HERE} /><LeapingCarp carp={secrets.carp} /><SunkenShips deeps={secrets.deeps} /><BlueGrottos grotto={secrets.grotto} /><FrozenBays listener={secrets.listener} /><IsleScene isle={secrets.isle} /><StandsScene stands={secrets.stands} />{near.map((s) => { const View = VIEWS[s.kind as keyof typeof VIEWS] as (typeof VIEWS)[keyof typeof VIEWS] | undefined; return View && <View key={`${s.key} ${s.x} ${s.y}`} at={s} secrets={secrets} />; })}</>;
}
