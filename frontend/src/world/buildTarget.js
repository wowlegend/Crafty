// The cell a left click mines and the build outline frames, from the build ray's hit (world/buildRay.js castBuildRay and
// Terrain.jsx's TargetOutline share it, so the outline always frames the cell the click takes).
import { steadyEye } from '../combat/swingOrigin.js';
import { smoothHitCell } from './smoothHit.ts';

const _eye = { x: 0, y: 0, z: 0 };

/**
 * A player whose eye is inside a placed block takes that block. From inside, the ray meets the block's own inner face, so
 * the step past the hit lands in the cell beyond, and a left click mined a neighbour while the block around the player
 * stayed: the player could neither see it (its faces point outward) nor clear it. world/placeAtHit.js no longer places
 * into the body, but a save written before it can still hold such a block (Kevin, 2026-10-30). Only placed blocks are
 * known on the main thread (store.worldBlocks); generated terrain is the worker's.
 *
 * The eye is the body's (combat/swingOrigin.js steadyEye), not the camera: the camera carries the walk bob, screen shake
 * (2.43 m off the body in a dodge's first frame) and, through a beast form, a third-person view up to 4.5 m behind and
 * 2.2 m above the body (game/transformCam.js). Asked of the camera, a roar inside the player's own walls took the wall
 * block the camera sat in, behind the player.
 *
 * @param {{x:number,y:number,z:number}} hitPoint where the build ray met a collider
 * @param {{x:number,y:number,z:number}} scaledDirection the ray's direction already multiplied by its time of impact
 *   (castBuildRay's preserved quirk: the step into the hit block is 0.01 of that, not 0.01 m)
 * @param {{playerRigidBodyRef?: {current: ?{translation: () => {x:number,y:number,z:number}}}, worldBlocks?: Map<string, number>}} store
 *   the store's state: the player's body, and the placed blocks keyed `x_y_z` (0 = mined)
 * @param {?{x:number,y:number,z:number}} [normal] the surface normal at the hit: off a cube's face (smooth ground), the
 *   cell is the one behind the hit along it (world/smoothHit.js)
 * @returns {{x:number,y:number,z:number}} the cell
 */
export function mineTarget(hitPoint, scaledDirection, { playerRigidBodyRef, worldBlocks }, normal = null) {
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
 * The cell a right click places into, from the same hit: on smooth ground the air cell in front of the hit along its
 * normal (world/smoothHit.js), on a cube's face the cell 0.01 m out along the normal (with no normal, back along the
 * ray). The build ray hands it out (world/buildRay.js placeCell) so a test reads the cell the click fills, not its own
 * copy of the rule: the cube rule, asked of a smooth slope, names the solid cell under the hit.
 *
 * @param {{x:number,y:number,z:number}} hitPoint where the build ray met a collider
 * @param {?{x:number,y:number,z:number}} normal the surface normal at the hit
 * @param {{x:number,y:number,z:number}} direction the ray's direction (castBuildRay's is scaled by the time of impact)
 * @param {Map<string, number>} [worldBlocks] the placed blocks keyed `x_y_z` (0 = mined)
 * @returns {{x:number,y:number,z:number}} the cell
 */
export function placeTarget(hitPoint, normal, direction, worldBlocks) {
    const air = smoothHitCell(hitPoint, normal, 1, worldBlocks);
    if (air) return air;
    const d = normal || { x: -direction.x, y: -direction.y, z: -direction.z };
    return {
        x: Math.floor(hitPoint.x + d.x * 0.01),
        y: Math.floor(hitPoint.y + d.y * 0.01),
        z: Math.floor(hitPoint.z + d.z * 0.01),
    };
}
