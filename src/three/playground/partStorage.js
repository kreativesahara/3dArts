import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { CAR_SLOTS } from './carSlots';

/* ─────────────────────────────────────────────────────────────
   Persistent garage parts storage (IndexedDB + runtime parser).

   Stores user-uploaded .glb / .gltf part files so they stay
   available in the garage storage bay across reloads, and normalizes
   arbitrary uploaded geometry to match the target slot's bounding
   dimensions when autoFit is enabled.
   ───────────────────────────────────────────────────────────── */

const DB_NAME = 'garage-part-storage';
const STORE_NAME = 'parts';
const DB_VERSION = 1;

function openDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function listStoredParts() {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const rows = (req.result || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      resolve(rows);
    };
    req.onerror = () => resolve([]);
  });
}

export async function saveStoredPart(record) {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => resolve(false);
  });
}

export async function deleteStoredPart(id) {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => resolve(false);
  });
}

/**
 * Parses an ArrayBuffer GLB/GLTF into a Three.js Object3D ready to
 * preview in the storage bay or mount onto a car slot.
 */
export async function parseUploadedPart(buffer, { slotId, autoFit = true, fileName = 'part.glb' } = {}) {
  await MeshoptDecoder.ready;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(buffer.slice(0), '');

  const root = new THREE.Group();
  root.name = slotId || fileName.replace(/\.(glb|gltf)$/i, '');
  while (gltf.scene.children.length > 0) {
    root.add(gltf.scene.children[0]);
  }

  let meshCount = 0;
  root.traverse((o) => {
    if (o.isMesh) meshCount += 1;
  });
  if (meshCount === 0) {
    throw new Error('The uploaded 3D file contains no meshes.');
  }

  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const sizeVec = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());

  const slot = CAR_SLOTS[slotId];
  if (autoFit && slot?.size) {
    const targetMax = Math.max(slot.size[0], slot.size[1], slot.size[2], 0.05);
    const rawMax = Math.max(sizeVec.x, sizeVec.y, sizeVec.z, 1e-4);
    const scale = targetMax / rawMax;
    const holder = new THREE.Group();
    holder.name = root.name;
    root.scale.setScalar(scale);
    root.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
    holder.add(root);
    return {
      node: holder,
      size: [
        +(sizeVec.x * scale).toFixed(3),
        +(sizeVec.y * scale).toFixed(3),
        +(sizeVec.z * scale).toFixed(3),
      ],
      meshCount,
    };
  }

  return {
    node: root,
    size: [+sizeVec.x.toFixed(3), +sizeVec.y.toFixed(3), +sizeVec.z.toFixed(3)],
    meshCount,
  };
}
