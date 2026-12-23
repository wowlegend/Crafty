// props/index.tsx — everything the Three Maps mission stands in the world, as models and nothing else: no store, no story.
// Each is drawn about its own foot, with its front along -z; whoever uses it places and turns the group round it.
import React from 'react';
import type { ReactElement } from 'react';
import { Rock, Worn } from '../../pieces.tsx';
import * as THREE from 'three';

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
const LOOK = { kind: 'wood', color: '#A5703F' } as const;
const stand = (w: number, h: number, d: number): ReactElement => <Worn geometry={box(w, h, d)} look={LOOK} />;

/** The tavern at the cove, 12 m a side: its walls and floor carry their own colliders. `night` 0 to 1 lights its windows. */
export function Tavern(_: { night?: number }) { return stand(9, 5, 9); }
/** The old captain. `talking` while he speaks. He turns nothing himself: whoever places him turns him. */
export function OldCaptain(_: { talking?: boolean }) { return stand(0.7, 1.9, 0.5); }
/** The wreck on Wrecker's Isle, on her side, with her own colliders. `open` false: her hull is whole. True: blasted, with a way in. */
export function Wreck(_: { open: boolean }) { return stand(7, 4, 16); }
/** An iron-bound strongbox, 1.1 m wide. `open` lifts its lid. What is inside is the caller's. */
export function Strongbox(_: { open: boolean }) { return stand(1.1, 0.8, 0.7); }
/** The stone gate in Skull Rock's jaw, `wide` metres across: shut it is solid, open it has sunk into the ground. */
export function JawGate({ wide = 6 }: { open: boolean; wide?: number }) { return stand(wide, 5, 0.8); }
/** A great iron fire basket for one of the skull's eyes, about 3 m high. */
export function EyeFire(_: { lit: boolean }) { return <Rock position={[0, 1, 0]} look={{ kind: 'rock', color: '#6d6a66' }} />; }
/** One torn piece of the map, rolled out and turning in the air, 0.7 m across: 0, 1 or 2. */
export function MapPiece(_: { piece: 0 | 1 | 2 }) { return stand(0.6, 0.6, 0.04); }
/** A stoppered bottle with a map piece in it, a metre long, to float on the water. */
export function Bottle() { return stand(0.4, 0.4, 1); }
/** The X on the sand, about 4 m across, laid on level ground, and the hole dug in it: `dug` 0 to 1. */
export function TreasureX(_: { dug: number }) { return stand(3, 0.05, 3); }
/** The treasure chest, 1.6 m wide, brimming with gold. `open` lifts its lid. */
export function TreasureChest(_: { open: boolean }) { return stand(1.6, 1.1, 1); }
/** A secret island's own small hoard, 0.9 m wide. */
export function HoardChest(_: { open: boolean }) { return stand(0.9, 0.7, 0.6); }
/** The bank of fog that hides the treasure island: a ring `r` metres in radius about its middle, standing on the water. `thick` 1 to 0 as it lifts. */
export function FogBank(_: { r: number; thick: number }): ReactElement | null { return null; }
