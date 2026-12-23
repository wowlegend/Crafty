// What the libraries' own types leave out, for the JavaScript that has not been moved yet and for TypeScript alike.
import type { ReactNode, ComponentType, RefObject } from 'react';

declare module 'react' {
  // The runtime takes no argument; React 19's types ask for one.
  function useRef<T = any>(): RefObject<T>;
  // Around a component written in JavaScript these two come out as taking no props at all.
  function memo<T extends ComponentType<any>>(Component: T): T & { displayName?: string };
  function forwardRef(render: (props: any, ref: any) => ReactNode): ComponentType<any>;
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
declare module 'three/src/materials/Material.js' {
  interface Material {
    /** What a node material hangs its uniforms on, so the same code drives it and its GLSL twin. */
    uniforms?: any;
  }
}
declare module 'three/src/renderers/WebGLRenderer.js' {
  interface WebGLRenderer {
    // The canvas may hold a WebGPURenderer instead (render/webgpuRenderer.js).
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
    [hook: `__${string}`]: any;
    webkitAudioContext?: typeof AudioContext;
    /** The page's store and verbs, for whoever drives it from outside: the specs, the probes, prod-smoke (index.tsx). */
    useGameStore?: typeof import('../store/useGameStore.jsx').useGameStore;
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
