// the lens behind the hero, as one plays: AT x,z,heading; a post stands for them
import { useFrame } from '@react-three/fiber';
export default async ({ world }: any) => {
    const at = (p: string) => import(/* @vite-ignore */ p), E = process.env;
  const [{ useGameStore }, { seedClimate, surfaceBlockAt }, { sightline }, { holdWeather }, { underLaw }] = await Promise.all(['/src/store/useGameStore.tsx', '/src/world/climate.ts', '/src/render/seeThrough.ts', '/src/render/weatherFront.ts', '/src/world/law.ts'].map(at)) as any;
  const { feastLight } = await at('/src/render/mood.ts'), { litPlaces } = await at('/src/render/lightPool.tsx');
  const { GAME_UNITS_PER_SECOND: GUPS } = await at('/src/game/dayNight.ts');
  const seed = underLaw(12345 + +(E.LAND ?? 127) * 0x100000000, (E.LAW ?? 'none') as any); useGameStore.setState({ worldSeed: seed }); seedClimate(seed); holdWeather(E.HOLD ?? 'fair');
  let [x, z, a] = E.AT!.split(',').map(Number) as any, Stag: any = null;
  if (E.STAG) { // the stag of light: the hero STAG metres from it, to its side and a little before it, TURN more round it
    const S = await at('/src/world/lightStag.ts'), day = +(E.DAY ?? 1), share = (+(E.HOUR ?? 23) - 6) / 24, seen: any[] = [];
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const r = S.stagIn(Math.floor(x / S.CELL) + i, Math.floor(z / S.CELL) + j, seed, day, (p: number, q: number) => surfaceBlockAt(Math.floor(p), Math.floor(q))); if (r) seen.push(r); }
    const r = seen.sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z))[+(E.NTH ?? 0)], s = r.when((share - 0.6) * 480 + 40), b = s.yaw + Math.PI / 2 + +(E.TURN ?? -0.5);
    console.log('STAG', seen.length, r.key, s.x.toFixed(1), s.z.toFixed(1), s.yaw.toFixed(2), s.walks.toFixed(2)); x = s.x + Math.sin(b) * +E.STAG; z = s.z + Math.cos(b) * +E.STAG; a = Math.atan2(s.x - x, s.z - z); Stag = (await at('/src/render/LightStag.tsx')).LightStag;
  }
  const far = +(E.FAR ?? 4.2), g = (p: number, q: number) => surfaceBlockAt(Math.floor(p), Math.floor(q)).groundY;
  const y = g(x, z), ex = x - Math.sin(a) * far, ez = z - Math.cos(a) * far, ey = Math.max(y, g(ex, ez)) + +(E.UP ?? 2);
  const body = { x, y: y + 0.9, z };
  useGameStore.setState({ submerged: !!E.SUBM, playerPosition: body, playerRigidBodyRef: { current: { translation: () => body, linvel: () => ({ x: 0, y: 0, z: 0 }) } } } as any);
  if (E.WAVE) { const [wx, wz, wa] = E.WAVE.split(',').map(Number) as any, G = await at('/src/render/goldWave.ts'); if (E.WAVE.startsWith('north')) { G.sendFrom(x, z, (await at('/src/world/crown.ts')).wayToCrown()); G.waveLive.age = +E.WAVE.split(',')[1]!; } else { G.sendWave(wx, wz); G.waveLive.age = wa; } }
  if (E.WCLOCK) (await at('/src/world/wandererHere.ts')).wandererLive.clock = +E.WCLOCK;
  const it = await world({ x, z, eye: [ex, ey, ez], look: [x + Math.sin(a) * 3, y + 1.3 + +(E.HEAD ?? 0), z + Math.cos(a) * 3], hour: +(E.HOUR ?? 10), tier: E.TIER ?? 'high' });
  const Party = E.INTO ? (await at('/src/render/Feast.tsx')).Feast : null; let since = +(E.INTO ?? 0) - 6.6, said = 0, step = 0; // the feast's night, INTO seconds since it fell
  const After = () => { useFrame(({ scene }) => { const g = scene.getObjectByName('stag-of-light'); if (g) { g.visible = true; if (!g.userData.held) { g.userData.held = true; Object.defineProperty(g.userData.apart, 'value', { get: () => +E.APART!, set() {} }); } } }); return null; };
  const Hold = () => { useFrame(({ scene }, d) => { if (E.INTO) { const on = !!scene.getObjectByName('fireworks'); if (on) { const w = [+E.INTO - 6, +(E.LIT ?? E.INTO), +E.INTO - 6, +E.INTO]; since = w[Math.min(3, step++)]!; } if (said % 3 === 0) console.log('ON', on); useGameStore.setState({ gameTime: +(E.DAY ?? 1) * 1200 + 600 + since * GUPS, nightCount: 2, isDay: false } as any); if (said++ % 3 === 0) console.log('FEAST', since.toFixed(2), feastLight.much.toFixed(3), JSON.stringify(litPlaces().slice(0, 3).map((l: any) => [l.intensity.toFixed(1), l.distance, l.world.toArray().map(Math.round)]))); } sightline.value.set(0, 0, -far, 1); if (!E.INTO && (E.ECL || E.DAY)) useGameStore.setState({ gameTime: (+(E.DAY ?? 2) + (+(E.HOUR ?? 12) - 6) / 24) * 1200 }); }, -9); if (E.HERO) return null; return <mesh position={[x, y + 0.95, z]} castShadow><capsuleGeometry args={[0.24, 1.25, 6, 16]} /><meshStandardMaterial color="#8c2a2a" roughness={0.9} /></mesh>; };
  let Near: any = null; if (E.STONES) { const { loadedCover } = await at('/src/world/loadedCover.ts'), K = await at('/src/world/coverKinds.ts'); let told = 0; Near = () => { useFrame(() => { if (told++ % 12 || !(loadedCover as any).chunks.size) return; const out: any[] = [];
    const all = (loadedCover as any).chunks ? [...(loadedCover as any).chunks.values()] : [...(loadedCover as any).values?.() ?? []];
    for (const c of all) { const q = c.props ?? c; if (!q?.starts) continue; for (const k of E.STONES.split(',')) { const n = K.COVER_KIND[k]; for (let i = q.starts[n]; i < q.starts[n + 1]; i++) { const d = q.data, o = i * K.PROP_STRIDE; out.push([Math.hypot(d[o] - x, d[o + 2] - z), k, d[o].toFixed(1), d[o + 1].toFixed(1), d[o + 2].toFixed(1), d[o + 3].toFixed(2), 'cap ' + d[o + 11].toFixed(2)]); } } }
    console.log('STONES ' + out.sort((a, b) => a[0] - b[0]).slice(0, 14).map((o) => o.slice(1).join(' ')).join(' | ')); }); return null; }; }
  let Lamps: any = null; if (E.LAMPS) { const L = await at('/src/missions/lanterns/look.ts'), T = await import('three'), s = L.lampStrings([{ a: new T.Vector3(9.5, 53.5, 30), b: new T.Vector3(-22, 74, -14) }, { a: new T.Vector3(-22, 74, -14), b: new T.Vector3(40, 98, -70) }]); for (let i = 0; i < 2; i++) for (const l of [0, 1]) s.burn(l, E.LAMPS === '2' || (E.LAMPS === '3' && l === 0), 2); Lamps = () => <primitive object={s.mesh} />; }
  let Hero: any = null; if (E.HERO) { const [{ loadModel }, { foldFar }, { makeHero, HeroBody }] = await Promise.all(['/src/render/modelLoader.ts', '/src/render/characterInstance.ts', '/src/render/heroBody.tsx'].map(at)) as any, hero = makeHero(foldFar(await loadModel('/src/render/models/hero-' + E.HERO + '.glb')), '#3A6BC8');
    Hero = () => { useFrame(() => { hero.pose(new Float32Array(60), 0, 0.93, 0, 0); hero.loose(1 / 60); hero.root.updateWorldMatrix(true, true); }); return <group position={[x, y, z]} rotation-y={a + +(E.TURN ?? 0)}><HeroBody hero={hero} /></group>; }; }
  return <>{it}{Hero && <Hero />}{Lamps && <Lamps />}{Near && <Near />}<Hold />{Party && <Party />}{Stag && E.APART && <After />}</>;
};
