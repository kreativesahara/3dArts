import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { CAR_SLOTS } from './carSlots';

/* ─────────────────────────────────────────────────────────────
   Persistent garage parts storage (IndexedDB + runtime parser).

   Stores user-uploaded .glb / .gltf part files so they stay
   available in the garage storage bay across reloads, applies
   user fitment transforms (offset, rotation, scale, mirrorX),
   and injects optional custom lamp_wiring metadata.
   ───────────────────────────────────────────────────────────── */

const DB_NAME = 'garage-part-storage';
const STORE_NAME = 'parts';
const DB_VERSION = 1;

export const FULL_CAR_SLOT_ID = '__full_car__';

export const DEFAULT_FITMENT = {
  offset: [0, 0, 0],
  rotation: [0, 0, 0], // degrees [rx, ry, rz]
  scale: 1,
  mirrorX: false,
};

const STOCK_SIGN = {
  line1: 'PORSCHE',
  line2: '911',
  displayName: 'Porsche 911 GT4 RS',
  isStock: true,
};

function formatDisplayToken(token) {
  if (/[A-Z]/.test(token) && /[a-z]/.test(token)) return token;
  if (/\d/.test(token) || token.length <= 3) return token.toUpperCase();
  return token.charAt(0).toUpperCase() + token.slice(1).toLowerCase();
}

/**
 * Formats an uploaded car filename / label into 2 wall-sign lines
 * plus a clean single-line UI display title.
 */
export function parseCarSignLines(rawName) {
  const cleaned = String(rawName || '')
    .replace(/\.(glb|gltf)$/i, '')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned || /^stock$/i.test(cleaned) || /^porsche\s+911\s+gt4\s+rs$/i.test(cleaned)) {
    return { ...STOCK_SIGN };
  }

  let tokens = cleaned.split(' ').filter(Boolean);
  if (tokens.length === 1 && tokens[0].includes('-') && tokens[0].length > 5) {
    tokens = tokens[0].split('-').filter(Boolean);
  }
  if (tokens.length === 0) return { ...STOCK_SIGN };

  const upper = tokens.map((t) => t.toUpperCase());
  const line1 = upper[0];
  const line2 = upper.slice(1).join(' ');
  const displayName = tokens.map(formatDisplayToken).join(' ');
  return { line1, line2, displayName, isStock: false };
}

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
export async function parseUploadedPart(
  buffer,
  { slotId, autoFit = true, fitment = DEFAULT_FITMENT, lampMap = null, fileName = 'part.glb' } = {}
) {
  await MeshoptDecoder.ready;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(buffer.slice(0), '');

  const rawGroup = new THREE.Group();
  rawGroup.name = `${slotId || 'part'}_raw`;
  while (gltf.scene.children.length > 0) {
    rawGroup.add(gltf.scene.children[0]);
  }

  let meshCount = 0;
  const meshItems = [];
  rawGroup.traverse((o) => {
    if (!o.isMesh) return;
    meshCount += 1;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const matName = mats.find((m) => m?.name)?.name || '';
    meshItems.push({ meshName: o.name || `Mesh_${meshCount}`, matName });
  });
  if (meshCount === 0) {
    throw new Error('The uploaded 3D file contains no meshes.');
  }

  rawGroup.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rawGroup);
  const sizeVec = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());

  const f = {
    offset: fitment?.offset || [0, 0, 0],
    rotation: fitment?.rotation || [0, 0, 0],
    scale: fitment?.scale ?? 1,
    mirrorX: !!fitment?.mirrorX,
  };

  const slot = CAR_SLOTS[slotId];
  let baseScale = 1;
  if (autoFit && slot?.size) {
    const targetMax = Math.max(slot.size[0], slot.size[1], slot.size[2], 0.05);
    const rawMax = Math.max(sizeVec.x, sizeVec.y, sizeVec.z, 1e-4);
    baseScale = targetMax / rawMax;
  }

  const finalScale = baseScale * f.scale;
  const holder = new THREE.Group();
  holder.name = slotId || fileName.replace(/\.(glb|gltf)$/i, '');

  if (autoFit) {
    rawGroup.position.set(-center.x * baseScale, -center.y * baseScale, -center.z * baseScale);
    rawGroup.scale.setScalar(baseScale);
  }

  const innerPivot = new THREE.Group();
  innerPivot.add(rawGroup);
  innerPivot.scale.set(f.mirrorX ? -f.scale : f.scale, f.scale, f.scale);
  innerPivot.rotation.set(
    THREE.MathUtils.degToRad(f.rotation[0] || 0),
    THREE.MathUtils.degToRad(f.rotation[1] || 0),
    THREE.MathUtils.degToRad(f.rotation[2] || 0)
  );
  innerPivot.position.set(f.offset[0] || 0, f.offset[1] || 0, f.offset[2] || 0);
  if (f.mirrorX) {
    innerPivot.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => { if (m) m.side = THREE.DoubleSide; });
    });
  }
  holder.add(innerPivot);

  // If user configured an interactive mesh-to-lamp map, attach lamp_wiring onto holder.
  if (lampMap && (slotId?.startsWith('headlamp_') || slotId?.startsWith('taillamp_'))) {
    const unit = slotId.startsWith('taillamp_') ? 'taillamp' : 'headlamp';
    const side = slotId.endsWith('_L') ? 'left' : 'right';
    const lamps = {};
    for (const [meshName, role] of Object.entries(lampMap)) {
      if (!role || role === 'none') continue;
      lamps[role] = { mesh: meshName };
    }
    if (Object.keys(lamps).length > 0) {
      holder.userData.lamp_wiring = JSON.stringify({ unit, side, lamps });
    }
  }

  return {
    node: holder,
    size: [
      +(sizeVec.x * finalScale).toFixed(3),
      +(sizeVec.y * finalScale).toFixed(3),
      +(sizeVec.z * finalScale).toFixed(3),
    ],
    meshCount,
    meshItems,
  };
}
