// panels.ts: what is up over the game: every panel's flag, what an open one is about, and the title. They are all here so that one read of
// the store answers whether anything is up (ui/panelState.ts), for the world's clock and for the hands.
import type { EntityId } from '../ecs/entity.ts';
import type { Line } from '../i18n/i18n.ts';
import { doorLeftOpen, invitedTo, toOpenWorld } from '../net/invited.ts';
import type { Triple } from '../types/place.ts';
import type { NeighbourRole } from '../world/hubLayout.ts';
import type { Flag, SetState, Slice } from './gameState.ts';

/** A moment of the game, kept (render/snapshot.ts): the file, and the same as an address to show it by. */
export interface Picture { file: File; src: string; width: number; height: number }
export interface PanelsFields {
  titleNotice: Line | null;
  /** Where more of the player's worlds are, for the title to offer (game/newHome.ts). */
  titleWay: { say: Line; to: string; href: string } | null;
  /** The open chest's key in `chests`, 'x_y_z'. */
  activeChestCoords: string | null;
  /** What the picture page shows. */
  picture: Picture | null;
  /** From where the shop's page was opened (ui/shop/ShopPage.tsx): the dawn after the third night held, the end of the game, the hero's clothes, or Stripe's own page. */
  shopAt: 'dawn' | 'ending' | 'shelf' | 'back';
  /** Which creature of the squad, or of those at home, is given a name; null is the storm pup. */
  naming: { type: string; at: number; home?: boolean } | null;
  selectedVillager: { id: EntityId; type: string; role?: NeighbourRole; npcName?: string; position: Triple } | null;
}
export interface PanelsTakes {
  setActiveChestCoords: [chest: string | null];
  setSelectedVillager: [villager: PanelsFields['selectedVillager']];
  setShowInventory: Flag;
  setShowQuestLog: Flag;
  setShowCrates: [show: boolean];
  setShowDark: [show: boolean];
  setShowForge: Flag;
  setShowSettings: Flag;
  setShowBuildingTools: Flag;
  setShowWorldManager: Flag;
  setShowFriends: [show: boolean];
  setShowCredits: Flag;
  setShowPowers: Flag;
  setShowAchievements: Flag;
  setShowFieldGuide: Flag;
  setShowTradingInterface: Flag;
  setShowChestInterface: [show: boolean];
  setShowControls: [show: boolean];
  setShowPupName: [show: boolean, naming?: PanelsFields['naming']];
  setShowSeaMap: [show: boolean];
  setShowLandMap: [show: boolean];
  setShowHomeScreen: [show: boolean];
  setShowPicture: [show: boolean];
  setShowShop: [show: boolean, at?: PanelsFields['shopAt']];
}

export const panels = (set: SetState) => ({
  showInventory: false,
  setShowInventory: (show) => set((state) => ({ showInventory: typeof show === 'function' ? show(state.showInventory) : show })),
  showQuestLog: false,
  setShowQuestLog: (show) => set((state) => ({ showQuestLog: typeof show === 'function' ? show(state.showQuestLog) : show })),
  showCrates: false,
  setShowCrates: (show) => set({ showCrates: !!show }),
  // How deep the night goes (ui/DarkPage.tsx).
  showDark: false,
  setShowDark: (show) => set({ showDark: !!show }),
  // Mara's Forge (ui/panels/ForgePanel.tsx), opened by talking to her.
  showForge: false,
  setShowForge: (show) => set((state) => ({ showForge: typeof show === 'function' ? show(state.showForge) : show })),
  showSettings: false,
  setShowSettings: (show) => set((state) => ({ showSettings: typeof show === 'function' ? show(state.showSettings) : show })),
  showBuildingTools: false,
  setShowBuildingTools: (show) => set((state) => ({ showBuildingTools: typeof show === 'function' ? show(state.showBuildingTools) : show })),
  showWorldManager: false,
  setShowWorldManager: (show) => set((state) => ({ showWorldManager: typeof show === 'function' ? show(state.showWorldManager) : show })),
  showCredits: false,
  setShowCredits: (show) => set((state) => ({ showCredits: typeof show === 'function' ? show(state.showCredits) : show })),
  showPowers: false,
  setShowPowers: (show) => set((state) => ({ showPowers: typeof show === 'function' ? show(state.showPowers) : show })),
  // The Journal's Feats and Creatures.
  showAchievements: false,
  setShowAchievements: (show) => set((state) => ({ showAchievements: typeof show === 'function' ? show(state.showAchievements) : show })),
  showFieldGuide: false,
  setShowFieldGuide: (show) => set((state) => ({ showFieldGuide: typeof show === 'function' ? show(state.showFieldGuide) : show })),
  showControls: false,
  setShowControls: (v) => set({ showControls: v }),
  // A name for the storm pup, or for the creature that `naming` says (ui/PupNamePanel.tsx).
  showPupName: false, naming: null,
  setShowPupName: (show, naming = null) => set({ showPupName: !!show, naming }),
  // The treasure map of the Three Maps (ui/SeaMapPanel.tsx).
  showSeaMap: false,
  setShowSeaMap: (show) => set({ showSeaMap: !!show }),
  // The map of the land (ui/map/LandMapPage.tsx).
  showLandMap: false,
  setShowLandMap: (show) => set({ showLandMap: !!show }),
  // The way to an iPhone's whole screen, its home screen icon (ui/HomeScreenPage.tsx).
  showHomeScreen: false,
  setShowHomeScreen: (show) => set({ showHomeScreen: !!show }),
  // The picture just taken (ui/PicturePage.tsx): it is let go with its page.
  showPicture: false,
  // The Founder's Pack and the storybook.
  showShop: false, shopAt: 'shelf',
  setShowShop: (show, at = 'shelf') => set({ showShop: !!show, shopAt: at }),
  picture: null,
  setShowPicture: (show) => set(show ? { showPicture: true } : { showPicture: false, picture: null }),
  showFriends: false,
  // The friends' part of the game is a download of its own: fetched when the player first asks for it, or comes by an invite.
  withFriends: invitedTo !== null || toOpenWorld || doorLeftOpen,
  setShowFriends: (show) => set(show ? { showFriends: true, withFriends: true } : { showFriends: false }),
  showChestInterface: false,
  setShowChestInterface: (show) => set({ showChestInterface: show }),
  activeChestCoords: null,
  setActiveChestCoords: (coords) => set({ activeChestCoords: coords }),
  showTradingInterface: false,
  setShowTradingInterface: (show) => set((state) => ({ showTradingInterface: typeof show === 'function' ? show(state.showTradingInterface) : show })),
  selectedVillager: null,
  setSelectedVillager: (villager) => set({ selectedVillager: villager }),

  // Whether the title is up, whose picture hides the game's, under a page opened from it too; and whether a page lies over the game, a panel, PAUSED,
  // the ending or what has ended it. Both slow the picture down (render/canvasPace.ts). One writer for each: MenuSystem.
  atTitle: false,
  panelCovering: false,
  // The painting that says the world is waking hides it from a player who pressed Start (ui/title/Waking.tsx, which writes it).
  worldWaking: false,
  // What went wrong at the title (a refused world switch, a panel that did not load), for the title to say.
  titleNotice: null,
  titleWay: null,
  // Set the first time the player enters play, and never unset. Whatever came near while the title was up waits a moment more.
  gameStarted: false,
  // This page went on by itself with the game its last one was ended in (net/dropped.ts): what stands before play is a pause, and no beginning.
  cameBack: false,
  markGameStarted: () => set((state) => (state.gameStarted ? {} : { gameStarted: true, _spawnTime: Date.now() })),
}) satisfies Slice;
