import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Built by scripts/build-models.mjs. Any GLB with the same node names can replace them.
const URLS = Object.values(import.meta.glob('../assets/models/*.glb', { query: '?url', import: 'default', eager: true }));

/** Load every scenery GLB. Resolves to { NodeName: Object3D }. */
export async function loadModels() {
  const loader = new GLTFLoader();
  const files = await Promise.all(URLS.map((url) => loader.loadAsync(url)));
  const models = {};
  for (const { scene } of files) {
    for (const node of [...scene.children]) {
      node.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
        if (o.material.map) o.material.map.anisotropy = 8;
      });
      models[node.name] = node;
    }
  }
  return models;
}

const CHUNK = 160; // metres; copies are batched per map square so off-screen ones are culled

/** Draw many copies of a model: one InstancedMesh per material and map square. */
export function instancedModel(model, transforms) {
  const group = new THREE.Group();
  const chunks = new Map();
  for (const m of transforms) {
    const key = `${Math.floor(m.elements[12] / CHUNK)},${Math.floor(m.elements[14] / CHUNK)}`;
    if (!chunks.has(key)) chunks.set(key, []);
    chunks.get(key).push(m);
  }
  model.updateMatrixWorld(true);
  const local = new THREE.Matrix4();
  model.traverse((part) => {
    if (!part.isMesh) return;
    for (const list of chunks.values()) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, list.length);
      list.forEach((m, i) => mesh.setMatrixAt(i, local.multiplyMatrices(m, part.matrixWorld)));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
  });
  return group;
}
