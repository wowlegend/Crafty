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
  export interface State { gameTime: number; nightCount: number; hearthFlame: number; /** What each household built today (src/open/rules.ts Book). */ book?: object }
  /** Who comes in. `played`: how long they have played here before, ms; `home`: a mark of the household they come from, '' for a program. */
  export interface Who { key: string; card: unknown; agent?: boolean; at?: { x: number; y: number; z: number } | null; world?: string; played?: number; home?: string }
  export interface World {
    people(): number;
    agents(): number;
    monsters(): number;
    size(): number;
    refuses(hello: unknown, key?: string): 'version' | 'full' | null;
    room(key?: string, agent?: boolean): boolean;
    /** A body for a program (src/open/body.ts), which it orders about and which tells what is round it. */
    body(who: Who): { take(order: object): object; look(): object; idle(): boolean };
    join(link: Link, who: Who): void;
    tick(): void;
    places(): { key: string; x: number; y: number; z: number }[];
    /** What is new since `kept` was last called; a chest that is gone is null. */
    changes(): { cells: Placed[]; chests: [key: string, chest: object | null, whose: string][]; state: State };
    kept(): void;
    /** Who was reported by whom since it was last asked, by their keys. */
    reported(): { by: string; of: string }[];
    remove(key: string, why?: 'removed' | 'spent'): void;
    /** All that they built is gone. */
    raze(key: string): void;
    stop(why: 'spent' | 'closed'): void;
  }
  export interface Game {
    makeLink(pipes: { safe: Pipe; fast: Pipe; end?: () => void; wired?: () => boolean; longest?: number }): Link;
    openWorld(kept: ({ seed: number; cells: Placed[]; chests: KeptChest[] } & State) | null, seed: number): World;
  }
  export default function newGame(): Game;
}
