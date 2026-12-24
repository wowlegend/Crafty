// What the libraries' own types leave out, for the JavaScript that has not been moved yet and for TypeScript alike.
import type {} from 'react';

declare module 'react' {
  interface CSSProperties {
    [custom: `--${string}`]: string | number | undefined;
  }
}

// three marks its classes with a flag, and its own code tells them apart by it.
declare module 'three/src/core/Object3D.js' {
  interface Object3D {
    isMesh?: boolean;
    isSkinnedMesh?: boolean;
    isInstancedMesh?: boolean;
    isBone?: boolean;
    isLight?: boolean;
  }
}
declare module 'three/src/renderers/WebGLRenderer.js' {
  interface WebGLRenderer {
    // What the canvas holds is a WebGPURenderer (render/webgpuRenderer.ts), which R3F's own types don't say.
    isWebGPURenderer?: boolean;
    backend?: any;
    onDeviceLost?(info: { api: string; message: string; reason: string; originalEvent: unknown }): void;
  }
}
// The cascades' own step, which fits them to the view; three's types leave it out as private.
declare module 'three/examples/jsm/csm/CSMShadowNode.js' {
  interface CSMShadowNode {
    _updateShadowBounds(): void;
  }
}
// Of three's nodes: a read's mip level may be a plain number, as everywhere else a node is asked for, and a matrix has columns.
declare module 'three/src/nodes/core/Node.js' {
  interface NodeExtensions<TNodeType> {
    level(mip: number): this;
  }
  interface Mat3Extensions {
    element(column: number): import('three/webgpu').Node<'vec3'>;
  }
  interface Mat4Extensions {
    element(column: number): import('three/webgpu').Node<'vec4'>;
  }
}

declare global {
  interface Window {
    /** The graphics card and a device on it, asked for by the page itself before it is painted (index.html); absent where nothing asked. */
    __card?: Promise<GPUAdapter | null>;
    __device?: Promise<GPUDevice | undefined>;
    /** What the first picture asks of the card, written down by the build; nothing in a dev server. */
    __first?: Promise<import('../render/askAhead.ts').Programs | null>;
    __programs?: (name: 'first' | 'next') => Promise<import('../render/askAhead.ts').Programs | null>;
    /** How many of the first picture's programs were asked for as the page opened, and how many the renderer took up (render/askAhead.ts). */
    __askedAhead?: { asked: number; taken: number };
    /** At an address the game had before: what the new one says of itself (index.html, game/newHome.ts). */
    __home?: Promise<{ open?: unknown } | null>;
    [hook: `__${string}`]: any;
    webkitAudioContext?: typeof AudioContext;
    /** The page's store and verbs, for whoever drives it from outside: the specs, the probes, prod-smoke (index.tsx). */
    useGameStore?: typeof import('../store/useGameStore.tsx').useGameStore;
    GameMethods?: typeof import('../GameMethods.ts').GameMethods;
    gc?: () => void;
  }
  interface Navigator {
    deviceMemory?: number;
  }
  interface Performance {
    memory?: { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number };
  }
}
