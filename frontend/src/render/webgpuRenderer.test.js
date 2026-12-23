import { describe, it, expect, vi } from 'vitest';

const built = [];
vi.mock('three/webgpu', () => ({
  WebGPURenderer: class {
    constructor(params) {
      this.params = params;
      this.isWebGPURenderer = true;
      this.ready = false;
      built.push(this);
    }
    async init() {
      // A macrotask, as a real adapter request is: a microtask would settle before an un-awaited return does.
      await new Promise((r) => setTimeout(r, 0));
      this.ready = true;
      return this;
    }
  },
}));

const nodeTerrain = { name: 'terrain (node)' };
vi.mock('../world/terrainNodeMaterial.js', () => ({ createTerrainNodeMaterial: () => nodeTerrain }));
const createFarNode = () => ({ name: 'far field (node)' });
vi.mock('../world/farFieldNodeMaterial.js', () => ({ createFarFieldNodeMaterial: createFarNode }));
const createOceanNode = () => ({ name: 'ocean (node)' });
vi.mock('./oceanNodeMaterial.js', () => ({ createOceanNodeMaterial: createOceanNode }));
const nodeMeadow = { name: 'meadow (node)' };
vi.mock('./meadowNodeMaterial.js', () => ({ createMeadowNodeMaterial: () => nodeMeadow }));
const nodeSky = { name: 'sky dome (node)' };
vi.mock('./skyDomeNodeMaterial.js', () => ({ createSkyDomeNodeMaterial: () => nodeSky }));
const createSparkNode = () => ({ name: 'sparks (node)' });
vi.mock('../world/sparkNodeMaterial.js', () => ({ createSparkNodeMaterial: createSparkNode }));
class NodeMobToon {}
vi.mock('./mobToonNodeMaterial.js', () => ({ MobToonNodeMaterial: NodeMobToon, MobRealNodeMaterial: class MobRealNodeMaterial {} }));
const createRibbonNode = () => ({ name: 'sword ribbon (node)' });
vi.mock('./ribbonNodeMaterial.js', () => ({ createRibbonNodeMaterial: createRibbonNode }));
const createMoteNode = () => ({ name: 'light motes (node)' });
vi.mock('./moteNodeMaterial.js', () => ({ createMoteNodeMaterial: createMoteNode }));
const createImpactMarkNode = () => ({ name: 'impact marks (node)' });
vi.mock('./impactMarkNodeMaterial.js', () => ({ createImpactMarkNodeMaterial: createImpactMarkNode }));
const createHazardMarkNode = () => ({ name: 'monster marks (node)' });
vi.mock('./hazardMarkNodeMaterial.js', () => ({ createHazardMarkNodeMaterial: createHazardMarkNode }));
const createHazardPuffNode = () => ({ name: 'hazard fire and dust (node)' });
vi.mock('./hazardPuffNodeMaterial.js', () => ({ createHazardPuffNodeMaterial: createHazardPuffNode }));
const installFloorNode = (m) => m;
vi.mock('./valueFloorNode.js', () => ({ installValueFloorNode: installFloorNode }));
const NodeOutlinesStub = () => null;
vi.mock('./outlineNode.jsx', () => ({ NodeOutlines: NodeOutlinesStub }));
const NodePostStub = () => null;
vi.mock('./nodePostFx.jsx', () => ({ NodePostFX: NodePostStub }));
const createHeightFogNodeStub = () => ({ name: 'height fog (node)' });
vi.mock('./heightFogNode.js', () => ({ createHeightFogNode: createHeightFogNodeStub }));

const { createWebGPURenderer } = await import('./webgpuRenderer.js');
const { activeTerrainMaterial, setActiveTerrainMaterial, terrainMaterial } = await import('../world/terrainMaterial.js');
const { farFieldMaterialFactory, setFarFieldMaterialFactory } = await import('../world/FarField.jsx');
const { oceanMaterialFactory, setOceanMaterialFactory } = await import('./Ocean.jsx');
const { currentMeadowMaterial, setMeadowMaterial } = await import('./Meadow.jsx');
const { makeSkyDomeMaterial, setSkyDomeMaterialFactory } = await import('./skyDome.js');
const { sparkMaterialFactory, setSparkMaterialFactory } = await import('../world/GPUSparkSystem.jsx');
const { mobToonMaterialClass, setMobToonMaterialClass } = await import('./MobToonMaterial.jsx');
const { ribbonMaterialFactory, setRibbonMaterialFactory } = await import('./ribbonMaterial.js');
const { moteMaterialFactory, setMoteMaterialFactory } = await import('./moteMaterial.js');
const { impactMarkMaterialFactory, setImpactMarkMaterialFactory } = await import('./impactMarkMaterial.js');
const { hazardMarkMaterialFactory, setHazardMarkMaterialFactory } = await import('./hazardMarkMaterial.js');
const { hazardPuffMaterialFactory, setHazardPuffMaterialFactory } = await import('./hazardPuffMaterial.js');
const { valueFloorInstaller, setValueFloorInstaller } = await import('./valueFloor.js');
const { outlinesComponent, setOutlinesComponent } = await import('./Outlines.jsx');
const { nodePostFx, setNodePostFx } = await import('./postFxSlot.jsx');
const { heightFogNodeFactory, setHeightFogNodeFactory } = await import('./heightFog.js');

describe('the WebGPU renderer factory', () => {
  it("returns three's WebGPURenderer only once init() has finished, with R3F's defaults and the game's options", async () => {
    const canvas = { tag: 'canvas' };
    const r = await createWebGPURenderer({ canvas, antialias: true, alpha: true }, { antialias: false, alpha: false });
    expect(built).toHaveLength(1);
    expect(r).toBe(built[0]);
    expect(r.ready, 'R3F needs an initialised renderer: it configures and renders it as soon as the promise settles').toBe(true);
    expect(r.params).toEqual({ canvas, antialias: false, alpha: false });
  });

  it('installs the terrain node material before it returns', async () => {
    setActiveTerrainMaterial(terrainMaterial);
    expect(activeTerrainMaterial()).toBe(terrainMaterial);
    await createWebGPURenderer({ canvas: {} }, {});
    expect(activeTerrainMaterial(), 'the chunks would draw with the classic material, whose shader patch this renderer drops').toBe(nodeTerrain);
  });

  it('installs the far field node material factory before it returns', async () => {
    const classic = () => null;
    setFarFieldMaterialFactory(classic);
    expect(farFieldMaterialFactory()).toBe(classic);
    await createWebGPURenderer({ canvas: {} }, {});
    expect(farFieldMaterialFactory(), 'the far horizon would draw with the classic patch, which this renderer drops').toBe(createFarNode);
  });

  it('installs the ocean node material factory before it returns', async () => {
    const classic = () => null;
    setOceanMaterialFactory(classic);
    expect(oceanMaterialFactory()).toBe(classic);
    await createWebGPURenderer({ canvas: {} }, {});
    expect(oceanMaterialFactory(), 'the sea would draw as a flat plane: its waves live in the classic patch, which this renderer drops').toBe(createOceanNode);
  });

  it('installs the meadow node material before it returns', async () => {
    const classic = { name: 'classic' };
    setMeadowMaterial(classic);
    expect(currentMeadowMaterial()).toBe(classic);
    await createWebGPURenderer({ canvas: {} }, {});
    expect(currentMeadowMaterial(), 'the clumps would sit at the world origin: their placement lives in the classic patch, which this renderer drops').toBe(nodeMeadow);
  });

  it('installs the sky dome node material before it returns', async () => {
    const classic = { name: 'classic' };
    setSkyDomeMaterialFactory(() => classic);
    expect(makeSkyDomeMaterial()).toBe(classic);
    await createWebGPURenderer({ canvas: {} }, {});
    expect(makeSkyDomeMaterial(), 'the dome would not draw: this renderer draws no ShaderMaterial').toBe(nodeSky);
  });

  it('installs the spark node material factory before it returns', async () => {
    const classic = () => null;
    setSparkMaterialFactory(classic);
    expect(sparkMaterialFactory()).toBe(classic);
    await createWebGPURenderer({ canvas: {} }, {});
    expect(sparkMaterialFactory(), 'hits and spells would throw no sparks: this renderer draws no ShaderMaterial').toBe(createSparkNode);
  });

  it('installs the impact marks node material factory before it returns', async () => {
    const classic = () => null;
    setImpactMarkMaterialFactory(classic);
    expect(impactMarkMaterialFactory()).toBe(classic);
    await createWebGPURenderer({ canvas: {} }, {});
    expect(impactMarkMaterialFactory(), 'a spell would mark no ground: this renderer draws no ShaderMaterial').toBe(createImpactMarkNode);
  });

  it('installs both materials of the monsters\' hazards before it returns', async () => {
    const classic = () => null;
    setHazardMarkMaterialFactory(classic);
    setHazardPuffMaterialFactory(classic);
    await createWebGPURenderer({ canvas: {} }, {});
    expect(hazardMarkMaterialFactory(), 'a slam would strike with no ring: this renderer draws no ShaderMaterial').toBe(createHazardMarkNode);
    expect(hazardPuffMaterialFactory(), 'a fire would burn unseen: this renderer draws no ShaderMaterial').toBe(createHazardPuffNode);
  });

  it('registers the mob toon node material before it returns', async () => {
    class Classic {}
    setMobToonMaterialClass(Classic);
    expect(mobToonMaterialClass()).toBe(Classic);
    await createWebGPURenderer({ canvas: {} }, {});
    expect(mobToonMaterialClass(), 'mobs would lose their rim and their hit flash: both live in a patch this renderer drops').toBe(NodeMobToon);
  });

  it('installs the sword ribbon node material factory before it returns', async () => {
    const classic = () => null;
    setRibbonMaterialFactory(classic);
    expect(ribbonMaterialFactory()).toBe(classic);
    await createWebGPURenderer({ canvas: {} }, {});
    expect(ribbonMaterialFactory(), 'a swing would leave no trail: this renderer draws no ShaderMaterial').toBe(createRibbonNode);
  });

  it('installs the light motes node material factory before it returns', async () => {
    const classic = () => null;
    setMoteMaterialFactory(classic);
    expect(moteMaterialFactory()).toBe(classic);
    await createWebGPURenderer({ canvas: {} }, {});
    expect(moteMaterialFactory(), 'no firefly would show at night: this renderer draws no ShaderMaterial').toBe(createMoteNode);
  });

  it('installs the hands\' value floor node twin before it returns', async () => {
    const classic = (m) => m;
    setValueFloorInstaller(classic);
    expect(valueFloorInstaller()).toBe(classic);
    await createWebGPURenderer({ canvas: {} }, {});
    expect(valueFloorInstaller(), 'the gauntlets would go black at midnight: this renderer runs no onBeforeCompile').toBe(installFloorNode);
  });

  it('installs the node ink outline before it returns', async () => {
    const classic = () => null;
    setOutlinesComponent(classic);
    expect(outlinesComponent()).toBe(classic);
    await createWebGPURenderer({ canvas: {} }, {});
    expect(outlinesComponent(), 'no mob, boss, prop or gauntlet would have its ink line: this renderer draws no ShaderMaterial').toBe(NodeOutlinesStub);
  });

  it('installs the node post chain before it returns', async () => {
    setNodePostFx(null);
    await createWebGPURenderer({ canvas: {} }, {});
    expect(nodePostFx(), 'no grade, bloom, anti-aliasing or hands: pmndrs postprocessing is WebGL only').toBe(NodePostStub);
  });

  it('installs the height fog node before it returns', async () => {
    setHeightFogNodeFactory(null);
    await createWebGPURenderer({ canvas: {} }, {});
    expect(heightFogNodeFactory(), 'the far land would wash white: three builds scene.fog as distance fog with no height term').toBe(createHeightFogNodeStub);
  });
});
