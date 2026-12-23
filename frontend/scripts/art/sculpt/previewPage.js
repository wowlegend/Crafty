// The page half of preview.mjs: one canvas, one cell a pose, in the game's materials.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getToonGradient, installRim, OUTLINE } from '../../../src/render/characterStyle.js';

function hull() {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { size: { value: new THREE.Vector2() }, t: { value: OUTLINE.mob.thickness * 0.5 }, c: { value: new THREE.Color(OUTLINE.color) } },
    vertexShader: ['#include <common>', '#include <skinning_pars_vertex>', 'uniform vec2 size; uniform float t;', 'void main(){',
      '#include <skinbase_vertex>', '#include <begin_vertex>', '#include <beginnormal_vertex>', '#include <skinning_vertex>', '#include <skinnormal_vertex>',
      'vec4 p = projectionMatrix*modelViewMatrix*vec4(transformed,1.); vec4 n = projectionMatrix*modelViewMatrix*vec4(objectNormal,0.);',
      'p.xy += normalize(n.xy)*t/size*p.w*2.; gl_Position = p; }'].join('\n'),
    fragmentShader: 'uniform vec3 c; void main(){ gl_FragColor = vec4(c,1.); }',
  });
  return m;
}

globalThis.drawSheet = async ({ data, cells, H, W, DIST, LOOK, PITCH, FOV, night, noInk, wire }) => {
  const cols = Math.max(...cells.map((r) => r.length));
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  r.setSize(W * cols, H * cells.length);
  r.toneMapping = THREE.NeutralToneMapping;
  r.shadowMap.enabled = true;
  r.setScissorTest(true);
  const loader = new GLTFLoader();
  const models = {};
  for (const [f, b] of Object.entries(data)) {
    const bin = Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
    models[f] = await loader.parseAsync(bin.buffer, '');
  }
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(night ? '#141c33' : '#a9cbe6');
  const amb = new THREE.AmbientLight(night ? '#5a6ea8' : '#cfdcf0', night ? 0.75 : 0.9);
  const hemi = new THREE.HemisphereLight(night ? '#5f7cc0' : '#cfe6ff', night ? '#1a1c2a' : '#7a8a58', night ? 0.5 : 0.55);
  const key = new THREE.DirectionalLight(night ? '#a9c0ff' : '#fff1da', night ? 0.8 : 1.9);
  key.position.set(-3, 5, 4); key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4 });
  key.shadow.normalBias = 0.03;
  scene.add(amb, hemi, key);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#7d9b5a' }));
  ground.receiveShadow = true;
  scene.add(ground);
  const ink = hull();
  for (let y = 0; y < cells.length; y++) for (let x = 0; x < cells[y].length; x++) {
    const c = cells[y][x];
    const g = models[c.file];
    const root = g.scene;
    scene.add(root);
    let low = Infinity; const inks = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      const glow = /-glow$/.test(o.name);
      if (!o.userData.done) {
        o.userData.done = true;
        o.frustumCulled = false;
        if (glow) o.material = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
        else { o.material = installRim(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: getToonGradient(), wireframe: wire })); o.castShadow = o.receiveShadow = true; }
      }
      o.geometry.computeBoundingBox(); low = Math.min(low, o.geometry.boundingBox.min.y);
      if (!glow && !/-face$/.test(o.name) && !noInk) inks.push(o);
    });
    for (const o of inks) {
      const h = o.isSkinnedMesh ? new THREE.SkinnedMesh(o.geometry, ink) : new THREE.Mesh(o.geometry, ink);
      if (o.isSkinnedMesh) h.bind(o.skeleton, o.bindMatrix);
      h.frustumCulled = false; o.add(h);
    }
    ground.position.y = low;
    const mixer = new THREE.AnimationMixer(root);
    const clip = g.animations.find((a) => a.name === c.clip);
    if (clip) { const a = mixer.clipAction(clip); a.play(); a.time = Math.min(0.9999, c.t) * clip.duration; mixer.update(0); }
    else root.traverse((o) => o.isSkinnedMesh && o.skeleton.pose());
    const cam = new THREE.PerspectiveCamera(FOV, W / H, 0.05, 80);
    const a = THREE.MathUtils.degToRad(c.yaw), e = THREE.MathUtils.degToRad(PITCH);
    cam.position.set(Math.sin(a) * Math.cos(e) * DIST, LOOK + Math.sin(e) * DIST, Math.cos(a) * Math.cos(e) * DIST);
    cam.lookAt(0, LOOK, 0);
    // The key stands over the viewer's left shoulder in every cell, so each side is judged in the same light.
    key.position.set(-3, 5, 4).applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
    ink.uniforms.size.value.set(W, H);
    const vy = H * (cells.length - 1 - y);
    r.setViewport(W * x, vy, W, H); r.setScissor(W * x, vy, W, H);
    r.render(scene, cam);
    root.traverse((o) => { if (o.isMesh && o.userData.done) o.clear(); });
    mixer.stopAllAction(); mixer.uncacheRoot(root);
    scene.remove(root);
  }
  return r.domElement.toDataURL('image/png');
};
