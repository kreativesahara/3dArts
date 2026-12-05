import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { CAR_MODEL_URL, loadModelBuffer } from './modelCache';
import { createHologram } from './hologram';
import { disposeObject } from './disposeObject';
import { readCarParts, WHEEL_TAGS } from './carParts';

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

    wheels.push({ steer, spin: wheel, radius: Math.max(size.y, size.z) / 2, front: tag[0] === 'F', center });
  }

  const fronts = wheels.filter((w) => w.front);
  const rears = wheels.filter((w) => !w.front);
  const avgZ = (list) => list.reduce((a, w) => a + w.center.z, 0) / list.length;
  const wheelbase = fronts.length && rears.length ? Math.abs(avgZ(rears) - avgZ(fronts)) : carLength * 0.6;

  return { wheels, wheelbase };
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
  if (signal.aborted) return null;

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder); // no-op unless the file is meshopt-compressed
  const gltf = await loader.parseAsync(buffer, CAR_MODEL_URL.replace(/[^/]*$/, ''));
  const model = gltf.scene;
  if (signal.aborted) {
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

  // ── Normalise scale, centre on XZ, sit on y = 0 ─────────────
  const box = new THREE.Box3().setFromObject(model);
  const rawSize = box.getSize(new THREE.Vector3());
  const targetLength = isMobile ? 5.5 : 7.5;
  model.scale.multiplyScalar(targetLength / Math.max(rawSize.x, rawSize.y, rawSize.z));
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
  const parts = readCarParts(model);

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

  // Paint: the "paint" role material, in both sets.
  const paintMaterials = [];
  for (const [clean, holo] of holoFor) {
    if (clean.name === 'paint') paintMaterials.push(clean, holo);
  }
  if (paintMaterials.length === 0) console.warn('[car] the model has no "paint" material');

  // ── Wheels ───────────────────────────────────────────────────
  const { wheels, wheelbase } = rigWheels(rig, model, size.z);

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
  if (signal.aborted) {
    disposeObject(rig, [...holoFor.values()]);
    return null;
  }

  let holoDisposed = false;

  /**
   * Swaps an existing named car part with a replacement Object3D at
   * the same mounting pivot, preserving child attachments (e.g. mirror
   * on a door) and wiring shadows / envMap / paint materials.
   */
  function swapPart(name, replacement) {
    const current = parts.parts[name];
    if (!current || !replacement || !current.parent) return false;
    const parent = current.parent;
    replacement.name = name;
    replacement.position.copy(current.position);
    replacement.rotation.copy(current.rotation);
    replacement.scale.copy(current.scale);

    // Preserve any nested child parts mounted onto this part (e.g. mirror_L on door_L).
    while (current.children.length > 0) {
      const child = current.children[0];
      if (child.isObject3D && parts.parts[child.name] === child) {
        replacement.add(child);
      } else {
        current.remove(child);
      }
    }

    parent.add(replacement);
    parent.remove(current);
    parts.parts[name] = replacement;

    replacement.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      forEachMaterial(o, (m) => {
        if (envMap && m.isMeshStandardMaterial) m.envMap = envMap;
        if (!holoFor.has(m)) holoFor.set(m, m);
        if (m.name === 'paint' && !paintMaterials.includes(m)) paintMaterials.push(m);
      });
    });

    const doorEntry = parts.doors.find((d) => d.hinge === current);
    if (doorEntry) doorEntry.hinge = replacement;
    const wheelEntry = wheels.find((w) => w.spin === current);
    if (wheelEntry) wheelEntry.spin = replacement;

    disposeObject(current);
    return true;
  }

  return {
    rig,
    body,
    wheels,
    wheelbase,
    parts: parts.parts,
    swapPart,
    doors: parts.doors,
    /** Clean lamp materials by role and side (see carParts.js). */
    lamps: parts.lights,
    lampAnchors: parts.anchors,
    paintMaterials,
    cleanMaterials: [...holoFor.keys()],
    holoMaterials: [...holoFor.values()],
    hologram,
    showroomYaw: SHOWROOM_YAW,
    size: { length: size.z, width: size.x, height: size.y },
    /** World-space Y range the reveal sweeps through. */
    revealRange: { from: floorY - 0.02, to: floorY + size.y + 0.05 },
    finishReveal() {
      applyMaterialSet('clean');
      if (!holoDisposed) {
        holoDisposed = true;
        holoFor.forEach((m) => m.dispose());
        for (let i = paintMaterials.length - 1; i >= 0; i--) {
          if (paintMaterials[i].name.endsWith('(hologram)')) paintMaterials.splice(i, 1);
        }
      }
    },
    dispose() {
      disposeObject(rig, holoDisposed ? [] : [...holoFor.values()]);
    },
  };
}
