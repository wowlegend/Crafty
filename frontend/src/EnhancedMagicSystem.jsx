import React, { useRef, useState, useEffect, useCallback } from 'react';
import { floorUnderPoint } from './game/mobFloor.js';
import { consumeImbueCast } from './game/elemancerChannel';
import { requestZone } from './game/elemancerChannel';
import { useFrame } from '@react-three/fiber';
import { GameMethods } from './GameMethods';
import { useGameStore } from './store/useGameStore';
import { hitstopForHit } from './game/hitstop.js';
import { useGameSounds } from './SoundManager';
import { SPELL_MANA_COSTS } from './GameSystems';
import { solveSpellDamage } from './utils/combat';
import { resolveCastBaseDamage, resolveCastManaCost } from './utils/spellCast';
import { projectileGravity, projectileGrounded, advanceProjectile } from './game/projectilePhysics';
import { freezeSlowMult } from './game/freeze';
import { SPELL_TYPES, spellTypeOf } from './game/spells';
import { spellOnDragon, SPELL_DRAGON_REACH } from './game/bossCombat.js';
import { net } from './net/role.js';
import { solveChainTargets } from './game/chainLightning';
import { SPARK_PROFILE } from './game/spellVisualProfiles';
import { isCaptureMode } from './devtest/captureMode';
import { notifyDenied } from './ui/denyToast';
import * as THREE from 'three';
import { onceRetrying } from './ui/panels/lazyPanels.js';
import { chainArcPoints } from './game/chainArc';
import { makeBurnManager } from './game/burnManager';
import { worldDelta } from './game/worldClock.js';
import { registerTestHook } from './devtest/testBridge.js';
import { mobsQuery } from './ecs/world';
import { isHostile } from './combat/targeting';
import { simStream } from './game/simRandom.js';

const _boss = new THREE.Vector3();

const SPELLS = simStream('spells');

// The spell effects (render/spellVfx.jsx: the projectiles, the impact pops, the cast telegraphs, the chain arcs) are
// drawn only once a spell is cast, so they ride their own chunk, fetched when this system mounts, before the world is
// built, and kept out of the boot chunk (W3-A C0; scripts/ci/bundle-budget.mjs holds the marker). Until it arrives,
// a cast still deals its damage (that lives here) and draws nothing. A failed fetch is tried again on the next cast.
let spellVfx = null;
const loadSpellVfx = onceRetrying(() => import('./render/spellVfx').then((m) => (spellVfx = m)));

// An imbued impact asks for its zone with the imbue's verb numbers (game/verbMods.js): how many hostiles it leaps to
// (imbueChain) and how wide it paints (zoneRadiusMult).
function requestImbuedZone(projectile) {
  const mods = useGameStore.getState().getVerbMods();
  // On the ground under where it met something, which may be a monster's chest.
  const { x, y, z } = projectile.position, s = useGameStore.getState();
  const floor = floorUnderPoint(s.getMobFloor, s.getMobGroundLevel, x, z, y);
  const pos = { x, y: Number.isFinite(floor) ? floor : y, z };
  requestZone({ kind: projectile.imbueKind, pos, chain: mods.imbueChain, radiusMult: mods.zoneRadiusMult });
  GameMethods.cataclysm?.(projectile.imbueKind, pos);
}

// The spell quests count spells, not hits: a bolt that pierces three enemies, or arcs through them, is one spell landed.
const countLanding = (projectile) => {
  if (projectile.landedOnEnemy) return;
  projectile.landedOnEnemy = true;
  useGameStore.getState().onSpellHit?.();
};

export const EnhancedMagicSystem = React.memo(function EnhancedMagicSystemRender() {
  // New functions every render: read through a ref, or each render would install the casts below in the store again.
  const sounds = useRef(null);
  sounds.current = useGameSounds();
  const [projectiles, setProjectiles] = useState([]);
  const [spellImpacts, setSpellImpacts] = useState([]);
  const [chainArcs, setChainArcs] = useState([]); // chain-lightning inter-target bolts (transient)
  const [telegraphs, setTelegraphs] = useState([]); // S1-D-M2: cast-start rune-circle pops
  const [vfx, setVfx] = useState(spellVfx);
  const casting = projectiles.length > 0 || telegraphs.length > 0;
  useEffect(() => {
    if (!vfx) loadSpellVfx().then(setVfx).catch(() => {});
  }, [vfx, casting]);
  const projectileId = useRef(0);
  const impactId = useRef(0);
  const arcId = useRef(0);
  const telegraphId = useRef(0);

  const projectilesRef = useRef([]);
  const projectilesDirty = useRef(false);
  // DEV only: where the last few spells ENDED, and what ended them (the readSpentProjectiles hook below).
  const spentRef = useRef([]);
  // DEV only: the last few chain hops — which mob each arc went to and the point it was drawn to (readChainArcs).
  const chainRef = useRef([]);


  // The fire burns tick only when this component's frame loop pumps them (the useFrame below), so none outlives it;
  // stopAll on unmount also drops any still active.
  const burnManagerRef = useRef(null);
  if (!burnManagerRef.current) burnManagerRef.current = makeBurnManager();
  useEffect(() => () => burnManagerRef.current?.stopAll(), []);
  // DEV: the live spells, read-only, for the mob-floor E2E (R7.9) — a cast under a roof must FLY, and only the
  // projectile's own path can show it. A copy, so a spec cannot mutate one through it. No-op in prod.
  // readSpentProjectiles is the other half: WHERE each of the last 16 spells ended and WHAT ended it ('ground',
  // 'age', 'mob', 'boss'). Sampling the live list once per rendered frame cannot see a flight that one frame holds:
  // on CI's software renderer the traces show 4.7-11.2 s between rendered frames around the cast, longer than a
  // fireball's whole 3 s life, and the spec read "burst after 0.0 m (1 frames)" whatever the spell had done inside
  // that frame (CI runs 40499349776, 40517958583). The end point is the spell's own record; no frame rate hides it.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    registerTestHook('readProjectiles', () => projectilesRef.current.map((p) => ({
      id: p.id, type: p.type, age: p.age, x: p.position.x, y: p.position.y, z: p.position.z, imbueKind: p.imbueKind ?? null,
    })));
    registerTestHook('readSpentProjectiles', () => spentRef.current.map((s) => ({ ...s })));
    registerTestHook('readChainArcs', () => chainRef.current.map((c) => ({ ...c })));
    registerTestHook('readImpactPools', () => spellVfx?.impactPoolsLive() ?? null);
  }, []);

  useEffect(() => {
    GameMethods.burnMob = (id, secs, dps) => applyBurnEffect(id, secs, dps);
    return () => { delete GameMethods.burnMob; };
  });
  const applyBurnEffect = useCallback((mobId, duration, dps) => {
    // damageMob is read per-tick (via the getter) so the burn stops the instant it disappears.
    burnManagerRef.current.start(mobId, duration, dps, () => GameMethods.damageMob);
  }, []);

  const applyChainLightning = useCallback((startPos, excludeId, baseDamage, maxChains, range, damageReduction) => {
    // The live ECS, never a mirror: a mob killed or moved since a snapshot was taken would take a hop it cannot
    // receive, and its arc would land on empty ground.
    const hits = solveChainTargets(mobsQuery.entities, startPos, { excludeId, baseDamage, maxChains, range, damageReduction });
    const arcColor = (SPELL_TYPES.lightning && SPELL_TYPES.lightning.glowColor) || '#FFE066';
    const arcs = [];
    let landed = 0;
    let arcFrom = { x: startPos.x, y: startPos.y, z: startPos.z };
    for (const h of hits) {
      if (GameMethods.damageMob?.(h.id, h.damage, 'lightning')) landed++;
      // Read at the hop, not later: the arc is fixed geometry and the mob keeps moving. Lifted to body height.
      const arcTo = { x: h.position.x, y: h.position.y + 0.9, z: h.position.z };
      const points = chainArcPoints(arcFrom, arcTo, { seed: arcId.current + 1, jitter: 0.45 });
      arcs.push({ id: arcId.current++, points, color: arcColor, age: 0, maxAge: 160 });
      if (import.meta.env.DEV) {
        const n = points.length;
        chainRef.current.push({ target: h.id, x: points[n - 3], y: points[n - 2], z: points[n - 1] });
        if (chainRef.current.length > 16) chainRef.current.shift();
      }
      arcFrom = arcTo;
    }
    if (arcs.length) setChainArcs(prev => (prev.length > 12 ? [...prev.slice(prev.length - 12), ...arcs] : [...prev, ...arcs]));
    return landed;
  }, []);

  // S1-D-M1: Spell impacts now route through the SOTA shared GPU spark pool
  // (`store.triggerGPUSparks`, the same 1200-spark instanced additive system melee uses)
  // instead of mounting 25-40 per-instance React spheres. Each impact also: spikes Bloom,
  // shakes the camera (harder on a mob KILL), and spawns ONE pooled shockwave-ring + one
  // transient point-light (the lightweight `spellImpacts` entry below — no per-particle
  // meshes). `wasKill` is passed by mob-hit callers so the kill gets a beefier shake.
  // S1-D POLISH: richer impact spray. Brighter, hotter spark hues (matched to the
  // projectile energy palette) + higher counts so the impact reads as a punchy burst of
  // light, not a thin sprinkle. Still routed through the SAME 1200-spark GPU pool (no new
  // per-instance React spheres) and capped at the pool's 120-per-burst ceiling. The pool
  // branches on the type string for its velocity profile (fire ring / ice shards / fast
  // lightning / arcane swirl); the count is multiplied 1.8x on a kill upstream.

  // S1-D-M2: cast TELEGRAPH — a flat additive rune-circle that flashes at the caster's
  // muzzle on cast-start (~150ms), the spec §5 "shared shape vocabulary" (rune circles),
  // per-element hue. Tasteful DEFAULT shape (clean concentric rune-circle); the exact glyph
  // vocabulary is a Kevin taste-gate (batched, not finalized here). Built under the
  // Brawl-Stars animated-shapes / zero-texture doctrine: additive ring geometry animated by
  // scale + opacity, NO texture atlas. Capture-safe: ages off the parent useFrame deltaMs,
  // which is frozen at 0 in capture -> the telegraph holds a stable frozen pose.
  const spawnTelegraph = useCallback((position, normal, spellType) => {
    const spell = SPELL_TYPES[spellType];
    if (!spell) return;
    const tele = {
      id: telegraphId.current++,
      position: position.clone(),
      type: spellType, // S1-D POLISH: carry the element so the telegraph reads the energy palette
      // orient the rune-disc to face the cast direction (the projectile's travel normal)
      normal: normal ? normal.clone() : new THREE.Vector3(0, 0, -1),
      color: spell.color,
      glowColor: spell.glowColor,
      age: 0,
      maxAge: 180 // ~150-180ms telegraph onset, within the 120-220ms readability budget
    };
    setTelegraphs(prev => (prev.length > 12 ? [...prev.slice(prev.length - 12), tele] : [...prev, tele]));
  }, []);

  const createSpellImpact = useCallback((position, spellType, wasKill = false, felt = true) => {
    const spell = SPELL_TYPES[spellType];
    const store = useGameStore.getState();

    // (1) GPU sparks — reuse the existing pool. The pool branches on the spell-type
    // string for its velocity profile (fire = explosive ring, ice = tight shards,
    // lightning = fast spray, arcane = swirl). uTime=0 in capture keeps it deterministic.
    if (store.triggerGPUSparks) {
      const [sparkColor, count] = SPARK_PROFILE[spellType] || ['#ffffff', 25];
      store.triggerGPUSparks(
        new THREE.Vector3(position.x, position.y, position.z),
        sparkColor,
        wasKill ? Math.round(count * 1.8) : count,
        spellType
      );
    }

    // (2) Transient bloom-spike (~80ms) — the flash that sells the hit.
    if (felt && store.triggerBloomSpike) store.triggerBloomSpike(80);

    // (2b) The ground's half of the contact: a scorch, frost, violet scorch or void mark on the floor under the impact,
    // a ring run out across it, and chunky debris thrown up (render/impactGrammar.js). Drawn once the spell chunk has
    // arrived, as the rest of the impact's look is.
    spellVfx?.spawnImpact(position, spellType, store.getMobFloor);

    // (3) Camera-shake — spells previously never shook. Harder on a kill. The shake loop
    // is itself inert in capture mode (the player loop early-returns before reading it).
    if (felt && store.triggerCameraShake) store.triggerCameraShake(wasKill ? 0.8 : 0.4);

    // (4) ONE pooled shockwave-ring + point-light pop. Lightweight transient: a single
    // ring mesh that scales up + fades, and a brief point light. NO per-particle spheres.
    const newImpact = {
      id: impactId.current++,
      position: position.clone(),
      type: spellType,
      color: spell.color,
      glowColor: spell.glowColor,
      age: 0,
      maxAge: 360
    };
    setSpellImpacts(prev => (prev.length > 24 ? [...prev.slice(prev.length - 24), newImpact] : [...prev, newImpact]));

    // Phase 11: Spatial Impact Sound (unchanged — gameplay/audio preserved).
    if (store.playSpatialSound) {
      store.playSpatialSound('magicHit', position, 1.0, 30);
      if (spellType === 'fireball') store.playSpatialSound('magicExplosion', position, 0.8, 50);
    } else {
      sounds.current.playMagicHit();
      if (spellType === 'fireball') sounds.current.playMagicExplosion();
    }
  }, []);

  useEffect(() => {
    useGameStore.setState({ castSpell: (spellType = 'fireball') => {
      const spell = spellTypeOf(spellType);
      const camera = useGameStore.getState().gameCamera;

      if (!camera || !spell) return;
      if (!useGameStore.getState().isAlive) return; // KEVIN-FIX C2: defense in depth

      // The mana cost of the tier the caster's level reached (the store's getSpellStats, game/spellTiers.js), through
      // the pure resolveCastManaCost seam; a spell with no tiers falls back to the static SPELL_MANA_COSTS.
      const manaCost = resolveCastManaCost(useGameStore.getState().getSpellStats, spellType, SPELL_MANA_COSTS[spellType]);
      if (useGameStore.getState().useMana && !useGameStore.getState().useMana(manaCost)) {
        notifyDenied('no-mana'); // UX-legibility: the no-mana cast used to fail silently
        return;
      }

      // Phase 11: Spatial Cast Sound
      const { playSpatialSound } = useGameStore.getState();
      if (playSpatialSound) playSpatialSound('magicCast', camera.position, 1.0, 10);
      else sounds.current.playMagicCast();

      const direction = new THREE.Vector3();
      camera.getWorldDirection(direction);

      const startPos = camera.position.clone().add(direction.clone().multiplyScalar(2));

      // S1-D-M2: telegraph the cast at the muzzle (cast-start rune-circle), oriented to
      // face the cast direction. Per-element hue. Gameplay-inert (purely cosmetic).
      spawnTelegraph(startPos, direction, spellType);

      // Apply pure RPG spell damage solving scaling with intellect & agility
      const effectiveStats = useGameStore.getState().getEffectiveAttributes();
      // The base damage of the tier the caster's level reached (getSpellStats); a spell with no tiers casts its static
      // base. Tier I equals SPELL_TYPES' base, so a level-1 cast is unchanged.
      const baseDamage = resolveCastBaseDamage(useGameStore.getState().getSpellStats, spell, spellType);
      const { damage: finalDamage } = solveSpellDamage(effectiveStats, baseDamage, spellType);

      const newProjectile = {
        id: projectileId.current++,
        type: spellType,
        position: startPos.clone(),
        velocity: direction.clone().multiplyScalar(spell.speed),
        ...spell,
        damage: finalDamage,
        age: 0,
        maxAge: 3000,
        // S2-B4-M5: a latch-armed cast carries its element kind to the impact (null = normal)
        imbueKind: consumeImbueCast(),
      };

      projectilesRef.current.push(newProjectile);
      projectilesDirty.current = true;
      net.cast?.(spellType, startPos, direction);

      // Counted here, with the projectile out, so a press refused for mana or life adds no cast to the Stats panel or
      // the spell achievements. True only here: Components applies an armed imbue's spend to a cast that went out.
      useGameStore.getState().onSpellCast?.();
      return true;
    }});

    // A friend's spell (net/partySync.js): it flies and bursts as one of this player's does and harms nothing here, since
    // the blow it lands is told by the friend's own browser.
    useGameStore.setState({ friendSpell: (type, p, d) => {
      const spell = spellTypeOf(type);
      if (!spell || projectilesRef.current.length > 60) return;
      const position = new THREE.Vector3(...p);
      const way = new THREE.Vector3(...d);
      if (!(way.lengthSq() > 0.5)) return;
      way.normalize();
      spawnTelegraph(position, way, type);
      useGameStore.getState().playSpatialSound?.('magicCast', position, 1.0, 20);
      projectilesRef.current.push({ id: projectileId.current++, type, position, velocity: way.multiplyScalar(spell.speed), ...spell, damage: 0, age: 0, maxAge: 3000, friend: true });
      projectilesDirty.current = true;
    }});

    // S1-D-M2: deterministic cast injector for the `spell-cast` visual-regression state.
    // DEV/capture-only path (driven by the spawnSpellCast test hook). It bypasses the
    // camera/mana/cooldown gates of the gameplay castSpell so the cast can be placed at
    // FIXED world coordinates and held: it (1) telegraphs a rune-circle at a fixed muzzle,
    // (2) injects a projectile frozen at a fixed mid-flight point (the capture clock-freeze
    // in useFrame keeps it there), and (3) fires a seeded GPU spark burst at the impact
    // point so the frame shows the real spray (the GPUSparkSystem capture-phase fix makes
    // it visible at uTime=0). Fully deterministic: fixed inputs + seeded RNG + frozen clock.
    // v7-S3.5a: isolate each deterministic cast so the capture's per-element frames don't accumulate
    // (capture casts fireball, then ice/lightning/arcane in sequence; without this clear each later
    // frame would also show every prior cast). Capture-only path; harmless in the single-cast case.
    const endCast = () => {
      projectilesRef.current = [];
      setProjectiles([]);
      setTelegraphs([]);
      setSpellImpacts([]);
      setChainArcs([]);
    };
    // The lookbook's unstage() (render/lookbookSeam.js) ends a staged cast before the world is let go: a projectile left
    // flying would strike the next mobs staged in front of the eye.
    useGameStore.setState({ endDeterministicCast: endCast, spawnDeterministicCast: (opts = {}) => {
      const spellType = opts.spellType || 'fireball';
      const spell = SPELL_TYPES[spellType];
      if (!spell) return;
      endCast();
      const muzzle = new THREE.Vector3(...(opts.muzzle || [0, 141.4, -4.2]));
      const projPos = new THREE.Vector3(...(opts.projectile || [0, 141.0, -8.5]));
      const impactPos = new THREE.Vector3(...(opts.impact || [0, 140.6, -12.5]));
      const dir = new THREE.Vector3(...(opts.direction || [0, -0.12, -1])).normalize();

      // (1) cast-start telegraph rune-circle at the muzzle
      spawnTelegraph(muzzle, dir, spellType);

      // (2) projectile frozen at a fixed mid-flight point (velocity drives the trail
      //     stretch-billboard orientation; the clock-freeze keeps the head in place)
      projectilesRef.current.push({
        id: projectileId.current++,
        type: spellType,
        position: projPos.clone(),
        velocity: dir.clone().multiplyScalar(spell.speed),
        ...spell,
        damage: spell.damage,
        age: 0,
        maxAge: 3000
      });
      projectilesDirty.current = true;
      setProjectiles([...projectilesRef.current]);

      // (3) impact spray at the strike point — seeded GPU sparks + shockwave ring + light
      //     pop (camera-shake + bloom-spike are inert in capture by design).
      createSpellImpact(impactPos, spellType, true);
      // The capture clock is frozen, so the impact's marks and debris are shown part way into their life.
      spellVfx?.advanceImpactPools(spellVfx.STAGED_IMPACT_AGE_MS);
    }});
  }, [spawnTelegraph, createSpellImpact]);

  useFrame((state, frameDelta) => {
    // The burns tick here, on the world clock (game/burnManager.js pump): the frame loop is their only driver.
    burnManagerRef.current.pump();
    // S1-D-M2: in capture mode FREEZE the spell clock (delta=0, time=0) so a driven cast
    // holds a deterministic frozen pose: the projectile stays at its placed mid-flight
    // point, the trail/impacts/telegraphs don't age, and no wall-clock-dependent collision
    // fires. This is what makes the `spell-cast` capture state byte-stable across runs.
    // No-op in gameplay (live delta + clock). Mirrors the Player/WeatherSystem capture pins.
    const capture = isCaptureMode();
    // R2.6: the player's spells hang mid-flight through a hitstop, like everything else in the world.
    const delta = capture ? 0 : worldDelta(frameDelta);
    const deltaMs = delta * 1000;
    spellVfx?.advanceImpactPools(deltaMs);

    let survivingProjectiles = [];
    // Sub-stepped, checked every half metre (R7.9): one end-of-frame check let a slow frame carry a spell through a
    // wall. The floor of the air gap the spell is IN, not the column top: under a canopy the top is the leaves, and
    // every cast there burst at the muzzle. With no probe registered, the old floor of 12.5. Built once per frame,
    // not per projectile (review #7, R8.9).
    const probes = useGameStore.getState();
    // A spell that meets one of a mission's bells ends there, as at a wall (missions/missions.js).
    const struck = GameMethods.mission?.struckBySpell;
    const onGround = probes.getMobGroundLevel
      ? (p) => projectileGrounded(p, probes.getMobFloor, probes.getMobGroundLevel)
      : (p) => p.y <= 12.5;
    const grounded = (p) => onGround(p) || !!struck?.(p);

    for (let i = 0; i < projectilesRef.current.length; i++) {
      const projectile = projectilesRef.current[i];
      projectile.age += deltaMs;

      // B8: per-type drop (game/projectilePhysics.js). fireball/iceball were a hard 12/s^2, which arced the
      // crosshair-aimed default spell into the ground before ~12m; 0 = straight flight (aim == hit).
      const drop = projectileGravity(projectile.type);
      if (drop) projectile.velocity.y -= drop * delta;

      const landed = advanceProjectile(projectile.position, projectile.velocity, delta, projectile.friend ? onGround : grounded);

      let keep = true;
      let spentBy = null; // what ended this spell — read only by the DEV record below

      if (projectile.friend) {
        const over = projectile.age > projectile.maxAge || landed || GameMethods.checkMobCollision?.(projectile.position, projectile.size + 1.5);
        const boss = probes.bossActive && probes.getBossPosition?.();
        if (over || (boss && projectile.position.distanceTo(_boss.fromArray(boss)) < SPELL_DRAGON_REACH)) {
          createSpellImpact(projectile.position, projectile.type, false, false);
          keep = false;
        }
      } else if (projectile.age > projectile.maxAge) {
        createSpellImpact(projectile.position, projectile.type);
        if (projectile.imbueKind) requestImbuedZone(projectile);
        keep = false;
        spentBy = 'age';
      } else {
        if (landed) {
          createSpellImpact(projectile.position, projectile.type);
          if (projectile.imbueKind) {
            requestImbuedZone(projectile);
            projectile.imbueKind = null;
          }
          keep = false;
          spentBy = 'ground';
        }

        if (keep && net.boltHits?.(projectile.position, projectile.size + 1.2)) {
          createSpellImpact(projectile.position, projectile.type);
          keep = false;
          spentBy = 'friend';
        }

        if (keep && GameMethods.checkMobCollision) {
          // B8 (arcane pierce): exclude mobs this projectile already hit, so a piercing shot advances to
          // DISTINCT targets instead of re-resolving against the SAME nearest mob every frame (which made
          // "pierce 3 targets" triple-hit ONE target).
          const hitMob = GameMethods.checkMobCollision(projectile.position, projectile.size + 1.5, projectile.hitIds);
          if (hitMob) {
            (projectile.hitIds || (projectile.hitIds = new Set())).add(hitMob.id);
            const spellConfig = SPELL_TYPES[projectile.type];
            // Read before the damage: the hit that kills an enemy no longer reads as one after it.
            // A hit that slides off a guardian's crust (missions/) pays, heals and burns nothing.
            const bounced = !!hitMob.crusted;
            const onEnemy = isHostile(hitMob) && !bounced;

            // damageMob returns the entity; health<=0 means this hit killed it, so the
            // impact gets a beefier camera-shake + spark spray (S1-D-M1).
            let wasKill = false;
            if (GameMethods.damageMob) {
              // spawnRing=false: this direct projectile hit renders its own SpellImpactPop below
              // (createSpellImpact) — skip damageMob's ImpactShockwave so spells show ONE ring, not two.
              const hitEntity = GameMethods.damageMob(hitMob.id, projectile.damage, projectile.type, 'player', false);
              if (hitEntity && hitEntity.health <= 0) wasKill = true;
            }
            // S2-B4-M5: a mob hit grounds the zone at the impact point (zone effects are
            // 2D x/z); null-out so a piercing projectile spawns at most ONE zone.
            if (projectile.imbueKind) {
              requestImbuedZone(projectile);
              projectile.imbueKind = null;
            }

            let willPierce = false;
            let chained = 0;
            if (spellConfig?.secondary && !bounced) {
              const sec = spellConfig.secondary;

              switch (sec.type) {
                case 'burn':
                  applyBurnEffect(hitMob.id, sec.duration, sec.damagePerSecond);
                  break;
                case 'freeze': {
                  // iceball slow/freeze: stamp a temporary slow on the hit mob via a channel the
                  // zone system won't reset (spellSlowMult/Until); the mob-speed line consumes it.
                  hitMob.spellSlowMult = freezeSlowMult(sec.slowPercent, SPELLS(), sec.freezeChance);
                  hitMob.spellSlowUntil = performance.now() + (sec.duration || 0) * 1000;
                  break;
                }
                case 'chain':
                  chained = applyChainLightning(
                    projectile.position,
                    hitMob.id,
                    projectile.damage,
                    sec.maxChains,
                    sec.chainRange,
                    sec.chainDamageReduction
                  );
                  break;
                case 'pierce': {
                  const healAmount = Math.floor(projectile.damage * sec.lifestealPercent / 100);
                  if (useGameStore.getState().healPlayer) useGameStore.getState().healPlayer(healAmount);
                  projectile.pierceCount = (projectile.pierceCount || 0) + 1;
                  if (projectile.pierceCount < sec.pierceCount) {
                    willPierce = true;
                  }
                  break;
                }
              }
            }

            if (!willPierce) {
              createSpellImpact(projectile.position, projectile.type, wasKill);
              keep = false;
              spentBy = 'mob';
            }

            // Levels come from fighting: a hit on a Settler or on livestock pays no XP. The chain hops only onto enemies,
            // so a bolt aimed at a Settler that arcs into a Husk has landed on an enemy.
            if (onEnemy && GameMethods.grantXP) GameMethods.grantXP(5);
            if (onEnemy || chained > 0) countLanding(projectile);
          }
        }

        if (keep) {
          const store = useGameStore.getState();
          const bossPos = store.bossActive && store.getBossPosition ? store.getBossPosition() : null;
          const sec = SPELL_TYPES[projectile.type]?.secondary;
          if (spellOnDragon(projectile.position, bossPos, projectile.damage, sec, { damageBoss: store.damageBoss, burn: applyBurnEffect })) {
            if (store.damageBoss) store.triggerHitstop?.(hitstopForHit(projectile.damage, store.juiceIntensity ?? 1));
            countLanding(projectile);
            if (projectile.imbueKind) requestImbuedZone(projectile);
            createSpellImpact(projectile.position, projectile.type);
            store.playSpatialSound?.('magicHit', projectile.position, 1.2, 30);
            keep = false;
            spentBy = 'boss';
          }
        }
      }

      if (keep) {
        survivingProjectiles.push(projectile);
      } else if (import.meta.env.DEV) {
        // A ref write, never React state: this runs inside the frame loop. Bounded, so a long session cannot grow it.
        const spent = spentRef.current;
        spent.push({
          id: projectile.id, type: projectile.type, by: spentBy, age: projectile.age,
          x: projectile.position.x, y: projectile.position.y, z: projectile.position.z,
        });
        if (spent.length > 16) spent.shift();
      }
    }

    const ended = survivingProjectiles.length < projectilesRef.current.length;
    projectilesRef.current = survivingProjectiles;
    if (projectilesDirty.current || ended) {
      setProjectiles([...survivingProjectiles]);
      projectilesDirty.current = false;
    }

    // S1-D-M1: impacts are now lightweight transient ring+light pops (≤24 pooled), not
    // 25-40 spheres each. Age them and prune the expired ones.
    let impactsChanged = false;
    for (const impact of spellImpacts) {
      impact.age += deltaMs;
      if (impact.age >= impact.maxAge) impactsChanged = true;
    }
    if (impactsChanged) {
      setSpellImpacts(prev => prev.filter(i => i.age < i.maxAge));
    }

    // S1-D-M2: age + prune the cast-start telegraphs (same lightweight transient model).
    // In capture deltaMs is 0, so a held telegraph stays put -> stable frozen frame.
    let telegraphsChanged = false;
    for (const tele of telegraphs) {
      tele.age += deltaMs;
      if (tele.age >= tele.maxAge) telegraphsChanged = true;
    }
    if (telegraphsChanged) {
      setTelegraphs(prev => prev.filter(t => t.age < t.maxAge));
    }

    // Age + prune the chain-lightning arcs (same lightweight transient model; deltaMs=0 in capture).
    let arcsChanged = false;
    for (const arc of chainArcs) {
      arc.age += deltaMs;
      if (arc.age >= arc.maxAge) arcsChanged = true;
    }
    if (arcsChanged) {
      setChainArcs(prev => prev.filter(a => a.age < a.maxAge));
    }
  });

  if (!vfx) return <group />;
  const { EnhancedSpellProjectile, SpellImpactPop, CastTelegraph, ChainArc, ImpactPools } = vfx;
  return (
    <group>
      {projectiles.map(projectile => (
        <EnhancedSpellProjectile key={projectile.id} projectile={projectile} />
      ))}

      {spellImpacts.map(impact => (
        <SpellImpactPop key={impact.id} impact={impact} />
      ))}

      {telegraphs.map(tele => (
        <CastTelegraph key={tele.id} telegraph={tele} />
      ))}

      {chainArcs.map(arc => (
        <ChainArc key={arc.id} arc={arc} />
      ))}

      <ImpactPools />
    </group>
  );
});

// S1-D POLISH: per-element ENERGY identity. The old projectile was ONE flat emissive
// sphere reading as a pastel ball. The premium-energy read is a LAYERED body: a hot,
// near-white INNER CORE (the bright heart bloom blows out) wrapped in a saturated,
// element-COLORED OUTER GLOW shell — both emissive + `toneMapped={false}` so the §3
// bloom pass (threshold 0.65, emissive-only) catches them and they read as light, not
// plastic. Hues are anchored to the spec §4 magic palette (fire #FF7A3C / ice #6FC8FF /
// lightning #FFE066 / arcane #B36BFF), pushed hot at the core for a glowing heart.
//
// `capturePhase` is the frozen turbulence phase shown in capture mode: a hand-picked,
// flattering value (not 0) so the byte-stable regression frame holds the projectile at a
// pleasing, slightly-expanded "alive" pose rather than a dead-on rest scale.
// Tuned (POLISH) so the WHITE-HOT inner core DOMINATES the center (blooms past the §3
// composer's luminanceThreshold=0.65 into a glowing heart) while a tight, saturated outer
// shell gives the element color at the edge — so it reads as a HOT energy ball, not a soft
// pink/pastel sphere. `coreColor` is pushed toward white (the heart should bloom white-hot);
// `glowColor` carries the element identity at the rim. Core is intentionally a touch LARGER
// than the colored shape so the bright heart shows through.


