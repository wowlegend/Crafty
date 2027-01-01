// Bonds, the runes with a price and the second way to fight: what the book makes of them, and what each does to a crowd.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { playerBlow } from '../combat/damage.ts';
import type { Mob } from '../ecs/entity.ts';
import { alliesQuery, ecs, mobsQuery } from '../ecs/world.ts';
import { mobEntity } from '../game/mobTypes.ts';
import { deeds as feet } from '../game/playerDeeds.ts';
import { FORM_DURATION_SEC, makeTransformState } from '../game/beastTransform.ts';
import { playNow, tickWorldClock, worldNow } from '../game/worldClock.ts';
import { GameMethods } from '../GameMethods.ts';
import { feedForm, stepRoar } from '../player/roar.ts';
import type { Frame, Self } from '../player/self.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { throughTrait } from '../systems/traitFight.ts';
import { inFlight, isLoose, stepBodies } from './bodies.ts';
import { atLevel, bondsOf, choose, gain, heartsOf, layDown, liveBook, newBook, offerOf, offered, stirOf, swap, wearHeart, wearRune, winHeart, type Book } from './book.ts';
import { coat, nobodyThere } from './bondDeeds.ts';
import { BONDS, type Bond } from './bonds.ts';
import { awake, build, cursed } from './build.ts';
import { stepCarry } from './carry.ts';
import { emptyBlade, lightBlade } from './caster.ts';
import { guarded } from './curseDeeds.ts';
import { isCurse, type Curse } from './curses.ts';
import { world } from './deeds.ts';
import { eye } from './eye.ts';
import { THIMBLE, form, hide, strides } from './form.ts';
import { shades, stepFields, twisters } from './fields.ts';
import { clearMoments, dodging, done, down, killed, meets, met, stepMoments, thrown } from './moments.ts';
import { bonds } from './on.ts';
import { runeOf, type Family, type Rune } from './runes.ts';
import { press, stepFlights } from './spells.ts';
import { clearStage, flights, runDue } from './stage.ts';
import { touch } from './states.ts';
import { heartsBy, wokenBy } from './stones/waking.ts';

const seeded = (n: number) => () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
/** A book of `runes`, each in its place. */
const bookOf = (...runes: Rune[]): Book => runes.reduce((b, r) => gain(b, r, 12), newBook());
const two = (f: Family, g: Family): Rune[] => [runeOf(f, 'blow'), runeOf(f, 'heavy'), runeOf(g, 'spell'), runeOf(g, 'dodge')];
beforeAll(() => { bonds.on = true; });
afterAll(() => { bonds.on = false; });

describe('the book', () => {
  it('two of one family and two of another wake their bond, and it is written down for good', () => {
    let b = bookOf(...two('steel', 'weave'));
    expect(bondsOf(b)).toEqual(['steel-weave']);
    b = wearRune(b, 'blow', null);
    expect(bondsOf(b)).toEqual([]);
    expect(liveBook(JSON.parse(JSON.stringify(b)))!.known).toEqual(['steel-weave']);
  });
  it('every pair has one', () => {
    for (const b of BONDS) expect(bondsOf(bookOf(...two(...(b.split('-') as [Family, Family]))))).toEqual([b]);
  });
  it('a rune found three times counts as two: for a bond, and for a Heart', () => {
    let b = bookOf(runeOf('pull', 'blow'), runeOf('wild', 'heavy'), runeOf('wild', 'spell'));
    expect(bondsOf(b)).toEqual([]);
    b = gain(gain(b, 'pull-blow', 12), 'pull-blow', 12);
    expect(bondsOf(b)).toEqual(['pull-wild']);
    b = gain(b, 'pull-guard', 12);
    expect(heartsOf(b)).toContain('void');
    expect(b.heart).toBe('void');
  });
  it('a stone says what taking it would wake, what it would put to sleep, and whose place it takes', () => {
    const b = bookOf(runeOf('steel', 'blow'), runeOf('steel', 'heavy'), runeOf('many', 'spell'));
    expect(stirOf(b, 'many-dodge', 12)).toEqual({ heart: null, wakes: ['steel-many'], sleeps: [], instead: null });
    const woke = gain(b, 'many-dodge', 12);
    expect(stirOf(woke, 'pull-blow', 12)).toEqual({ heart: null, wakes: [], sleeps: ['steel-many'], instead: 'steel-blow' });
    expect(stirOf(b, 'steel-kill', 12).heart).toBe('blade');
  });
  it('a Heart won from a boss stays on when three runes would wake another, and nobody is told that one woke', () => {
    const b: Book = { ...wearHeart(winHeart(bookOf(runeOf('steel', 'blow'), runeOf('steel', 'heavy')), 'dragon'), 'dragon'), owed: ['any'], offer: ['steel-dodge'] };
    expect(stirOf(b, 'steel-dodge', 12).heart).toBeNull();
    const next = choose(b, 'steel-dodge', 12);
    expect([next.heart, wokenBy({ runeBook: next }, { runeBook: b }), heartsBy({ runeBook: next }, { runeBook: b })]).toEqual(['dragon', [], [{ h: 'blade', worn: false }]]);
    const beast: Book = { ...b, heart: 'beast' };
    expect(wokenBy({ runeBook: choose(beast, 'steel-dodge', 12) }, { runeBook: beast })).toEqual([{ kind: 'heart', id: 'blade' }]);
  });
  it('who cannot dodge is told what has no use then, whichever of the two comes first', () => {
    const b = bookOf(runeOf('pull', 'blow'), runeOf('pull', 'dodge'), runeOf('wild', 'heavy'), runeOf('wild', 'spell')), before = bookOf(runeOf('pull', 'blow'), runeOf('wild', 'heavy'), runeOf('wild', 'spell'));
    expect(stirOf(b, 'rooted', 12).idle).toEqual(['pull-dodge', 'pull-wild']);
    expect(stirOf({ ...before, curses: ['rooted'] }, 'pull-guard', 12)).toMatchObject({ wakes: [], idle: ['pull-wild'] });
    expect(stirOf({ ...before, curses: ['ash'] }, 'pull-guard', 12)).toEqual({ heart: null, wakes: ['pull-wild'], sleeps: [], instead: null });
  });
  it('one of the three would wake something wherever one can', () => {
    const b: Book = { ...bookOf(runeOf('steel', 'blow'), runeOf('steel', 'heavy'), runeOf('pull', 'spell')), owed: ['any'] };
    for (let i = 1; i < 40; i++) expect(offerOf(b, 4, seeded(i)).some((c) => { const s = stirOf(b, c, 4); return s.heart || s.wakes.length; })).toBe(true);
  });
  it('from level five about one choice in four has one with a price, never the same twice, and no more than two are borne', () => {
    let n = 0;
    for (let i = 1; i <= 400; i++) if (offerOf({ ...newBook(), owed: ['any'] }, 9, seeded(i * 7)).some(isCurse)) n += 1;
    expect(n / 400).toBeGreaterThan(0.17);
    expect(n / 400).toBeLessThan(0.33);
    for (let i = 1; i <= 100; i++) expect(offerOf({ ...newBook(), owed: ['any'] }, 4, seeded(i * 7)).some(isCurse)).toBe(false);
    let b: Book = { ...atLevel(newBook(), 1, 90) };
    const r = seeded(5);
    for (;;) { b = offered(b, 90, r); if (!b.offer) break; b = choose(b, b.offer.find(isCurse) ?? b.offer[0], 90); }
    expect(b.curses).toHaveLength(2);
    expect(new Set(b.curses).size).toBe(2);
  });
  it('one with a price is laid down again, and the choice it took comes back', () => {
    const b = choose({ ...newBook(), owed: ['any'], offer: ['ash', 'steel-blow', 'weave-heavy'] }, 'ash', 9);
    expect(b).toMatchObject({ curses: ['ash'], owed: [], offer: null });
    expect(liveBook(JSON.parse(JSON.stringify(b)))!.curses).toEqual(['ash']);
    expect(layDown(b, 'ash', 9)).toMatchObject({ curses: [], owed: ['any'] });
  });
  it('the other way is made of what is owned and not worn, and both ways are kept through a save', () => {
    let b = bookOf(...two('steel', 'weave'));
    for (const r of ['pull-blow', 'pull-heavy', 'many-spell', 'many-dodge'] as const) b = gain(b, r, 12);
    const was = b.worn;
    b = swap(b, 12);
    expect(bondsOf(b)).toEqual(['pull-many']);
    b = swap(liveBook(JSON.parse(JSON.stringify(b)))!, 12);
    expect(b.worn).toEqual(was);
    expect(b.aside!.worn.blow).toBe('pull-blow');
  });
  it('a book from before has none of it, and nonsense in one is nothing', () => {
    const old = liveBook({ open: ['fire'], owned: { 'steel-blow': 1 }, worn: { blow: 'steel-blow' }, heart: 'beast', won: [], owed: ['any'], offer: ['steel-kill'] })!;
    expect(old).not.toHaveProperty('curses');
    expect(old).not.toHaveProperty('aside');
    expect(liveBook({ curses: ['ash', 'gold', 3], known: ['a-b', 'steel-weave'], aside: { worn: { blow: 'wild-blow' }, heart: 'nobody' } })).toMatchObject({ curses: ['ash'], known: ['steel-weave'], aside: { worn: {}, heart: 'beast' } });
  });
});

const S = () => useGameStore.getState();
let me = { x: 0, y: 20.9, z: 0 }, id = 0;
const pass = (seconds: number, each?: () => void) => { for (let t = 0; t < seconds; t += 0.033) { vi.advanceTimersByTime(33); tickWorldClock(); each?.(); stepCarry(); stepMoments(0.033); stepFields(0.033); stepFlights(0.033); stepBodies(0.033, world); runDue(); } };
const husk = (x: number, z: number): Mob => ecs.add({ ...mobEntity('zombie', ++id, new THREE.Vector3(x, 20.5, z)), health: 5000, maxHealth: 100 } as Mob);
const lost = (e: Mob) => 5000 - e.health;
const blow = (o: object = {}) => ({ heavy: false, finisher: false, step: 1, moves: {}, from: { x: me.x, y: me.y, z: me.z }, dir: new THREE.Vector3(0, 0, -1), ...o }) as never;
/** Strike `e` as the blade does. */
const strikes = (e: Mob | null, o: object = {}) => { const b = blow(o); if (down(b)) return; if (e) { meets(e, { x: 0, z: -1 }); met(e, { x: 0, z: -1 }); } done(!!e); };
const wearBond = (b: Bond) => { build.bonds = [b]; };

describe('in a fight', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance', 'Date', 'setTimeout'] });
    useGameStore.setState({ hitstopUntil: 0, hitstopStart: 0, hitstopFrozenTotal: 0, slowMoStart: 0, slowMoLostTotal: 0 });
    tickWorldClock();
    emptyBlade();
    me = { x: 0, y: 20.9, z: 0 };
    Object.assign(build, { worn: {}, tier: {}, heart: 'beast', bonds: [], curses: [], relic: null });
    useGameStore.setState({ maxHealth: 100, playerHealth: 100, mana: 500, maxMana: 500, isAlive: true, ember: 0,
      playerRigidBodyRef: { current: { translation: () => me } } as never, getMobFloor: (() => 20) as never, getMobGroundLevel: (() => 20) as never });
    GameMethods.damageMob = ((mob: number, damage: number) => { const e = mobsQuery.entities.find((m) => m.id === mob); if (e) e.health -= damage; return e ?? null; }) as never;
    GameMethods.carry = ((p: typeof me) => { me = { ...p }; }) as never;
    eye.at.set(0, 21.6, 0); eye.dir.set(0, 0, -1); eye.hand.set(0, 21, -0.5);
  });
  afterEach(() => {
    clearMoments(); clearStage();
    for (const e of [...mobsQuery.entities, ...alliesQuery.entities]) ecs.remove(e);
    delete GameMethods.damageMob; delete GameMethods.carry;
    Object.assign(awake, { heart: null, until: 0 });
    build.bonds = []; build.curses = [];
    vi.useRealTimers();
  });

  it('Wheel: every third blow it goes out through those behind the first, and is home again', () => {
    wearBond('steel-weave');
    const near = husk(0, -2), far = husk(0, -7);
    lightBlade('fire');
    strikes(near); strikes(near);
    expect(flights).toHaveLength(0);
    strikes(near);
    expect(flights).toMatchObject([{ kind: 'wheel' }]);
    pass(1.6);
    expect(lost(far)).toBeGreaterThan(0);
    expect(flights).toHaveLength(0);
  });
  it('what the body itself does breaks a shield that spells break on, whatever the blade holds: the giant\'s blow, the slam, the leap and the reel', () => {
    GameMethods.damageMob = ((id: number, damage: number, type: never, source: never) => { const e = mobsQuery.entities.find((m) => m.id === id)!, got = throughTrait(e, damage, type, source, playerBlow(S())); e.health -= got; return got > 0 ? e : null; }) as never;
    const shield = (z: number, act: () => void) => {
      const e = husk(0, z);
      Object.assign(e, { trait: 'ward', rotation: 0 }); // it looks at the player
      lightBlade('fire');
      expect(down(blow({ heavy: true }))).toBe(true);
      act();
      const { trait } = e;
      clearMoments(); ecs.remove(e);
      me = { x: 0, y: 20.9, z: 0 };
      Object.assign(build, { worn: {}, bonds: [] });
      return trait;
    };
    Object.assign(awake, { heart: 'giant', from: worldNow(), until: worldNow() + 9000 });
    expect(shield(-4, () => pass(0.8))).toBeNull();
    build.worn = { heavy: 'wild' };
    expect(shield(-8, () => pass(0.8))).toBeNull();
    wearBond('steel-pull');
    expect(shield(-11, () => pass(0.8))).toBeNull();
    build.worn = { heavy: 'steel' };
    me = { x: 0, y: 24, z: 0 }; feet.grounded = false;
    expect(shield(-3, () => { me = { x: 0, y: 20.9, z: 0 }; feet.grounded = true; pass(0.2); })).toBeNull();
  });
  it('Reel: a heavy at one out of reach brings it to the blade; one in reach is struck as ever', () => {
    wearBond('steel-pull');
    const far = husk(0, -11);
    strikes(null, { heavy: true });
    pass(0.5);
    expect(Math.hypot(far.position.x - me.x, far.position.z - me.z)).toBeLessThan(4);
    expect(lost(far)).toBeGreaterThan(0);
    clearMoments();
    ecs.remove(far);
    const near = husk(0, -2);
    expect(down(blow({ heavy: true }))).toBe(false);
    expect(lost(near)).toBe(0);
  });
  it('Reel leaves a heavy alone that another power has taken: the slam out of the air pulls nobody in', () => {
    wearBond('steel-pull'); build.worn = { heavy: 'steel' };
    const far = husk(0, -11);
    me = { x: 0, y: 23.5, z: 0 }; feet.grounded = false;
    expect(down(blow({ heavy: true }))).toBe(true);
    pass(0.4);
    feet.grounded = true;
    expect(far.position.z).toBeCloseTo(-11, 0);
  });
  it('Rampage: the last blow of a string goes on to the next two, and stops when there is nobody', () => {
    wearBond('steel-wild');
    const all = [husk(0, -2), husk(4, -4), husk(-3, -6)];
    strikes(all[0], { finisher: true, step: 3 });
    pass(1.5);
    expect(all.filter((e) => lost(e) > 0)).toHaveLength(3);
  });
  it('Nobody There: the first blow finds a shade that strikes back, the next is felt, and it rests', () => {
    wearBond('steel-many');
    const e = husk(0, -2);
    expect(nobodyThere()).toBe(true);
    expect(nobodyThere()).toBe(false);
    pass(0.5);
    expect(lost(e)).toBeGreaterThan(0);
    expect(me.z).toBeGreaterThan(1);
    pass(9);
    expect(nobodyThere()).toBe(true);
  });
  it('Twister: what a heavy bursts gets up, walks to the next and takes it off its feet', () => {
    wearBond('weave-pull');
    const e = husk(0, -2), next = husk(5, -6);
    touch(e, 'fire', world, 'player', 1);
    strikes(e, { heavy: true });
    expect(twisters).toMatchObject([{ el: 'fire' }]);
    let up = false;
    pass(3, () => { up ||= isLoose(next); });
    expect(up).toBe(true);
    pass(4);
    expect(twisters).toHaveLength(0);
  });
  it('Wildfire: the element of whom you strike is caught, and whoever is run into falls and has it', () => {
    wearBond('weave-wild');
    const e = husk(0, -2), next = husk(0, 6);
    strikes(e);
    expect(coat.el).toBeNull();
    touch(e, 'fire', world, 'player', 1);
    strikes(e);
    expect(coat.el).toBe('fire');
    pass(1.2, () => { me.z += 0.25; });
    expect(lost(next)).toBeGreaterThan(0);
    expect(next.burnUntil).toBeGreaterThan(worldNow());
    pass(6);
    expect(coat.el).toBeNull();
  });
  it('Duet: a spell is answered by a shade with the next element', () => {
    wearBond('weave-many');
    husk(0, -8);
    thrown('frost');
    expect(shades).toMatchObject([{ act: 'cast', el: 'fire' }]);
    pass(0.6);
    expect(flights.some((f) => f.el === 'fire')).toBe(true);
  });
  it('Landslide: who is near comes along with the dodge and flies on at its end', () => {
    wearBond('pull-wild');
    const e = husk(0, -2), far = husk(0, -9);
    dodging(true);
    pass(0.3, () => { me.z -= 0.2; dodging(true); });
    dodging(false);
    expect(inFlight(e)).toBe(true);
    pass(1.2);
    expect(e.position.z).toBeLessThan(-6);
    expect(lost(far)).toBeGreaterThan(0);
  });
  it('Catch: who is thrown is caught twice and thrown again', () => {
    wearBond('pull-many');
    pass(0.1);
    const e = husk(0, -2);
    husk(6, -10);
    husk(-6, -12);
    world.fling(e, { x: 0, z: -1 }, 'player', 1);
    let most = 0;
    pass(2, () => { most = Math.max(most, shades.length); });
    expect(most).toBeGreaterThan(0);
    expect(inFlight(e)).toBe(false);
  });
  it('Hunt: hounds leap out of the last blow, go from one to the next, and are gone', () => {
    wearBond('wild-many');
    const all = [husk(0, -2), husk(3, -8), husk(-4, -7)];
    strikes(all[0], { finisher: true, step: 3 });
    expect(flights).toMatchObject([{ kind: 'beast' }]);
    pass(3);
    expect(all.filter((e) => lost(e) > 0).length).toBeGreaterThan(1);
    pass(5);
    expect(flights).toHaveLength(0);
  });
  it('a bond taken off lets go of what it had', () => {
    wearBond('wild-many');
    strikes(husk(0, -2), { finisher: true, step: 3 });
    clearMoments();
    pass(0.1);
    expect(flights).toHaveLength(0);
  });

  const bears = (...c: Curse[]) => { build.curses = c; expect(cursed(c[0])).toBe(true); };
  it('Blood Price: a spell takes life and no mana, comes twice, and never takes the last of it', () => {
    bears('blood');
    GameMethods.castPose = (() => {}) as never;
    husk(0, -12);
    press('fire');
    expect(S().mana).toBe(500);
    expect(S().playerHealth).toBeLessThan(100);
    pass(0.3);
    expect(flights.filter((f) => f.kind === 'ball')).toHaveLength(2);
    useGameStore.setState({ playerHealth: 2 });
    pass(0.4);
    press('fire');
    expect(S().playerHealth).toBe(2);
    delete GameMethods.castPose;
  });
  it('Cold Ash: a kill heals', () => {
    bears('ash');
    useGameStore.setState({ playerHealth: 40 });
    killed(husk(0, -2));
    expect(S().playerHealth).toBe(54);
  });
  it('Giant\'s Arm: everyone round where it lands is thrown, and at the empty air it costs a tenth', () => {
    bears('arm');
    const all = [husk(1, -3), husk(-2, -5)];
    strikes(null, { heavy: true });
    pass(0.2);
    expect(all.every((e) => lost(e) > 0)).toBe(true);
    expect(S().playerHealth).toBe(100);
    for (const e of all) e.position.set(60, 20.5, 60);
    strikes(null, { heavy: true });
    pass(0.2);
    expect(S().playerHealth).toBe(90);
  });
  it('Giant\'s Arm: whoever meets a guardian in its crust with it, or a bell, has met something', () => {
    bears('arm');
    Object.assign(husk(0, -2), { crusted: true });
    down(blow({ heavy: true })); done(true);
    pass(0.2);
    expect(S().playerHealth).toBe(100);
  });
  it('Followed: lightning falls where the player stood, on whoever is there now', () => {
    bears('followed');
    const e = husk(1, -1), damage = vi.fn();
    const was = S().damagePlayer;
    useGameStore.setState({ damagePlayer: damage });
    pass(0.2);
    me = { ...me, z: 9 };
    pass(1.2);
    expect(lost(e)).toBeGreaterThan(0);
    expect(damage).not.toHaveBeenCalled();
    pass(6);
    expect(damage).toHaveBeenCalled();
    useGameStore.setState({ damagePlayer: was });
  });
  it('Thimble: quick and easily hurt on their own feet, and a beast is as big, as slow and as tough as any', () => {
    bears('small');
    pass(2);
    expect([form.tall, strides()!.moveMult > 1, hide() > 1]).toEqual([THIMBLE, true, true]);
    useGameStore.setState({ beastFormActive: true, activeBeastForm: 'arcane' });
    pass(1);
    expect([strides(), hide()]).toEqual([null, 1]);
    useGameStore.setState({ beastFormActive: false, activeBeastForm: null });
  });
  it('Hungry Heart: it eats while there is anybody to feed it with, and a kill keeps it awake', () => {
    bears('hungry');
    Object.assign(awake, { heart: 'blade', from: worldNow(), until: worldNow() + 1500 });
    pass(1);
    expect(S().playerHealth).toBe(100); // alone with its cards, nobody is eaten
    husk(6, -14);
    Object.assign(awake, { heart: 'blade', from: worldNow(), until: worldNow() + 1500 });
    pass(1);
    expect(S().playerHealth).toBeLessThan(100);
    killed(husk(0, -2));
    pass(4);
    expect(awake.heart).toBe('blade');
    pass(4);
    expect(awake.heart).toBeNull();
  });
  it('Hungry Heart: the beast is fed and eats as any other Heart', () => {
    bears('hungry');
    husk(6, -14);
    const p = { roar: makeTransformState() } as Self, f = { input: {}, live: true } as Frame;
    const frame = () => { f.verbNow = playNow() / 1000; stepRoar(p, f); };
    GameMethods.feedForm = (sec) => feedForm(p, sec);
    p.roar.activeSince = playNow() / 1000;
    useGameStore.setState({ beastFormActive: true, activeBeastForm: 'fire' });
    pass(FORM_DURATION_SEC - 1, frame);
    expect(S().playerHealth).toBeLessThan(80);
    killed(husk(0, -2));
    pass(6, frame);
    expect(S().beastFormActive).toBe(true);
    pass(2, frame);
    expect(S().beastFormActive).toBe(false);
    delete GameMethods.feedForm;
  });
  it('Planted Feet: what the guard stops is thrown back, and nobody else\'s guard does it', () => {
    const e = husk(0, -2);
    guarded(e);
    expect(lost(e)).toBe(0);
    bears('rooted');
    guarded(e);
    expect(lost(e)).toBeGreaterThan(0);
    expect(inFlight(e)).toBe(true);
  });
});
