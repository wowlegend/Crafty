// the lens behind the hero, as one plays: AT x,z,heading; a post stands for them
import { useFrame } from '@react-three/fiber';
export default async ({ world }: any) => {
    const at = (p: string) => import(/* @vite-ignore */ p), E = process.env;
  const [{ useGameStore }, { seedClimate, surfaceBlockAt }, { sightline }, { holdWeather }, { underLaw }] = await Promise.all(['/src/store/useGameStore.tsx', '/src/world/climate.ts', '/src/render/seeThrough.ts', '/src/render/weatherFront.ts', '/src/world/law.ts'].map(at)) as any;
  const { feastLight } = await at('/src/render/mood.ts'), { litPlaces } = await at('/src/render/lightPool.tsx');
  const { GAME_UNITS_PER_SECOND: GUPS } = await at('/src/game/dayNight.ts');
  const seed = underLaw(12345 + +(E.LAND ?? 7) * 0x100000000, (E.LAW ?? 'none') as any); useGameStore.setState({ worldSeed: seed }); seedClimate(seed); holdWeather(E.HOLD ?? 'fair');
  const [x, z, a] = E.AT!.split(',').map(Number) as any, far = +(E.FAR ?? 4.2), g = (p: number, q: number) => surfaceBlockAt(Math.floor(p), Math.floor(q)).groundY;
  const y = g(x, z), ex = x - Math.sin(a) * far, ez = z - Math.cos(a) * far, ey = Math.max(y, g(ex, ez)) + +(E.UP ?? 2);
  const body = { x, y: y + 0.9, z };
  useGameStore.setState({ submerged: !!E.SUBM, playerPosition: body, playerRigidBodyRef: { current: { translation: () => body, linvel: () => ({ x: 0, y: 0, z: 0 }) } } } as any);
  const it = await world({ x, z, eye: [ex, ey, ez], look: [x + Math.sin(a) * 3, y + 1.3 + +(E.HEAD ?? 0), z + Math.cos(a) * 3], hour: +(E.HOUR ?? 10), tier: E.TIER ?? 'high' });
  const Party = E.INTO ? (await at('/src/render/Feast.tsx')).Feast : null; let since = +(E.INTO ?? 0) - 6.6, said = 0, step = 0; // the feast's night, INTO seconds since it fell
  const Hold = () => { useFrame(({ scene }, d) => { if (E.INTO) { const on = !!scene.getObjectByName('fireworks'); if (on) { const w = [+E.INTO - 6, +(E.LIT ?? E.INTO), +E.INTO - 6, +E.INTO]; since = w[Math.min(3, step++)]!; } if (said % 3 === 0) console.log('ON', on); useGameStore.setState({ gameTime: +(E.DAY ?? 1) * 1200 + 600 + since * GUPS, nightCount: 2, isDay: false } as any); if (said++ % 3 === 0) console.log('FEAST', since.toFixed(2), feastLight.much.toFixed(3), JSON.stringify(litPlaces().slice(0, 3).map((l: any) => [l.intensity.toFixed(1), l.distance, l.world.toArray().map(Math.round)]))); } sightline.value.set(0, 0, -far, 1); if (!E.INTO && (E.ECL || E.DAY)) useGameStore.setState({ gameTime: (+(E.DAY ?? 2) + (+(E.HOUR ?? 12) - 6) / 24) * 1200 }); }, -9); return <mesh position={[x, y + 0.95, z]} castShadow><capsuleGeometry args={[0.24, 1.25, 6, 16]} /><meshStandardMaterial color="#8c2a2a" roughness={0.9} /></mesh>; };
  return <>{it}<Hold />{Party && <Party />}</>;
};
