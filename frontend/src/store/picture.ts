// picture.ts: how the game is drawn: the quality in force, the mood of the sky, and the pictures the tests take.
import type { Tier } from '../render/tierGovernor.ts';
import type { SetState, Slice } from './gameState.ts';

/** The weather and a mission's own storm each darken the sky: the darker of the two shows. */
const skyBoosts = { weather: 0, mission: 0 };

export interface PictureFields {
  /** The player's eye is under the sea or a river. */
  submerged: boolean;
  qualityTier: Tier;
  /** The best tier this device holds with room to spare (render/deviceTier.ts). */
  qualityCeiling: Tier;
  renderDistancePin: Tier | null;
}
export interface PictureTakes {
  setCaptureMode: [on: boolean];
  setHudHidden: [on: boolean];
  setCaptureStudio: [on: boolean];
  setQualityTier: [tier: Tier];
  setDangerLevel: [level: number];
  setWeatherMoodBoost: [boost: number, from?: 'weather' | 'mission'];
  setIsWebGLContextLost: [lost: boolean];
  setGraphicsReturning: [returning: boolean];
}

export const picture = (set: SetState) => ({
  // The tier in force, and the best one this device's card holds with room to spare (render/deviceTier.ts): the governor never climbs past
  // that. App sets both at startup.
  qualityTier: 'low',
  setQualityTier: (tier) => set({ qualityTier: tier }),
  qualityCeiling: 'high',
  // The tier a phone or an iPad started at, else null: a step of the tier never moves the render distance there
  // (render/tierGovernor.ts renderDistanceFor).
  renderDistancePin: null,
  isWebGLContextLost: false,
  setIsWebGLContextLost: (lost) => set({ isWebGLContextLost: lost }),
  graphicsReturning: false,
  setGraphicsReturning: (returning) => set({ graphicsReturning: returning }),

  // 0 is calm, 1 dusk, 2 obsidian.
  dangerLevel: 0,
  setDangerLevel: (n) => set({ dangerLevel: Number(n) || 0 }),
  // How far a storm darkens the sky now: 0 clear, about 0.85 in rain or snow.
  weatherMoodBoost: 0,
  setWeatherMoodBoost: (n, from = 'weather') => { skyBoosts[from] = Number(n) || 0; set({ weatherMoodBoost: Math.max(skyBoosts.weather, skyBoosts.mission) }); },
  // Written as the sun crosses the horizon, never each frame.
  sunAboveHorizon: true,
  // The player's eye is under the sea or a river (player/film.ts).
  submerged: false,

  // The still pictures the tests take, on the dev server and the test build alone: a scene held still for one, the HUD put away, and a card
  // of one hero with nothing drifting across it.
  isCaptureMode: false,
  setCaptureMode: (on) => set({ isCaptureMode: !!on }),
  hudHidden: false,
  setHudHidden: (on) => set({ hudHidden: !!on }),
  captureStudio: false,
  setCaptureStudio: (on) => set({ captureStudio: !!on }),
}) satisfies Slice;
