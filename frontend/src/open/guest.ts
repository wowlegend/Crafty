// guest.ts: a player with no screen, for the crowd that tries a world (scripts/cloud/crowd.mjs, player.mjs). It is the game's own friend
// (net/play.ts): what it says is what a page would, and it is held to the same. An AI agent has a door of its own (src/open/body.ts).
import { mobsQuery } from '../ecs/world.ts';
import { isHostile } from '../combat/targeting.ts';
import { setActive } from '../input/inputState.ts';
import { tickWorldClock } from '../game/worldClock.ts';
import { deeds } from '../game/playerDeeds.ts';
import { joinedSave, readWorldPart } from '../net/guestSave.ts';
import { makeLink, type Link } from '../net/link.ts';
import { SPEAKS, type Card } from '../net/messages.ts';
import { createPlay, EYE_OVER_SOLES_M, listsTold } from '../net/play.ts';
import { act, net } from '../net/role.ts';
import { gameMark } from '../net/sameGame.ts';
import { SHARED_STATE } from '../net/shared.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { columnSurface } from '../world/columnSurface.ts';
import { makeWorldNoise } from '../world/worldNoise.ts';
import { makeLand } from './land.ts';

export { makeLink, act };
export type { Link };

/** Say hello over `link` and stand in the world. `who` is this player's own, and told to nobody. */
export async function enter(link: Link, card: Card, who: string) {
  const store = useGameStore, S = store.getState;
  const w = await new Promise<Record<string, any>>((done, no) => { link.onMessage = (m) => { link.onMessage = null; done(m); }; link.onClose = () => no(new Error('the door closed')); link.send({ t: 'hello', v: SPEAKS, g: gameMark(listsTold()), who, card }); });
  if (w.t !== 'welcome') throw new Error(`not let in: ${w.why}`);
  const world = readWorldPart(w.world, SHARED_STATE)!;
  const at = { ...w.at } as { x: number; y: number; z: number };
  S().loadWorldData(joinedSave({}, world, at, 'open') as never); // as a page does it (net/boot.tsx): what loading makes of a world is part of what is tried
  const land = makeLand(S().worldSeed);
  const place = () => ({ position: { x: at.x, y: at.y + EYE_OVER_SOLES_M, z: at.z }, rotation: { x: 0, y: 0, z: 0 }, getWorldDirection: () => ({ x: 0, y: 0, z: -1 }) });
  const camera = place();
  store.setState({
    gameStarted: true, gameCamera: camera as never,
    getMobFloor: land.floor, getMobGroundLevel: land.top, getGroundRev: land.rev,
    terrainWorker: { postMessage: (m: { type: string; payload: { cells: [number, number, number, number | null][] } }) => { if (m.type === 'friend_edits') land.heard(m.payload.cells); } } as unknown as Worker,
  });
  land.heard([...S().worldBlocks].map(([k, v]) => { const [x, y, z] = k.split('_').map(Number); return [x, y, z, v]; }));
  setActive(true);
  let unseen: ReadonlySet<number> = new Set();
  let linked: string | null = null, copies = (w.copies ?? null) as [at: number, blocks: number][] | null;
  const play = createPlay({ host: false, card, changed(_, hidden) { unseen = hidden; }, led: { renamed: (name) => { linked = name; }, copied: (now) => { copies = now; } } });
  play.enter(link, { id: w.id, players: w.players, state: w.state });
  play.here();
  return {
    id: w.id as number, world: w.name as string, at, S, land, play,
    /** What the server said its land is made of, as it said it: { worldSeed, ringAt, cavesShut }. */
    said: w.world.game_state as { worldSeed: number; ringAt: unknown; cavesShut: unknown },
    /** Where the ground this player stands on is not the server's, or null: looked for as far out as the land has room for mountains. */
    apart() {
      const { said } = this, theirs = makeWorldNoise(said.worldSeed).noise2D, mine = makeWorldNoise(S().worldSeed).noise2D;
      let worst = 0, where = null;
      for (let x = -1500; x <= 1500; x += 50) for (let z = -1500; z <= 1500; z += 50) { const d = Math.abs(columnSurface(theirs, x, z).groundY - columnSurface(mine, x, z).groundY); if (d > worst) { worst = d; where = `${d.toFixed(1)} m apart at ${x}, ${z}`; } }
      const { ringAt, cavesShut } = S();
      return where ?? (JSON.stringify([ringAt, cavesShut]) === JSON.stringify([said.ringAt, said.cavesShut]) ? null : 'the ring or the caves are not where the server has them');
    },
    /** The new link of the village they are in, as they were told it; and the hours of its copies, for whoever started it. */
    linked: () => linked, copies: () => copies,
    friends: () => play.friends,
    /** How high somebody's soles are over the ground this player has there, metres. */
    over: (f: { x: number; y: number; z: number }) => f.y - EYE_OVER_SOLES_M - (land.top(f.x, f.z) ?? NaN),
    hides: (id: number) => unseen.has(id),
    mobs: () => mobsQuery.entities.filter((e) => e.health > 0),
    foes: () => mobsQuery.entities.filter((e) => e.health > 0 && isHostile(e)),
    /** Move the body to (x, z), feet on the ground. */
    stand(x: number, z: number) { at.x = x; at.z = z; const y = land.floor(x, z, at.y); if (y !== null && Number.isFinite(y)) at.y = y; camera.position.x = x; camera.position.z = z; camera.position.y = at.y + EYE_OVER_SOLES_M; },
    swing() { deeds.swings = ((deeds.swings ?? 0) + 1) & 255; },
    strike(id: number, damage: number) { const e = mobsQuery.entities.find((m) => m.id === id); if (e) net.hit?.(e, damage, 'physical', 'player', false); },
    set(key: string, block: number) { const next = new Map(S().worldBlocks); next.set(key, block); S().setWorldBlocks(next); },
    tick() { tickWorldClock(); play.tick(); },
  };
}
