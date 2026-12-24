/** The game as a server runs it: src/open/leader.ts, made into one function by scripts/cloud/bundle.mjs. Each call is a game of its own. */
declare module 'crafty-game' {
  export interface Pipe {
    readyState: string;
    bufferedAmount: number;
    binaryType: string;
    send(data: string | ArrayBuffer): void;
    onmessage: ((event: { data: unknown }) => void) | null;
    onclose: ((event: unknown) => void) | null;
    onopen: ((event: unknown) => void) | null;
  }
  export interface Link { send(msg: object): void; close(): void; every?: number; onMessage: ((msg: { t: string }) => void) | null; onClose: (() => void) | null }
  export type Placed = [key: string, block: number | null, whose: string];
  export type KeptChest = [key: string, chest: object, whose: string];
  export interface State { gameTime: number; nightCount: number; hearthFlame: number }
  export interface World {
    people(): number;
    agents(): number;
    monsters(): number;
    size(): number;
    join(link: Link, hello: unknown, who: { key: string; card: unknown; agent?: boolean; at?: { x: number; y: number; z: number } | null }): 'version' | 'full' | null;
    tick(): void;
    places(): { key: string; x: number; y: number; z: number }[];
    changes(): { cells: Placed[]; chests: KeptChest[] | null; state: State };
    remove(key: string): void;
    /** Goodbye to everybody. */
    close(why: 'spent' | 'update'): void;
  }
  export interface Game {
    makeLink(pipes: { safe: Pipe; fast: Pipe; end?: () => void; wired?: () => boolean }): Link;
    openWorld(kept: ({ seed: number; cells: Placed[]; chests: KeptChest[] } & State) | null, seed: number): World;
  }
  export default function newGame(): Game;
}
