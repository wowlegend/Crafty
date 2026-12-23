/** What a shader's sums are made of, by short names. Types only: three's node build must stay out of the boot chunk. */
import type { Color, Vector3 } from 'three';
import type { Node, UniformNode } from 'three/webgpu';

export type Float = Node<'float'>;
export type Vec2 = Node<'vec2'>;
export type Vec3 = Node<'vec3'>;
export type Vec4 = Node<'vec4'>;
/** The uniform that holds a `V`. A colour is the vec3 it is in the shader: three's types leave most sums out of a colour. */
export type UniformOf<V extends number | Color | Vector3> = V extends number ? UniformNode<'float', number> : UniformNode<'vec3', V>;
export type Tint = UniformOf<Color>;
/** A sum done a channel at a time: what goes in is what comes out. */
export interface PerChannel { (v: Float, by: Float): Float; (v: Vec2, by: Vec2 | Float): Vec2; (v: Vec3, by: Vec3 | Float): Vec3 }
