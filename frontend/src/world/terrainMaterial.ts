// terrainMaterial.js — the near terrain's land material and the shader patch its onBeforeCompile runs.
//
// It lives apart from Terrain.jsx because that module cannot be imported under node (it starts the terrain worker at
// module scope and pulls in React, rapier and the store), and a shader patch nothing can run is checked only by reading
// its text. Here a node gate hands onBeforeCompile three's own shader source and reads what three would compile
// (tests/gates/terrain-shader-patch-gates.test.js). Terrain.jsx draws every chunk with this material and writes its
// per-frame uniforms through userData.shader.
import { CAVE_GLSL } from './caves/look.ts';
import { eyeLight } from './caves/eyeLight.ts';
import * as THREE from 'three';
import { BIOME_TINT, AO_FLOOR, BIOME_NAMES } from './biomeTable.ts';
import { TERRAIN_SURFACE } from './terrainSurface.ts';
import { biomeTintGlsl, biomeTintMask } from './terrainTint.ts';
import { sharedVoxelTextures, type TileStack } from './proceduralTextures.ts';
import { sunDirRef, cloudCoverRef } from '../render/mood.js';
import { cloudShadowGlsl } from '../render/cloudField.js';
import { aerialGlsl } from '../render/aerialPerspective.js';
import { landGradeGlsl } from '../render/landGrade.js';
import { oreGlowTable, oreGlowGlsl, oreGlowTexture } from './oreGlow.ts';
import { leafFeelGlsl } from './leafFeel.ts';
import { faceLayerGlsl, TEXTURE_LAYER_COUNT } from './materialGrammar.ts';
import { smoothSurfaceGlsl } from './smoothSurface.ts';

// The textures are baked on the first compile, not at import: Terrain.jsx imports this module before it spawns the
// terrain worker, so a bake here would hold the main thread ahead of the worker instead of running beside it.
let baked: { voxelTextures: TileStack; oreGlowTex: TileStack } | null = null;
/** The block texture array and the ore glow array, baked once on first use and shared by both terrain materials. */
export function terrainTextures() {
    if (!baked) {
        const voxelTextures = sharedVoxelTextures(); // the ONE block texture array (the far field averages the same one)
        // The nuggets' glow, baked from the array's level 0 and mipped on its own.
        baked = { voxelTextures, oreGlowTex: oreGlowTexture(voxelTextures) };
    }
    return baked;
}

// The opaque land material: water is the Ocean.jsx plane's, so every quad drawn here is land (de-tile, vertex AO,
// danger-mood grade, aerial perspective).
export const terrainMaterial = new THREE.MeshStandardMaterial({
    ...TERRAIN_SURFACE,
    vertexColors: true,
    transparent: false,
    depthWrite: true,
    side: THREE.FrontSide
});

// Which material the chunks draw with. The classic one, unless the renderer factory has installed the node material
// (`?renderer=webgpu`, render/webgpuRenderer.js), which it does before the Canvas mounts, so no chunk ever draws with
// the other. Terrain.jsx reads it at render and in its frame loop.
let active: THREE.Material = terrainMaterial;
export const activeTerrainMaterial = () => active;
export function setActiveTerrainMaterial(material: THREE.Material) {
    active = material;
}

/** What a cave takes from the sky's light where the player stands. */
const skyTaken = { get value() { return 1 / eyeLight.open; } };
const compileShader = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    const { voxelTextures, oreGlowTex } = terrainTextures();
    shader.uniforms.mood = { value: 0.0 }; // 0 explore, 1 dusk, 2 obsidian (spec §4)
    shader.uniforms.voxelTextures = { value: voxelTextures };
    shader.uniforms.skyHorizon = { value: new THREE.Color(0.6, 0.75, 0.9) }; // S2 aerial-perspective haze target (set per-frame from the sky frame, skyFrameRef)
    // S11 sky-coloured AO. Initialised to a neutral grey at the floor's luminance, so a frame drawn before the first
    // useFrame tick writes the sky colour shows no wrong colour.
    shader.uniforms.uAoFloor = { value: new THREE.Color(AO_FLOOR, AO_FLOOR, AO_FLOOR) };
    // EXTERNAL-BASELINE #5: cloud shadows. The clock and the sun are written per frame (Terrain.jsx's useFrame).
    shader.uniforms.uTime = { value: 0 };
    shader.uniforms.uTaken = skyTaken;
    shader.uniforms.uSunDir = { value: sunDirRef.current.clone() };
    shader.uniforms.uCloudCover = { value: cloudCoverRef.current };
    // EXTERNAL-BASELINE-R2 #3: the ore nuggets glow at night (world/oreGlow.js). A static per-layer table.
    shader.uniforms.uOreGlow = { value: oreGlowUniform };
    shader.uniforms.uOreGlowTex = { value: oreGlowTex };

    // Vertex Shader: forwards land varyings (blockType, world height/pos, AO) to the fragment. The GLSL here carries
    // no comments, because a template's text ships in the boot bundle; they are on the JS side instead.
    // vBiome: the biome id (color.g), flat because it is per column and never interpolated. aAO: the vertex AO factor
    // 0..3 (the mesher's cornerAO), forwarded to vAO, with the light under the ground in its high bits (world/caves/light.ts packLight). vWorldPos: the world position, for the de-tile's per-cell value.
    shader.vertexShader = `
        flat varying float vBlockType;
        flat varying float vBiome;
        varying float vWorldY;
        attribute float aAO;
        varying float vAO;
        varying vec3 vWorldPos;
        ${CAVE_GLSL.decl}
        ${LEAF_GLSL.vertexDecl}
        ${FACE_GLSL.vertexDecl}
        ${SMOOTH_GLSL.vertexDecl}
        #ifndef USE_UV
        varying vec2 vUv;
        #endif
        ${shader.vertexShader}
    `;

    // The biome id rides in colour g, the channel the mesher leaves free; vAO (0..3) becomes the fragment's diffuse
    // multiplier.
    shader.vertexShader = shader.vertexShader.replace(
        'void main() {',
        `
        void main() {
            vBlockType = color.r;
            ${CAVE_GLSL.vertex}
            vUv = uv;
            ${FACE_GLSL.vertex}
            ${SMOOTH_GLSL.vertex}
`
    );

    // vWorldY drives the land's aerial-perspective grade. LEAF SWAY (EXTERNAL-BASELINE-R2 #2; world/leafFeel.js): leaves
    // only, phase from the WORLD position so a merged canopy moves as a mass; vWorldPos stays the rest position, so the
    // de-tile jitter does not crawl.
    shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vWorldY = (modelMatrix * vec4(position, 1.0)).y;
        vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
        ${LEAF_GLSL.vertex}
        `
    );

    // Fragment Shader: land albedo (texture-array sample + linear decode), de-tile jitter, vertex AO,
    // danger-mood grade, and the distance aerial-perspective haze. skyHorizon (S2): the haze colour, the sky's horizon,
    // set per frame. uAoFloor (S11): the colour a fully occluded corner reads as (the sky's hue at a fixed luminance).
    shader.fragmentShader = `
        precision highp sampler2DArray;
        uniform sampler2DArray voxelTextures;
        uniform float mood;
        uniform vec3 skyHorizon;
        uniform vec3 uAoFloor;
        flat varying float vBlockType;
        flat varying float vBiome;
        ${FACE_GLSL.fragmentDecl}
        ${SMOOTH_GLSL.fragmentDecl}
        ${TINT_GLSL.decl}
        ${CLOUD_SHADOW_GLSL.decl}
        ${ORE_GLOW_GLSL.decl}
        varying float vWorldY;
        varying float vAO;
        varying vec3 vWorldPos;
        ${CAVE_GLSL.taken}
        ${CAVE_GLSL.decl}
        #ifndef USE_UV
        varying vec2 vUv;
        #endif
        ${shader.fragmentShader}
    `;

    // The land's albedo, in order:
    // - layerIndex: the block type rounded to the nearest integer, so interpolation drift cannot truncate it to layer 0.
    //   It stays the block type, which the ore glow and the leaf feel key on; the biome tint keys on texLayer, the tile
    //   this face shows (world/materialGrammar.js: a block's top, side or underside layer).
    // - The tile, sampled from its array layer at the raw vUv, NOT fract(vUv): the texture wraps REPEAT, and fract makes
    //   the UV derivative jump at every block edge, where the GPU would pick the smallest mip and draw a grid line.
    // - The array (a CompressedArrayTexture of plain RGBA8 levels) stores sRGB bytes at every mip and is sampled through a
    //   custom sampler2DArray (material.colorSpace is a no-op), so it is decoded to linear here, upstream of lighting.
    // - The danger-mood grade (spec §4): cooler and less saturated toward dusk, near-monochrome at obsidian. The
    //   arithmetic lives in render/landGrade.js; the far field grades by the same lines.
    // - SMOOTH GROUND (world/smoothSurface.js): a fragment whose vertex carries colour b 1 replaces the face's tile with
    //   three world-space projections, blended by the normal and tinted per projection; the block face's de-tile and tint
    //   are off there, since a per-cell step would draw the voxel grid back onto a slope.
    // - De-tile (world/detile.js tileValueOffset's twin): a per-world-cell value jitter, bounded +/-0.08, flat (no normal
    //   map), static per cell. No water guard: the mesher emits no water faces
    //   (mesher-geometry-gates.test.js); a water face reaching this material needs a guard here first.
    // - S1 vertex AO (aAO 0..3, the mesher's cornerAO): darkens concave corners before lighting, toward a floor that is
    //   a COLOUR: a contact shadow is lit by the sky, so a crevice at noon is blue and at dusk warm. Its luminance is held
    //   at 0.55 in every mood (aoFloorColor); multiplying by the sky colour directly would crush crevices to black at
    //   dusk and night.
    // - BIOME TINT: six of ten biomes share surfaceBlock 1. The multiplier arrives luminance-normalised, so it shifts hue
    //   without darkening; the index is clamped against a corrupt attribute; only the natural surface tiles take it
    //   (world/terrainTint.js), and the array and the clamp are sized from BIOME_NAMES.
    shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        float layerIndex = floor(vBlockType + 0.5);
        ${FACE_GLSL.fragment}
        ${SMOOTH_GLSL.gradients}
        vec4 texColor = texture(voxelTextures, vec3(vUv.x, vUv.y, texLayer));
        vec3 landRgb = pow(texColor.rgb, vec3(2.2));
        float smoothGround = 0.0;
        if (${SMOOTH_GLSL.mark}) {
            ${SMOOTH_GLSL.weights}
            ${SMOOTH_GLSL.project}
            ${SMOOTH_BLEND}
            smoothGround = 1.0;
        }
        diffuseColor = vec4(diffuse * landRgb, texColor.a);
        ${LAND_GRADE_GLSL}
        float dh = sin(floor(vWorldPos.x) * 12.989 + floor(vWorldPos.y) * 78.233 + floor(vWorldPos.z) * 37.719) * 43758.5453;
        diffuseColor.rgb *= (1.0 + (fract(dh) - 0.5) * 0.16 * (1.0 - smoothGround));
        diffuseColor.rgb *= mix(uAoFloor, vec3(1.0), clamp(vAO / 3.0, 0.0, 1.0));
        if (smoothGround < 0.5) {
            ${TINT_GLSL.apply}
        }
        `
    );

    // ORE GLOW (EXTERNAL-BASELINE-R2 #3; world/oreGlow.js) and LEAF TRANSLUCENCY (R2 #2; world/leafFeel.js): right after
    // three sums the material's emissive, so the glow
    // is light the surface GIVES (unshadowed, untouched by AO) and the bloom halos it. texColor and layerIndex come from
    // the <color_fragment> patch above, earlier in the same main(); vUv is the land's varying.
    shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
        #include <emissivemap_fragment>
        ${ORE_GLOW_GLSL.apply}
        ${LEAF_GLSL.fragment}
        `
    );

    // CLOUD SHADOWS (EXTERNAL-BASELINE #5; render/cloudField.js cloudShadowGlsl). Right after the lights are
    // summed and before they are combined: only the DIRECT terms are dimmed, so ambient and sky bounce stay.
    shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `
        #include <lights_fragment_end>
        ${CLOUD_SHADOW_GLSL.apply}
        ${CAVE_GLSL.lights}
        `
    );

    // S2 aerial perspective (non-water LAND): distant terrain hazes toward the sky-horizon colour so far mountains read
    // as atmospheric DEPTH, not a dark wall (the height fog only fogs LOW areas, so tall distant terrain never faded).
    // Pure view distance plus a gentle desaturation. The arithmetic and its tunables live in render/aerialPerspective.js;
    // the far field hazes by the same lines.
    shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        #include <opaque_fragment>
        ${AERIAL_GLSL}
        `
    );
};

/**
 * BIOME TINT — the uniform, precomputed on the CPU (world/biomeTable.js BIOME_TINT) so the shader is one multiply.
 * Each biome's tint is normalised to unit luminance, so the strength dial shifts HUE only and never brightness: a
 * plain `c * tint` would darken every biome, since all ten tints have luminance below white. One table, which the
 * wind-grass blades read too, so the ground and the blades cannot drift apart.
 */
const biomeTintUniform = BIOME_TINT;
// Sized from the biome table and from the grammar's layer count, which the texture array is built to
// (material-grammar-gates.test.js holds the two equal), so no literal can fall out of step with the data it indexes.
const TEX_LAYERS = TEXTURE_LAYER_COUNT;
const TINT_GLSL = biomeTintGlsl(undefined, TEX_LAYERS);
const CLOUD_SHADOW_GLSL = cloudShadowGlsl(); // the same field the sky dome draws (render/skyDome.js)
const AERIAL_GLSL = aerialGlsl(); // shared with the far field (world/FarFieldView.tsx)
const LAND_GRADE_GLSL = landGradeGlsl(); // shared with the far field (world/FarFieldView.tsx)
const biomeTintMaskUniform = biomeTintMask(TEX_LAYERS);
const ORE_GLOW_GLSL = oreGlowGlsl(TEX_LAYERS);
const LEAF_GLSL = leafFeelGlsl();
const FACE_GLSL = faceLayerGlsl();
const SMOOTH_GLSL = smoothSurfaceGlsl();
// The three projections blended by their weights, each tinted by the biome when its own tile takes the tint (a grass
// top does, its dirt underside does not), so the tint fades with the turf instead of switching at a line; the block
// face's own tint is skipped below. The block index the ore glow and the leaf feel read becomes air's (neither): a
// smooth face has no tile coordinates for the nugget mask, and leaves are never smooth ground.
const SMOOTH_BLEND = [
    `vec3 smoothTint = uBiomeTint[int(clamp(vBiome, 0.0, ${(BIOME_NAMES.length - 1).toFixed(1)}))];`,
    `float smoothUpTint = uBiomeTintMask[int(clamp(smoothUp, 0.0, ${(TEX_LAYERS - 1).toFixed(1)}))];`,
    `float smoothSideTint = uBiomeTintMask[int(clamp(smoothSide, 0.0, ${(TEX_LAYERS - 1).toFixed(1)}))];`,
    'vec3 smoothSideRgb = (smoothX * smoothW.x + smoothZ * smoothW.z) * mix(vec3(1.0), smoothTint, smoothSideTint);',
    'landRgb = smoothSideRgb + smoothY * smoothW.y * mix(vec3(1.0), smoothTint, smoothUpTint);',
    'texColor.a = 1.0;',
    'layerIndex = 0.0;',
].join('\n');
const oreGlowUniform = oreGlowTable(TEX_LAYERS);

terrainMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uBiomeTint = { value: biomeTintUniform };
    shader.uniforms.uBiomeTintMask = { value: biomeTintMaskUniform };
    compileShader(shader);
    terrainMaterial.userData.shader = shader;
};
