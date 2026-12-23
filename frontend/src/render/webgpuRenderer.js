import { WebGPURenderer } from 'three/webgpu';
import { setActiveTerrainMaterial, terrainTextures } from '../world/terrainMaterial.js';
import { createTerrainNodeMaterial } from '../world/terrainNodeMaterial.js';
import { setFarLandComponent } from '../world/FarFieldView.tsx';
import { FarLand } from '../world/FarLand.jsx';
import { setWaterSurface } from './Ocean.jsx';
import { WaterSurface } from './WaterSurface.jsx';
import { setCoverMaterials } from './GroundCover.jsx';
import { createGrassNodeMaterial } from './grassNodeMaterial.js';
import { createCoverPropNodeMaterial } from './coverPropNodeMaterial.js';
import { setSkyDomeMaterialFactory } from './skyDome.js';
import { createSkyDomeNodeMaterial } from './skyDomeNodeMaterial.js';
import { setSkyLife } from './skyLifeSlot.js';
import { SkyLife, createSunNodeMaterial } from './SkyLife.jsx';
import { setSparkMaterialFactory } from '../world/GPUSparkSystem.jsx';
import { createSparkNodeMaterial } from '../world/sparkNodeMaterial.js';
import { setMobToonMaterialClass } from './MobToonMaterial.jsx';
import { setMobRealMaterialClass } from './MobRealMaterial.jsx';
import { MobRealNodeMaterial, MobToonNodeMaterial } from './mobToonNodeMaterial.js';
import { setRibbonMaterialFactory } from './ribbonMaterial.js';
import { createRibbonNodeMaterial } from './ribbonNodeMaterial.js';
import { setMoteMaterialFactory } from './moteMaterial.js';
import { setImpactMarkMaterialFactory } from './impactMarkMaterial.js';
import { createImpactMarkNodeMaterial } from './impactMarkNodeMaterial.js';
import { createMoteNodeMaterial } from './moteNodeMaterial.js';
import { setHazardMarkMaterialFactory } from './hazardMarkMaterial.ts';
import { createHazardMarkNodeMaterial } from './hazardMarkNodeMaterial.ts';
import { setHazardPuffMaterialFactory } from './hazardPuffMaterial.ts';
import { createHazardPuffNodeMaterial } from './hazardPuffNodeMaterial.ts';
import { setValueFloorInstaller } from './valueFloor.js';
import { installValueFloorNode } from './valueFloorNode.js';
import { setOutlinesComponent } from './Outlines.jsx';
import { NodeOutlines } from './outlineNode.jsx';
import { setTreeMaterials } from './trees/treePainter.js';
import { TreeNodeMaterial, TreeShadowNodeMaterial } from './trees/treeNodeMaterial.js';
import { setNodePostFx } from './postFxSlot.jsx';
import { NodePostFX } from './nodePostFx.jsx';
import { setHeightFogNodeFactory } from './heightFog.js';
import { createHeightFogNode } from './heightFogNode.js';
import { installUniformArena } from './uniformArena.js';
import { installQuickDraws } from './quickDraws.ts';
import { installPictureLoader } from './pictureLoader.ts';
import { makeSunCascades } from './sunCascadesNode.js';
import { setPlaceMaterialFactory, setHearthFireFactory } from './placeMaterial.js';
import { createPlaceNodeMaterial } from './placeNodeMaterial.js';
import { hearthFireNodes } from './hearthFireNode.js';
import { setSunCascadeFactory, setShadowSoftener } from './sunCascades.js';
import { softenSunShadow, fitShadowBias } from './sunShadowFilter.ts';
import { setSkyLightInstaller } from './skyLightSlot.ts';
import { installSkyLight, shareSkyLight } from './skyLightNode.ts';
import { setSurfaceFactory } from './surface.ts';
import { surfaceNodeMaterial } from './surfaceNode.ts';

/**
 * R3F's async `gl` factory where WebGPU draws (render/rendererBackend.js). GameScene imports this module dynamically, so
 * it and three's WebGPU build are fetched only there (vite.config.js keeps the build out of the boot `three` chunk). R3F
 * 9.8 configures and renders the renderer as soon as the promise settles, so init() is awaited first. The node materials this renderer needs in place of the classic ones' shader
 * patches are installed before it is returned, and so before the Canvas mounts a chunk.
 */
export async function createWebGPURenderer(defaults, options) {
  const renderer = new WebGPURenderer({ ...defaults, ...options });
  const ready = renderer.init();
  terrainTextures(); // built while the browser opens the device, not after
  await ready;
  const backend = /** @type {any} */ (renderer.backend);
  if (backend?.isWebGPUBackend) {
    installUniformArena(backend);
    installQuickDraws(/** @type {any} */ (renderer));
    installPictureLoader();
  }
  setActiveTerrainMaterial(createTerrainNodeMaterial());
  setFarLandComponent(FarLand);
  setWaterSurface(WaterSurface);
  setCoverMaterials({ grass: createGrassNodeMaterial, props: createCoverPropNodeMaterial });
  setSkyDomeMaterialFactory(createSkyDomeNodeMaterial);
  setSkyLife(SkyLife, createSunNodeMaterial);
  setSparkMaterialFactory(createSparkNodeMaterial);
  setMobToonMaterialClass(MobToonNodeMaterial);
  setMobRealMaterialClass(MobRealNodeMaterial);
  setRibbonMaterialFactory(createRibbonNodeMaterial);
  setMoteMaterialFactory(createMoteNodeMaterial);
  setImpactMarkMaterialFactory(createImpactMarkNodeMaterial);
  setHazardMarkMaterialFactory(createHazardMarkNodeMaterial);
  setHazardPuffMaterialFactory(createHazardPuffNodeMaterial);
  setValueFloorInstaller(installValueFloorNode);
  setOutlinesComponent(NodeOutlines);
  setTreeMaterials((layers) => ({ body: new TreeNodeMaterial(layers), shadow: new TreeShadowNodeMaterial(layers) }));
  setNodePostFx(NodePostFX);
  setHeightFogNodeFactory(createHeightFogNode);
  setSunCascadeFactory(makeSunCascades);
  setPlaceMaterialFactory(createPlaceNodeMaterial);
  setHearthFireFactory(hearthFireNodes);
  // The soft edge reads the map's own depth, which three's WebGL 2 backend cannot do beside a compared read.
  setShadowSoftener(/** @type {any} */ (renderer.backend).isWebGPUBackend ? softenSunShadow : fitShadowBias);
  setSkyLightInstaller(installSkyLight);
  shareSkyLight(renderer);
  setSurfaceFactory(surfaceNodeMaterial);
  return renderer;
}
