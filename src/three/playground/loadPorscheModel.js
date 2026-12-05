import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { CAR_MODEL_URL, loadModelBuffer } from './modelCache';
import { createHologram } from './hologram';
import { disposeObject } from './disposeObject';
import { collectCarLighting, readCarParts, WHEEL_TAGS } from './carParts';
import { CAR_SLOTS, loadSlotVersion } from './carSlots';
import { exportObjectToGlbBuffer } from './exportPart';

/* ─────────────────────────────────────────────────────────────
   Loads the Porsche GLB and rigs it for animation:

     CarRig  (Group)  ← position + yaw; the physics drives this
     ├─ CarBody (Group) ← pitch + roll; the "sprung" mass
     │   └─ gltf.scene (scaled, centred, sitting on y = 0)
     │       └─ door_L / door_R ← origin on the hinge; swing about Y
     └─ WheelSteer_XX  steer pivot (yaw)  ← front wheels only
         ├─ wheel_XX    rolls with speed (origin at the hub)
         └─ caliper_XX  steers, doesn't spin (as on a real car)

   The parts and their pivots come from the GLB itself (built by
   tools/blender/split_car.py); see carParts.js for the names.

   Rig-local axes: front of the car is −Z, right is +X.
   ───────────────────────────────────────────────────────────── */

const SHOWROOM_YAW = Math.PI; // car faces +Z (towards the default camera)

const forEachMaterial = (mesh, fn) => {
  if (Array.isArray(mesh.material)) mesh.material.forEach(fn);
  else if (mesh.material) fn(mesh.material);
};

/** Hangs each wheel_XX / caliper_XX pair on a steer pivot at its hub. */
function rigWheels(rig, model, carLength) {
  rig.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const size = new THREE.Vector3();

  const wheels = [];
  for (const tag of WHEEL_TAGS) {
    const wheel = model.getObjectByName(`wheel_${tag}`);
    if (!wheel) {
      console.warn(`[car] the model has no "wheel_${tag}" part`);
      continue;
    }
    const caliper = model.getObjectByName(`caliper_${tag}`);
    const center = wheel.getWorldPosition(new THREE.Vector3());
    box.setFromObject(wheel).getSize(size);

    const steer = new THREE.Group();
    steer.name = `WheelSteer_${tag}`;
    steer.position.copy(center);
    rig.add(steer);
    rig.updateMatrixWorld(true);
    // attach() keeps world transforms while re-parenting; the wheel's
    // origin is the hub, so it lands on the pivot and spins about X.
    steer.attach(wheel);
    if (caliper) steer.attach(caliper);

    wheels.push({ tag, steer, spin: wheel, radius: Math.max(size.y, size.z) / 2, front: tag[0] === 'F', center });
  }

  const fronts = wheels.filter((w) => w.front);
  const rears = wheels.filter((w) => !w.front);
  const avgZ = (list) => list.reduce((a, w) => a + w.center.z, 0) / list.length;
  const wheelbase = fronts.length && rears.length ? Math.abs(avgZ(rears) - avgZ(fronts)) : carLength * 0.6;

  return { wheels, wheelbase };
}

/**
 * Rigs a parsed GLTF car scene (stock Porsche or uploaded full car GLB) for
 * driving physics, electrics, hologram reveal, and live part swapping.
 */
export async function rigCarGltf({
  gltf,
  renderer,
  scene,
  camera,
  floorY,
  envMap,
  isMobile,
  signal,
  carName = null,
}) {
  const model = gltf.scene;
  if (signal?.aborted) {
    disposeObject(model);
    return null;
  }

  // ── Hierarchy ────────────────────────────────────────────────
  const rig = new THREE.Group();
  rig.name = 'CarRig';
  const body = new THREE.Group();
  body.name = 'CarBody';
  rig.add(body);
  body.add(model);

  // ── Normalise orientation, scale, centre on XZ, sit on y = 0 ─
  const box = new THREE.Box3().setFromObject(model);
  let rawSize = box.getSize(new THREE.Vector3());
  if (rawSize.x > rawSize.z * 1.25) {
    model.rotation.y = Math.PI / 2;
    model.updateMatrixWorld(true);
    box.setFromObject(model);
    rawSize = box.getSize(new THREE.Vector3());
  }
  const targetLength = isMobile ? 5.5 : 7.5;
  const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z, 1e-4);
  const modelScale = targetLength / maxDim;
  model.scale.multiplyScalar(modelScale);
  model.updateMatrixWorld(true);
  box.setFromObject(model);
  const center = box.getCenter(new THREE.Vector3());
  model.position.x -= center.x;
  model.position.y -= box.min.y;
  model.position.z -= center.z;
  model.updateMatrixWorld(true);
  box.setFromObject(model);
  const size = box.getSize(new THREE.Vector3());

  // ── Named parts: doors, per-side lamp materials, anchors (before
  //    materials are cloned, so the lamp copies join both sets) ───
  const parts = readCarParts(model, body);

  // ── Materials: one hologram clone per *unique* material ──────
  // Cloning per mesh (as before) broke sharing: Body_Color is used
  // by three meshes, so recolouring only ever changed one panel.
  const hologram = createHologram();
  const holoFor = new Map();
  const meshes = [];
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = true;
    meshes.push(o);
    forEachMaterial(o, (m) => {
      if (holoFor.has(m)) return;
      if (envMap && m.isMeshStandardMaterial) m.envMap = envMap; // before cloning, so both sets reflect
      holoFor.set(m, hologram.wrap(m));
    });
    o.userData.cleanMaterial = o.material;
    o.userData.holoMaterial = Array.isArray(o.material)
      ? o.material.map((m) => holoFor.get(m))
      : holoFor.get(o.material);
  });

  const applyMaterialSet = (kind) => {
    for (const m of meshes) m.material = m.userData[kind === 'holo' ? 'holoMaterial' : 'cleanMaterial'];
  };

  // Paint: exact "paint" role material, or common third-party body paint names.
  const paintMaterials = [];
  for (const [clean, holo] of holoFor) {
    if (clean.name === 'paint') paintMaterials.push(clean, holo);
  }
  if (paintMaterials.length === 0) {
    for (const [clean, holo] of holoFor) {
      if (/^(car_?paint|body_?paint|body_?color|paint_?body)$/i.test(clean.name || '')) {
        paintMaterials.push(clean, holo);
      }
    }
  }
  if (paintMaterials.length === 0 && !carName) console.warn('[car] the model has no "paint" material');

  // ── Wheels ───────────────────────────────────────────────────
  const { wheels, wheelbase } = rigWheels(rig, model, size.z);
  const wheelSteerByTag = Object.fromEntries(wheels.map((w) => [w.tag, w.steer]));
  const slotVersions = Object.fromEntries(
    Object.entries(CAR_SLOTS).map(([id, slot]) => [id, slot.defaultVersion])
  );

  // ── Place in the garage ──────────────────────────────────────
  rig.rotation.y = SHOWROOM_YAW;
  rig.position.set(0, floorY, 0);
  rig.updateMatrixWorld(true);

  // ── Pre-compile both material sets so neither the first frame
  //    nor the hologram→final swap causes a shader-compile hitch.
  if (renderer.compileAsync) {
    applyMaterialSet('clean');
    const cleanReady = renderer.compileAsync(rig, camera, scene);
    applyMaterialSet('holo');
    const holoReady = renderer.compileAsync(rig, camera, scene);
    await Promise.all([cleanReady, holoReady]);
  } else {
    applyMaterialSet('holo');
  }
  if (signal?.aborted) {
    disposeObject(rig, [...holoFor.values()]);
    return null;
  }

  let holoDisposed = false;

  function disposeReplacedPart(obj) {
    // Detach shared car envMap before disposing so swapping a part never frees sky reflections.
    obj.traverse((o) => {
      if (!o.isMesh) return;
      const idx = meshes.indexOf(o);
      if (idx !== -1) meshes.splice(idx, 1);
      forEachMaterial(o, (m) => {
        if (m.envMap === envMap) m.envMap = null;
        const pIdx = paintMaterials.indexOf(m);
        if (pIdx !== -1) paintMaterials.splice(pIdx, 1);
        const h = holoFor.get(m);
        if (h) {
          const hpIdx = paintMaterials.indexOf(h);
          if (hpIdx !== -1) paintMaterials.splice(hpIdx, 1);
          holoFor.delete(m);
        }
      });
    });
    disposeObject(obj);
  }

  /**
   * Swaps an existing (or cleared) slot with a replacement Object3D at
   * the slot's recorded mount point, preserving child attachments.
   */
  function swapPart(name, replacement, slotMeta = CAR_SLOTS[name]) {
    const current = parts.parts[name] || null;
    const isHubMounted = name.startsWith('wheel_') || name.startsWith('caliper_');
    const hubTag = isHubMounted ? name.slice(-2) : null;
    const targetParent = current?.parent
      || (isHubMounted ? wheelSteerByTag[hubTag] : null)
      || (slotMeta?.parent ? parts.parts[slotMeta.parent] : null)
      || model;
    if (!targetParent) return false;

    const savedChildren = [];
    if (current) {
      while (current.children.length > 0) {
        const child = current.children[0];
        if (child.isObject3D && parts.parts[child.name] === child) {
          savedChildren.push(child);
          current.remove(child);
        } else {
          current.remove(child);
        }
      }
      targetParent.remove(current);
      disposeReplacedPart(current);
    }

    if (!replacement) {
      // Slot cleared (e.g. aero wing delete); keep any nested parts on model if needed.
      savedChildren.forEach((child) => model.add(child));
      parts.parts[name] = null;
      if (name.startsWith('headlamp_') || name.startsWith('taillamp_')) {
        const wiring = collectCarLighting(parts.parts, model, body);
        carResult.lamps = wiring.lights;
        carResult.lampAnchors = wiring.anchors;
      }
      return true;
    }

    replacement.name = name;
    if (isHubMounted) {
      replacement.position.set(0, 0, 0);
      replacement.rotation.set(0, 0, 0);
      replacement.scale.setScalar(modelScale);
    } else if (slotMeta?.mount) {
      replacement.position.set(slotMeta.mount[0], slotMeta.mount[1], slotMeta.mount[2]);
      replacement.rotation.set(0, 0, 0);
      replacement.scale.set(1, 1, 1);
    }
    savedChildren.forEach((child) => replacement.add(child));
    targetParent.add(replacement);
    parts.parts[name] = replacement;

    // Re-read per-unit lamp wiring & anchors BEFORE hologram wrapping so
    // cloned indicator/DRL/brake/reverse materials join both material sets.
    const isLightUnit = name.startsWith('headlamp_') || name.startsWith('taillamp_');
    if (isLightUnit) {
      const wiring = collectCarLighting(parts.parts, model, body);
      carResult.lamps = wiring.lights;
      carResult.lampAnchors = wiring.anchors;
    }

    const activeColor = paintMaterials[0]?.color?.clone() || null;
    const activeEnv = holoFor.keys().next().value?.envMapIntensity;
    replacement.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      meshes.push(o);
      forEachMaterial(o, (m) => {
        if (envMap && m.isMeshStandardMaterial) {
          m.envMap = envMap;
          if (typeof activeEnv === 'number') m.envMapIntensity = activeEnv;
        }
        if (m.name === 'paint') {
          if (activeColor) m.color.copy(activeColor);
          if (!paintMaterials.includes(m)) paintMaterials.push(m);
        }
        if (!holoFor.has(m)) {
          const holo = holoDisposed ? m : hologram.wrap(m);
          if (holo !== m && activeColor && m.name === 'paint') holo.color.copy(activeColor);
          holoFor.set(m, holo);
        }
      });
      o.userData.cleanMaterial = o.material;
      o.userData.holoMaterial = Array.isArray(o.material)
        ? o.material.map((m) => holoFor.get(m))
        : holoFor.get(o.material);
      if (!holoDisposed) o.material = o.userData.holoMaterial;
    });

    const doorEntry = parts.doors.find((d) => d.hinge === current || `door_${d.side === 'left' ? 'L' : 'R'}` === name);
    if (doorEntry) doorEntry.hinge = replacement;
    const panelEntry = parts.panels.find(
      (p) => p.hinge === current || (p.id === 'bonnet' && name === 'bonnet') || (p.id === 'rearHatch' && name === 'rear_hatch')
    );
    if (panelEntry) panelEntry.hinge = replacement;
    const wheelEntry = wheels.find((w) => w.spin === current || `wheel_${w.tag}` === name);
    if (wheelEntry) wheelEntry.spin = replacement;

    return true;
  }

  async function exportPartGlb(slotId) {
    const target = parts.parts[slotId];
    if (!target) return null;
    const buffer = await exportObjectToGlbBuffer(target, {
      singlePartName: slotId,
      normalizeScale: modelScale,
    });
    return { buffer, slotId, versionId: slotVersions[slotId] || 'stock' };
  }

  async function exportCarBuildGlb() {
    return exportObjectToGlbBuffer(model, { normalizeScale: modelScale });
  }

  /** Downloads (on demand) and mounts a specific version for `slotId`. */
  async function selectSlotVersion(slotId, versionId, { onProgress } = {}) {
    if (!CAR_SLOTS[slotId]) return false;
    const res = await loadSlotVersion(slotId, versionId, { onProgress, signal });
    if (!res || signal.aborted) return false;
    const ok = swapPart(slotId, res.node, res.slot);
    if (ok) slotVersions[slotId] = versionId;
    return ok;
  }

  const carResult = {
    rig,
    body,
    wheels,
    wheelbase,
    modelScale,
    modelName: carName || 'Porsche 911 GT4 RS',
    isCustomCar: Boolean(carName),
    parts: parts.parts,
    slots: CAR_SLOTS,
    getSlotVersions: () => ({ ...slotVersions }),
    setSlotVersionLabel(slotId, versionId) {
      if (slotId in slotVersions) slotVersions[slotId] = versionId;
    },
    selectSlotVersion,
    exportPartGlb,
    exportCarBuildGlb,
    swapPart,
    doors: parts.doors,
    panels: parts.panels,
    /** Clean lamp materials by role and side (see carParts.js). */
    lamps: parts.lights,
    lampAnchors: parts.anchors,
    paintMaterials,
    get cleanMaterials() {
      return [...holoFor.keys()];
    },
    get holoMaterials() {
      return [...holoFor.values()];
    },
    hologram,
    showroomYaw: SHOWROOM_YAW,
    size: { length: size.z, width: size.x, height: size.y },
    /** World-space Y range the reveal sweeps through. */
    revealRange: { from: floorY - 0.02, to: floorY + size.y + 0.05 },
    finishReveal() {
      applyMaterialSet('clean');
      if (!holoDisposed) {
        holoDisposed = true;
        holoFor.forEach((holo, clean) => {
          if (holo !== clean) holo.dispose();
        });
        for (let i = paintMaterials.length - 1; i >= 0; i--) {
          if (paintMaterials[i].name.endsWith('(hologram)')) paintMaterials.splice(i, 1);
        }
      }
    },
    dispose() {
      // Detach shared scene envMap before disposal so replacing cars never frees sky reflections.
      rig.traverse((o) => {
        if (!o.isMesh) return;
        forEachMaterial(o, (m) => {
          if (m.envMap === envMap) m.envMap = null;
        });
      });
      for (const [clean, holo] of holoFor) {
        if (clean?.envMap === envMap) clean.envMap = null;
        if (holo?.envMap === envMap) holo.envMap = null;
      }
      disposeObject(rig, holoDisposed ? [] : [...holoFor.values()]);
    },
  };
  return carResult;
}

/** Loads and rigs a full car GLB/GLTF from an uploaded ArrayBuffer. */
export async function loadUploadedCarModel({
  buffer,
  carName,
  renderer,
  scene,
  camera,
  floorY,
  envMap,
  isMobile,
  signal,
}) {
  await MeshoptDecoder.ready;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(buffer.slice(0), '');
  return rigCarGltf({ gltf, renderer, scene, camera, floorY, envMap, isMobile, signal, carName });
}

/**
 * @returns {Promise<object|null>} the rigged car, or null if `signal.aborted`
 *          became true while loading (the partial result is disposed).
 */
export default async function loadPorscheModel({ renderer, scene, camera, floorY, envMap, isMobile, onProgress, signal }) {
  const { promise, unsubscribe } = loadModelBuffer(CAR_MODEL_URL, onProgress);
  let buffer;
  try {
    buffer = await promise;
  } finally {
    unsubscribe();
  }
  if (signal?.aborted) return null;

  await MeshoptDecoder.ready;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder); // no-op unless the file is meshopt-compressed
  const gltf = await loader.parseAsync(buffer, CAR_MODEL_URL.replace(/[^/]*$/, ''));
  return rigCarGltf({ gltf, renderer, scene, camera, floorY, envMap, isMobile, signal });
}
