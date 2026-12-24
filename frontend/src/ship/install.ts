// install.ts — the root of the ship's chunk: her door, her voices, her words and what draws her, given to the game once.
import { Fragment, createElement } from 'react';
import { GameMethods } from '../GameMethods';
import { useGameStore } from '../store/useGameStore';
import { registerVoices } from '../audio/SoundManager.jsx';
import { mergeStrings } from '../night/nightStrings.js';
import { registerTestHook } from '../devtest/testBridge.js';
import { preloadShip } from './ShipBody.jsx';
import { shipDoor } from './ship.ts';
import { ShipScene } from './ShipScene.tsx';
import { ShipHud } from './ShipHud.tsx';
import { VOICES } from './voices.ts';
import { WORDS } from './words.ts';
import { Cove } from '../sea/Cove.tsx';

function Scene() { return createElement(Fragment, null, createElement(Cove), createElement(ShipScene)); }

export function installShip() {
  mergeStrings(WORDS);
  registerVoices(VOICES);
  (GameMethods as Record<string, unknown>).ship = shipDoor;
  useGameStore.setState({ shipViews: { Scene, Hud: ShipHud } });
  registerTestHook('ship', () => shipDoor);
  preloadShip().catch(() => {});
}
