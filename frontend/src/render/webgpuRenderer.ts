import { WebGPURenderer } from 'three/webgpu';
import type { Texture } from 'three';
import { setActiveTerrainMaterial, terrainTextures } from '../world/terrainMaterial.ts';
import { createTerrainNodeMaterial } from '../world/terrainNodeMaterial.ts';
import { setFarLandComponent } from '../world/FarFieldView.tsx';
import { FarLand } from '../world/FarLand.tsx';
import { setWaterSurface } from './Ocean.tsx';
import { WaterSurface } from './WaterSurface.tsx';
import { setCoverMaterials } from './GroundCover.tsx';
import { createGrassNodeMaterial } from './grassNodeMaterial.ts';
import { createCoverPropNodeMaterial } from './coverPropNodeMaterial.ts';
import { setSkyDomeMaterialFactory } from './skyDome.ts';
import { createSkyDomeNodeMaterial } from './skyDomeNodeMaterial.ts';
import { shown } from '../utils/turns.ts';
import { buildAhead } from './buildAhead.ts';
import { skyLight } from './skyLight.ts';
import { setSkyLife } from './skyLifeSlot.ts';
import { SkyLife, createSunNodeMaterial } from './SkyLife.tsx';
import { setMobToonMaterialClass } from './MobToonMaterial.tsx';
import { setMobRealMaterialClass } from './MobRealMaterial.tsx';
import { BodyGlowNodeMaterial, GreatBodyNodeMaterial, GreatGlowNodeMaterial, MobRealNodeMaterial, MobToonNodeMaterial, OwnBodyNodeMaterial } from './mobToonNodeMaterial.ts';
import { setRibbonMaterialFactory } from './ribbonMaterial.ts';
import { createRibbonNodeMaterial } from './ribbonNodeMaterial.ts';
import { setMoteMaterialFactory } from './moteMaterial.ts';
import { createMistNodeMaterial, createMoteNodeMaterial } from './moteNodeMaterial.ts';
import { setHazardMarkMaterialFactory } from './hazardMarkMaterial.ts';
import { createHazardMarkNodeMaterial } from './hazardMarkNodeMaterial.ts';
import { setHazardPuffMaterialFactory } from './hazardPuffMaterial.ts';
import { createHazardPuffNodeMaterial } from './hazardPuffNodeMaterial.ts';
import { setDustMaterialFactory } from './dustMaterial.ts';
import { createDustNodeMaterial } from './dustNodeMaterial.ts';
import { setOreMaterialFactory } from './ore/oreMaterial.ts';
import { createOreNodeMaterial } from './ore/oreNodeMaterial.ts';
import { setValueFloorInstaller } from './valueFloor.ts';
import { installValueFloorNode } from './valueFloorNode.ts';
import { setOutlinesComponent } from './Outlines.tsx';
import { NodeOutlines } from './outlineNode.tsx';
import { setTreeMaterials } from './trees/treePainter.ts';
import { TreeNodeMaterial, TreeShadowNodeMaterial } from './trees/treeNodeMaterial.ts';
import { setNodePostFx } from './postFxSlot.tsx';
import { NodePostFX } from './nodePostFx.tsx';
import { setHeightFogNodeFactory } from './heightFog.ts';
import { createHeightFogNode } from './heightFogNode.ts';
import { installUniformArena } from './uniformArena.ts';
import { installQuickDraws } from './quickDraws.ts';
import { installSharpTextures } from './sharpTextures.ts';
import { drawInOnePass } from './onePass.ts';
import { bringGraphicsBack } from './graphicsBack.ts';
import { livingDevice } from './pageDevice.ts';
import { restage, type StagedRenderer } from './stagedDraws.ts';
import { installLetGo } from './letGo.ts';
import { installHandOver } from './handOver.ts';
import { installPictureLoader } from './pictureLoader.ts';
import { makeSunCascades } from './sunCascadesNode.ts';
import { setPlaceMaterialFactory, setHearthFireFactory } from './placeMaterial.ts';
import { createPlaceNodeMaterial } from './placeNodeMaterial.ts';
import { hearthFireNodes } from './hearthFireNode.ts';
import { setSunCascadeFactory, setShadowSoftener } from './sunCascades.ts';
import { softenSunShadow, fitShadowBias } from './sunShadowFilter.ts';
import { setSkyLightInstaller } from './skyLightSlot.ts';
import { installSkyLight, shareSkyLight } from './skyLightNode.ts';
import { setSurfaceFactory } from './surface.ts';
import { surfaceNodeMaterial } from './surfaceNode.ts';
import { installSamePrograms } from './samePrograms.ts';

/**
 * R3F's async `gl` factory where WebGPU draws (render/rendererBackend.ts). GameScene imports this module dynamically, so
 * it and three's WebGPU build are fetched only there (vite.config.js keeps the build out of the boot `three` chunk). R3F
 * 9.8 configures and renders the renderer as soon as the promise settles, so init() is awaited first. The node materials this renderer needs in place of the classic ones' shader
 * patches are installed before it is returned, and so before the Canvas mounts a chunk.
 */
export async function createWebGPURenderer(defaults: object, options: object) {
  // Only the chain's last picture is drawn to the canvas itself (postFxSlot.tsx ChainDrawsAlone), and that needs no depth.
  // The device the page itself asked for (index.html), once: the next one is asked for by three.
  const asked = livingDevice();
  terrainTextures(); // built while the browser opens it, not after
  const device = await asked;
  delete window.__device;
  const renderer = new WebGPURenderer({ ...defaults, ...options, ...(device && { device }), depth: (defaults as { depth?: boolean }).depth ?? false });
  await renderer.init();
  installSamePrograms(renderer);
  const backend = renderer.backend as typeof renderer.backend & { isWebGPUBackend?: boolean; parameters: { device?: GPUDevice } };
  delete backend.parameters.device; // a renderer that lost its card asks for another by these
  if (backend?.isWebGPUBackend) {
    quicken(renderer);
    drawInOnePass(renderer as unknown as Parameters<typeof drawInOnePass>[0]);
    installPictureLoader();
  }
  setActiveTerrainMaterial(createTerrainNodeMaterial());
  setFarLandComponent(FarLand);
  setWaterSurface(WaterSurface);
  setCoverMaterials({ grass: createGrassNodeMaterial, props: createCoverPropNodeMaterial });
  setSkyDomeMaterialFactory(createSkyDomeNodeMaterial);
  setSkyLife(SkyLife, createSunNodeMaterial);
  setMobToonMaterialClass(MobToonNodeMaterial);
  setMobRealMaterialClass(MobRealNodeMaterial, GreatBodyNodeMaterial, GreatGlowNodeMaterial, OwnBodyNodeMaterial, BodyGlowNodeMaterial);
  setRibbonMaterialFactory(createRibbonNodeMaterial);
  setMoteMaterialFactory(createMoteNodeMaterial, createMistNodeMaterial);
  setHazardMarkMaterialFactory(createHazardMarkNodeMaterial);
  setHazardPuffMaterialFactory(createHazardPuffNodeMaterial);
  setDustMaterialFactory(createDustNodeMaterial);
  setOreMaterialFactory(createOreNodeMaterial);
  setValueFloorInstaller(installValueFloorNode);
  setOutlinesComponent(NodeOutlines);
  setTreeMaterials((layers) => ({ body: new TreeNodeMaterial(layers), shadow: new TreeShadowNodeMaterial(layers) }));
  setNodePostFx(NodePostFX);
  setHeightFogNodeFactory(createHeightFogNode);
  setSunCascadeFactory(makeSunCascades);
  setPlaceMaterialFactory(createPlaceNodeMaterial);
  setHearthFireFactory(hearthFireNodes);
  // The soft edge reads the map's own depth, which three's WebGL 2 backend cannot do beside a compared read.
  setShadowSoftener(backend.isWebGPUBackend ? softenSunShadow : fitShadowBias);
  setSkyLightInstaller(installSkyLight);
  shareSkyLight(renderer);
  setSurfaceFactory(surfaceNodeMaterial);
  if (backend?.isWebGPUBackend) void shown().then(() => readyMirrors(renderer));
  return renderer;
}

/** The first body with metal on it has three blur the sky for it, with programs of its own: built before one comes, or the card stands still for them. */
function readyMirrors(renderer: WebGPURenderer) {
  const generator = (renderer as unknown as { getPMREMGenerator(): { fromEquirectangular(sky: Texture, into?: object | null): { dispose(): void } } }).getPMREMGenerator();
  const blur = generator.fromEquirectangular, early: Texture[] = [];
  let mine: { dispose(): void } | null = null;
  const built = buildAhead(renderer, () => { mine = generator.fromEquirectangular(skyLight()); });
  // One blurred meanwhile, for a body that is here already, is blurred with programs that are not: once more when they are.
  generator.fromEquirectangular = function meanwhile(sky, into) { early.push(sky); return blur.call(this, sky, into); };
  return built.then(() => {
    generator.fromEquirectangular = blur;
    mine?.dispose();
    for (const sky of new Set(early)) sky.needsPMREMUpdate = true;
  });
}

/** What the game puts over three's own drawing, once the backend has its device. */
function quicken(renderer: WebGPURenderer) {
  installHandOver((renderer.backend as unknown as { device: GPUDevice }).device.queue);
  installUniformArena(renderer.backend as unknown as Parameters<typeof installUniformArena>[0]);
  installLetGo(renderer.backend as unknown as Parameters<typeof installLetGo>[0]);
  installQuickDraws(renderer as unknown as Parameters<typeof installQuickDraws>[0]);
  installSharpTextures(renderer);
}

/** A new device under a renderer that lost its own. False when the browser gives none. */
export const reopenWebGPU = (renderer: WebGPURenderer) => bringGraphicsBack(renderer, () => {
  quicken(renderer);
  restage(renderer as unknown as StagedRenderer);
});
