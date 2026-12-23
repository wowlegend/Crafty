// body.ts: the player as a thing in the world: their body and their eye, what they look at, and the three doors every press goes through.
import type { EliteRank } from '../game/eliteRank.ts';
import type { Line } from '../i18n/i18n.ts';
import type { Point } from '../types/place.ts';
import type { RefObject } from 'react';
import type { Camera, Object3D } from 'three';
import type { PlayerBody, Pressed, PressSource, Published, SetState, Slice } from './gameState.ts';

export interface BodyFields {
  playerRigidBodyRef: RefObject<PlayerBody | null> | null;
  playerVisualAnchorRef: RefObject<Object3D | null> | null;
  beastGroupRef: RefObject<Object3D | null> | null;
  gameCamera: Camera | null;
  requestPointerLock: Published<() => void>;
  /** `by` 'use': the hand's own button on a touch screen, which never casts (input/verbRouter.ts routeUse). */
  performVerb: Published<(button: 0 | 2, by?: PressSource | 'use') => Pressed | undefined>;
  pressPrimary: Published<(button: 0 | 2, source: PressSource, at?: number) => Pressed | undefined>;
  releasePrimary: Published<(source: PressSource, at?: number) => void>;
  targetEntity: { id: number; type: string; npcName?: string; nameKey?: Line; role?: string; health: number; maxHealth: number; isAlly: boolean; elite: EliteRank | null } | null;
}
export interface BodyTakes {
  setPlayerPosition: [at: Point];
  setTargetEntity: [target: BodyFields['targetEntity']];
}

export const body = (set: SetState) => ({
  playerRigidBodyRef: null,
  // Its parent is the body's own Object3D, the side that is drawn.
  playerVisualAnchorRef: null,
  // The beast as it is drawn (render/BeastAvatar.tsx).
  beastGroupRef: null,
  gameCamera: null,
  // Five times a second (systems/PositionTracker.tsx); what needs the place now asks game/playerPoint.ts.
  playerPosition: { x: 0, y: 0, z: 0 },
  setPlayerPosition: (pos) => set({ playerPosition: pos }),
  // The monster or neighbour in view, for the nameplate (ui/TargetFrame.tsx), written a few times a second (player/mirror.ts).
  targetEntity: null,
  setTargetEntity: (t) => set({ targetEntity: t }),
  // The canvas's lock request (GameScene.tsx).
  requestPointerLock: null,
  // The primary action (input/primaryInput.ts): the touch overlay and the controller press and release through these.
  performVerb: null,
  pressPrimary: null,
  releasePrimary: null,
}) satisfies Slice;
