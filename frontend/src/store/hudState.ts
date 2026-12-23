// hudState.ts — the slice of the store the HUD and the menus receive as `gameState`.
//
// Take a value and its setter together. A component says what it was handed (`HudState`), so reading or calling what is not
// picked here does not compile; before that it threw at the player's click, seven times.
import type { GameState } from './gameState.ts';

export const selectHudState = (state: GameState) => ({
  isSpawnChunkLoaded: state.isSpawnChunkLoaded,
  isDay: state.isDay,
  isAlive: state.isAlive,
  gameStarted: state.gameStarted,
  inventory: state.inventory,
  setShowInventory: state.setShowInventory,
  setShowForge: state.setShowForge,
  setShowMagic: state.setShowMagic,
  setShowBuildingTools: state.setShowBuildingTools,
  setShowSettings: state.setShowSettings,
  setShowTradingInterface: state.setShowTradingInterface,
  setShowQuestLog: state.setShowQuestLog,
  setShowControls: state.setShowControls,
  showInventory: state.showInventory,
  showForge: state.showForge,
  showMagic: state.showMagic,
  showBuildingTools: state.showBuildingTools,
  showSettings: state.showSettings,
  showTradingInterface: state.showTradingInterface,
  showQuestLog: state.showQuestLog,
  showControls: state.showControls,
  showFieldGuide: state.showFieldGuide,
  setShowFieldGuide: state.setShowFieldGuide,
  showPupName: state.showPupName,
  setShowPupName: state.setShowPupName,
  showSeaMap: state.showSeaMap,
  setShowSeaMap: state.setShowSeaMap,
  showWorldManager: state.showWorldManager,
  showFriends: state.showFriends,
  setShowFriends: state.setShowFriends,
  setShowWorldManager: state.setShowWorldManager,
  selectedVillager: state.selectedVillager,
  setSelectedVillager: state.setSelectedVillager,
  showCrates: state.showCrates,
  setShowCrates: state.setShowCrates,
  showChestInterface: state.showChestInterface,
  activeChestCoords: state.activeChestCoords,
  setShowChestInterface: state.setShowChestInterface,
  setActiveChestCoords: state.setActiveChestCoords,
  showCredits: state.showCredits,
  setShowCredits: state.setShowCredits,
  // Null until the scene mounts (GameScene.jsx), so whoever calls it asks first.
  requestPointerLock: state.requestPointerLock,
  selectedBlock: state.selectedBlock,
  setSelectedBlock: state.setSelectedBlock,
  // The two covering surfaces that are not panels (ui/panelState.js coveringSurfaceUp): without them the resume overlay would
  // draw PAUSED over VICTORY, on top of Keep exploring.
  victoryPending: state.victoryPending,
  isWebGLContextLost: state.isWebGLContextLost,
});

export type HudState = ReturnType<typeof selectHudState>;
