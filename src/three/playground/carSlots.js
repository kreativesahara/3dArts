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

/** Aerodynamic & weight deltas per slot version (feeds carController & PlaygroundSpecs). */
export const VERSION_STATS = {
  front_bumper: {
    carbon_aero: { downforceKg: 18, dragDelta: 0.02, gripDelta: 0.06, weightKg: -2 },
    stealth: { downforceKg: 0, dragDelta: 0, gripDelta: 0, weightKg: 0 },
  },
  wing: {
    carbon_gt: { downforceKg: 25, dragDelta: 0.02, gripDelta: 0.05, weightKg: -3 },
    track_high: { downforceKg: 75, dragDelta: 0.08, gripDelta: 0.14, weightKg: -2 },
    delete: { downforceKg: -135, dragDelta: -0.14, gripDelta: -0.18, weightKg: -8 },
  },
  bonnet: {
    painted: { downforceKg: 0, dragDelta: 0, gripDelta: 0, weightKg: 3 },
  },
  diffuser: {
    painted: { downforceKg: -4, dragDelta: 0.01, gripDelta: -0.01, weightKg: 1 },
  },
  wheel_FL: {
    satin_gold: { downforceKg: 0, dragDelta: 0, gripDelta: 0.04, weightKg: -6 },
    track_black: { downforceKg: 0, dragDelta: 0, gripDelta: 0.05, weightKg: -7 },
  },
};

export function computeBuildStats(slotVersions = {}, carName = 'Porsche 911 GT4 RS') {
  let downforceKg = 195; // stock GT4 total aero downforce (45 kg front + 150 kg rear)
  let dragDelta = 0;
  let gripDelta = 0;
  let weightKg = 3199; // lbs stock display baseline (~1451 kg)
  let customizedCount = 0;

  for (const [slotId, verId] of Object.entries(slotVersions)) {
    if (!verId || verId === 'stock') continue;
    customizedCount++;
    const d = VERSION_STATS[slotId]?.[verId];
    if (!d) continue;
    downforceKg += d.downforceKg || 0;
    dragDelta += d.dragDelta || 0;
    gripDelta += d.gripDelta || 0;
    weightKg += Math.round((d.weightKg || 0) * 2.205);
  }

  // Aero drag reduction (e.g. wing delete) boosts Vmax slightly; high downforce trades ~2-3 mph.
  const topSpeedMph = Math.round(196 - dragDelta * 26);
  const dragCd = +(0.34 + dragDelta * 0.28).toFixed(2);
  const modelName = carName || 'Porsche 911 GT4 RS';
  return {
    modelName,
    isCustomCar: modelName !== 'Porsche 911 GT4 RS',
    topSpeedMph,
    downforceKg: Math.max(20, downforceKg),
    dragCd,
    dragDelta,
    gripDelta,
    weightLbs: weightKg,
    customizedCount,
  };
}

export const BUILD_PRESETS = [
  {
    id: 'stock',
    label: 'Factory GT4',
    paintId: 'factory',
    paintHex: null,
    finish: 'gloss',
    slots: {},
  },
  {
    id: 'weissach',
    label: 'Weissach Aero',
    paintId: 'silver',
    paintHex: 0xa7abb0,
    finish: 'metallic',
    slots: {
      front_bumper: 'carbon_aero',
      wing: 'track_high',
      headlamp_L: 'gt_yellow',
      headlamp_R: 'gt_yellow',
      wheel_FL: 'satin_gold',
      wheel_FR: 'satin_gold',
      wheel_RL: 'satin_gold',
      wheel_RR: 'satin_gold',
      caliper_FL: 'pccb_yellow',
      caliper_FR: 'pccb_yellow',
      caliper_RL: 'pccb_yellow',
      caliper_RR: 'pccb_yellow',
    },
  },
  {
    id: 'touring',
    label: 'Touring Clean',
    paintId: 'blue',
    paintHex: 0x1f6fd1,
    finish: 'gloss',
    slots: {
      wing: 'delete',
      bonnet: 'painted',
      diffuser: 'painted',
      side_intake_L: 'painted',
      side_intake_R: 'painted',
      mirror_L: 'painted',
      mirror_R: 'painted',
    },
  },
  {
    id: 'stealth',
    label: 'Stealth Track',
    paintId: 'black',
    paintHex: 0x111214,
    finish: 'satin',
    slots: {
      front_bumper: 'stealth',
      wing: 'carbon_gt',
      taillamp_L: 'smoked_exclusive',
      taillamp_R: 'smoked_exclusive',
      wheel_FL: 'track_black',
      wheel_FR: 'track_black',
      wheel_RL: 'track_black',
      wheel_RR: 'track_black',
      caliper_FL: 'acid_green',
      caliper_FR: 'acid_green',
      caliper_RL: 'acid_green',
      caliper_RR: 'acid_green',
    },
  },
];

const BUILD_KEY = 'garage-custom-build-v1';

export function readSavedBuild() {
  try {
    const raw = localStorage.getItem(BUILD_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function writeSavedBuild(build) {
  try {
    localStorage.setItem(BUILD_KEY, JSON.stringify(build));
  } catch {
    /* ignore storage quota errors */
  }
}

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
