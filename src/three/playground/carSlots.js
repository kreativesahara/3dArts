import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { loadModelBuffer } from './modelCache';
import slotsManifest from './carSlots.json';

/* ─────────────────────────────────────────────────────────────
   Car slot registry and on-demand version loader.

   Each slot defines where a swappable part mounts (local coords
   relative to its parent), its bounding dimensions in metres,
   and which separate compressed GLB versions exist. Versions are
   fetched lazily via modelCache.js with progress + caching.
   ───────────────────────────────────────────────────────────── */

export const CAR_SLOTS = slotsManifest;

/** UI-friendly slot controls (single parts + symmetric L/R sets). */
export const CUSTOMIZABLE_SLOTS = [
  { id: 'front_bumper', label: 'Front Bumper', slots: ['front_bumper'] },
  { id: 'wing', label: 'Rear Wing', slots: ['wing'] },
  { id: 'headlamps', label: 'Headlamps', slots: ['headlamp_L', 'headlamp_R'] },
  { id: 'taillamps', label: 'Taillamps', slots: ['taillamp_L', 'taillamp_R'] },
  { id: 'bonnet', label: 'Bonnet / Hood', slots: ['bonnet'] },
  { id: 'diffuser', label: 'Rear Diffuser', slots: ['diffuser'] },
  { id: 'side_intakes', label: 'Side Intakes', slots: ['side_intake_L', 'side_intake_R'] },
  { id: 'mirrors', label: 'Wing Mirrors', slots: ['mirror_L', 'mirror_R'] },
  { id: 'wheels', label: 'Wheels (Set of 4)', slots: ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR'] },
  { id: 'calipers', label: 'Brake Calipers', slots: ['caliper_FL', 'caliper_FR', 'caliper_RL', 'caliper_RR'] },
];

export function getSlot(slotId) {
  return CAR_SLOTS[slotId] || null;
}

export function listSlots() {
  return Object.values(CAR_SLOTS);
}

/** Downloads (once) and parses one part version GLB for `slotId`. */
export async function loadSlotVersion(slotId, versionId, { onProgress, signal } = {}) {
  const slot = getSlot(slotId);
  if (!slot) throw new Error(`Unknown car slot: ${slotId}`);
  const version = slot.versions.find((v) => v.id === versionId);
  if (!version) throw new Error(`Unknown version "${versionId}" for slot "${slotId}"`);

  if (!version.url) {
    onProgress?.({ loaded: 1, total: 1 });
    return { slot, version, node: null };
  }

  const { promise, unsubscribe } = loadModelBuffer(version.url, onProgress);
  let buffer;
  try {
    buffer = await promise;
  } finally {
    unsubscribe();
  }
  if (signal?.aborted) return null;

  await MeshoptDecoder.ready;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(buffer, version.url.replace(/[^/]*$/, ''));
  if (signal?.aborted) return null;

  const node = gltf.scene.getObjectByName(slot.id) || gltf.scene.children[0] || null;
  if (node) node.name = slot.id;
  return { slot, version, node };
}
