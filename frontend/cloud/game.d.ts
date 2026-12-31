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
  export interface State { gameTime: number; nightCount: number; hearthFlame: number; /** What each household built today (src/open/rules.ts Book). */ book?: object; /** Whose builds each does not want to see. */ unseen?: [by: string, of: string[]][]; /** Whom each does not want to see, by their keys, or by an agent's owner. */ hides?: [by: string, of: string[]][] }
  /** What an agent has done (src/open/body.ts); `found`: old places of the world it is in. */
  export interface Deeds { nights: number; felled: number; fallen: number; built: number; places: number; found: string[] }
  /** Who comes in. `played`: how long they have played here before, ms; `home`: a mark of the household they come from, '' for a program; `keeper`: who
   *  keeps the site, whose hand takes down what anybody built. */
  export interface Who { key: string; card: unknown; agent?: boolean; /** Of an agent: the mark of its owner's home, `~` before it. */ owner?: string; deeds?: Deeds; at?: { x: number; y: number; z: number } | null; world?: string; played?: number; home?: string; keeper?: boolean; /** They started this village: the hours of its copies, and how many blocks stood. */ copies?: [at: number, blocks: number][] }
  export interface World {
    people(): number;
    agents(): number;
    monsters(): number;
    size(): number;
    refuses(hello: unknown, key?: string): 'version' | 'full' | null;
    room(key?: string, agent?: boolean): boolean;
    /** A body for a program (src/open/body.ts), which it orders about and which tells what is round it. */
    body(who: Who): { take(order: object): object; look(): object; idle(): boolean; deeds(): Deeds; story(): string };
    join(link: Link, who: Who): void;
    tick(): void;
    /** `looks`: another number when they look another way. */
    places(): { key: string; x: number; y: number; z: number; looks: number }[];
    /** What is new since `kept` was last called; a chest that is gone is null. */
    changes(): { cells: Placed[]; chests: [key: string, chest: object | null, whose: string][]; state: State };
    kept(): void;
    /** Whether a chest is new, gone or holds something else since then. */
    stowed(): boolean;
    /** Who was reported by whom since it was last asked, by their keys. */
    reported(): { by: string; of: string }[];
    /** What whoever started a village asked for: that `of` goes and stays away, a new link, to go back to the copy of the hour `n`, or that all of it goes. */
    wished(): { by: string; y: 'out' | 'link' | 'back' | 'end'; of?: string; n?: number }[];
    renamed(name: string): void;
    /** There is another copy: said to whoever started it. */
    copied(key: string, copies: [at: number, blocks: number][]): void;
    say(key: string, line: string, tone?: 'info' | 'warn'): void;
    remove(key: string, why?: 'removed' | 'used' | 'idle'): void;
    /** All that they built is gone. */
    raze(key: string, among?: ReadonlySet<string>): void;
    stop(why: 'spent' | 'closed' | 'gone'): void;
  }
  export interface Game {
    makeLink(pipes: { safe: Pipe; fast: Pipe; end?: () => void; wired?: () => boolean; longest?: number }): Link;
    /** The seed of a new world (src/world/worldMint.ts), some 50 ms of work. */
    mintWorldSeed(): number;
    openWorld(kept: ({ seed: number; cells: Placed[]; chests: KeptChest[]; /** Whose agents they were, by their keys. */ owners?: [key: string, home: string][] } & State) | null, seed: number, /** Friends' own: what one built, all may change. */ own?: boolean): World;
  }
  export default function newGame(): Game;
}
