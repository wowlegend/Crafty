// the lens behind the hero, as one plays: AT x,z,heading; a post stands for them
import { useFrame } from '@react-three/fiber';
export default async ({ world }: any) => {
  const at = (p: string) => import(/* @vite-ignore */ p), E = process.env;
  const [{ useGameStore }, { seedClimate, surfaceBlockAt }, { sightline }, { holdWeather }] = await Promise.all(['/src/store/useGameStore.tsx', '/src/world/climate.ts', '/src/render/seeThrough.ts', '/src/render/weatherFront.ts'].map(at)) as any;
  const seed = 12345 + +(E.LAND ?? 7) * 0x100000000; useGameStore.setState({ worldSeed: seed }); seedClimate(seed); holdWeather(E.HOLD ?? 'fair');
  const [x, z, a] = E.AT!.split(',').map(Number) as any, far = +(E.FAR ?? 4.2), g = (p: number, q: number) => surfaceBlockAt(Math.floor(p), Math.floor(q)).groundY;
  const y = g(x, z), ex = x - Math.sin(a) * far, ez = z - Math.cos(a) * far, ey = Math.max(y, g(ex, ez)) + +(E.UP ?? 2);
  const body = { x, y: y + 0.9, z };
  useGameStore.setState({ playerPosition: body, playerRigidBodyRef: { current: { translation: () => body, linvel: () => ({ x: 0, y: 0, z: 0 }) } } } as any);
  const it = await world({ x, z, eye: [ex, ey, ez], look: [x + Math.sin(a) * 3, y + 1.3, z + Math.cos(a) * 3], hour: +(E.HOUR ?? 10), tier: E.TIER ?? 'high' });
  const Hold = () => { useFrame(() => { sightline.value.set(0, 0, -far, 1); }); return <mesh position={[x, y + 0.95, z]} castShadow><capsuleGeometry args={[0.24, 1.25, 6, 16]} /><meshStandardMaterial color="#8c2a2a" roughness={0.9} /></mesh>; };
  return <>{it}<Hold /></>;
};
