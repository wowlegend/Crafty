// lookbookInstall.js — hands the lookbook seam (render/lookbookSeam.js) the game it reads. Its own module because these
// imports reach three and the scene's code, which the page's entry must not carry (ui/lazyScene.js): index.jsx fetches it
// on a `?lookbook=1` page alone.
import { _roots, addEffect } from '@react-three/fiber';
import { installLookbookSeam } from './lookbookSeam.js';
import { useGameStore } from '../store/useGameStore';
import { setActive, getActiveSnapshot } from '../input/inputState.js';
import { cycleFraction } from '../game/dayPhase.js';
import { glInfo, contextLossCount } from './glDiagnostics.js';
import { ecs, mobsQuery } from '../ecs/world.js';
import { skyFrameRef } from './mood.js';
import { handNodeCount } from './viewmodel.js';
import { worldNow } from '../game/worldClock.js';
import { castHazard, clearHazards } from '../game/mobHazards.js';
import { GameMethods } from '../GameMethods';

/** Installs `window.__craftyLookbook` (the seam checks the page's parameter itself too); inert until a script calls it.
 *  Not DEV-gated on purpose: the probe shoots the shipped bundle. */
export function installLookbook() {
  return installLookbookSeam(window, {
    store: useGameStore, setActive, getActive: getActiveSnapshot, cycleOf: cycleFraction, glInfo, contextLosses: contextLossCount,
    hostiles: () => mobsQuery.entities,
    removeEntity: (e) => ecs.remove(e),
    // A dynamic import, so the timer is its own chunk that no player downloads.
    loadPassTimer: () => import('./passTimer.js'),
    sunDir: () => skyFrameRef.current.sunDir,
    handNodes: handNodeCount,
    // The boss system installs this only on a ?lookbook=1 page; read at the call, after App has mounted it.
    spawnDragon: (o) => useGameStore.getState().lookbookSpawnDragon?.(o),
    worldNow, // a staged windup is planted on the world clock
    keyDir: () => skyFrameRef.current.keyDir,
    roots: () => _roots, // frame() finds the game's scene among them
    castHazard, clearHazards,
    runHazards: (ms) => GameMethods.runHazards?.(ms),
    beforeFrame: addEffect, // a staged hit renews its stamp at the start of each render-loop frame
  });
}
