import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { CAR_PART_NAMES } from './carParts';

/* ─────────────────────────────────────────────────────────────
   Exports any live car part (or the assembled custom car) to a
   clean, self-contained binary .glb file using GLTFExporter.

   - Uses clean materials (never hologram shaders).
   - Strips runtime-only scene lights/sprites and PMREM envMaps.
   - Preserves serializable glTF extras (e.g. lamp_wiring) and
     child anchor_* empties on light units, while detaching nested
     sub-slots (like mirror_L under door_L) for single-part exports.
   ───────────────────────────────────────────────────────────── */

const KNOWN_PARTS = new Set(CAR_PART_NAMES);
const exporter = new GLTFExporter();

function cloneCleanForExport(source, { singlePartName = null, normalizeScale = 1 } = {}) {
  const restoredMats = [];
  const savedUserData = [];
  source.traverse((o) => {
    if (o.isMesh && o.userData?.cleanMaterial && o.material !== o.userData.cleanMaterial) {
      restoredMats.push([o, o.material]);
      o.material = o.userData.cleanMaterial;
    }
    if (o.userData && ('cleanMaterial' in o.userData || 'holoMaterial' in o.userData)) {
      savedUserData.push([o, o.userData]);
      o.userData = o.userData.lamp_wiring !== undefined ? { lamp_wiring: o.userData.lamp_wiring } : {};
    }
  });

  let root;
  try {
    root = source.clone(true);
  } finally {
    for (const [o, mat] of restoredMats) o.material = mat;
    for (const [o, ud] of savedUserData) o.userData = ud;
  }

  if (singlePartName) {
    root.name = singlePartName;
    root.position.set(0, 0, 0);
    root.rotation.set(0, 0, 0);
    if (normalizeScale !== 1 && (singlePartName.startsWith('wheel_') || singlePartName.startsWith('caliper_'))) {
      root.scale.divideScalar(normalizeScale);
    } else {
      root.scale.set(1, 1, 1);
    }
  }

  const toRemove = [];
  root.traverse((o) => {
    if (o.isLight || o.isSprite) {
      toRemove.push(o);
      return;
    }
    if (singlePartName && o !== root && KNOWN_PARTS.has(o.name)) {
      // Keep child slots separate (e.g. mirror_L is exported via its own slot).
      toRemove.push(o);
      return;
    }

    // Preserve only JSON-safe userData fields (avoid circular Three.js Material refs).
    const safeData = {};
    if (o.userData?.lamp_wiring !== undefined) {
      safeData.lamp_wiring = o.userData.lamp_wiring;
    }

    if (o.isMesh && o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const clonedMats = mats.map((m) => {
        if (!m || typeof m.clone !== 'function') return m;
        const c = m.clone();
        if ('envMap' in c) c.envMap = null;
        return c;
      });
      o.material = Array.isArray(o.material) ? clonedMats : clonedMats[0];
    }
    o.userData = safeData;
  });

  toRemove.forEach((o) => o.parent?.remove(o));
  root.updateMatrixWorld(true);
  return root;
}

function disposeExportClone(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => m?.dispose?.());
  });
}

export async function exportObjectToGlbBuffer(source, options = {}) {
  if (!source) throw new Error('No 3D part mounted to export.');
  const clone = cloneCleanForExport(source, options);
  try {
    return await exporter.parseAsync(clone, { binary: true, onlyVisible: false });
  } finally {
    disposeExportClone(clone);
  }
}

export function triggerBlobDownload(buffer, filename, mimeType = 'model/gltf-binary') {
  const blob = new Blob([buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return buffer.byteLength ?? blob.size;
}
