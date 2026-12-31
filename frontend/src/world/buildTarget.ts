// The cell a left click mines and the build outline frames, from the build ray's hit: one rule, so the outline frames what the click takes.
import { steadyEye } from '../combat/swingOrigin.ts';
import { smoothHitCell, type Edits } from './smoothHit.ts';
import type { Point } from '../types/place.ts';
import type { GameState } from '../store/gameState.ts';

const _eye = { x: 0, y: 0, z: 0 };

/**
 * A player whose eye is inside a placed block takes that block: from inside, the ray meets the block's own inner face and the step past the
 * hit would land in the cell beyond, so they could neither see it nor clear it (an old save can hold one). Only placed blocks are known on
 * the main thread. The eye is the body's, not the camera's, which carries the shake and stands behind a beast.
 *
 * `scaledDirection` is the ray's direction times its distance (castBuildRay): the step into the hit block is 0.01 of that. With a `normal`
 * off a cube's face (smooth ground) the cell is the one behind the hit along it (smoothHit.ts).
 */
export function mineTarget(hitPoint: Point, scaledDirection: Point, { playerRigidBodyRef, worldBlocks }: Partial<Pick<GameState, 'playerRigidBodyRef' | 'worldBlocks'>>, normal: Point | null = null): Point {
    const body = playerRigidBodyRef?.current;
    if (body) {
        const eye = steadyEye(body.translation(), _eye);
        const ex = Math.floor(eye.x), ey = Math.floor(eye.y), ez = Math.floor(eye.z);
        if (worldBlocks?.get(`${ex}_${ey}_${ez}`)) return { x: ex, y: ey, z: ez };
    }
    const ground = smoothHitCell(hitPoint, normal, -1, worldBlocks);
    if (ground) return ground;
    return {
        x: Math.floor(hitPoint.x + scaledDirection.x * 0.01),
        y: Math.floor(hitPoint.y + scaledDirection.y * 0.01),
        z: Math.floor(hitPoint.z + scaledDirection.z * 0.01),
    };
}

/**
 * The cell a right click places into: on smooth ground the air cell in front of the hit along its normal, on a cube's face the cell 0.01 m
 * out along it (with no normal, back along the ray): the cube's rule, asked of a smooth slope, names the solid cell under the hit.
 */
export function placeTarget(hitPoint: Point, normal: Point | null, direction: Point, worldBlocks?: Edits): Point {
    const air = smoothHitCell(hitPoint, normal, 1, worldBlocks);
    if (air) return air;
    const d = normal || { x: -direction.x, y: -direction.y, z: -direction.z };
    return {
        x: Math.floor(hitPoint.x + d.x * 0.01),
        y: Math.floor(hitPoint.y + d.y * 0.01),
        z: Math.floor(hitPoint.z + d.z * 0.01),
    };
}
