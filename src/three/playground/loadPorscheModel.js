import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { CAR_MODEL_URL, loadModelBuffer } from './modelCache';
import { createHologram } from './hologram';
import { disposeObject } from './disposeObject';
import { carveCarParts } from './carParts';

/* ─────────────────────────────────────────────────────────────
   Loads the Porsche GLB and rigs it for animation:

     CarRig  (Group)  ← position + yaw; the physics drives this
     ├─ CarBody (Group) ← pitch + roll; the "sprung" mass
     │   └─ gltf.scene (scaled, centred, sitting on y = 0)
     │   └─ DoorHinge_left/right ← door panels carved out of the body
     └─ Wheel_i  steer pivot (yaw)  ← front wheels only
         └─ spin pivot (axle)        ← rolls with speed
             └─ tyre, rim, brake disc meshes (calipers stay on
                the steer pivot, as on a real car)

   Pivots sit at each wheel's true centre, so wheels spin without
   wobbling even though the model's mesh origins are arbitrary.

   Rig-local axes: front of the car is −Z, right is +X.
   ───────────────────────────────────────────────────────────── */

const SHOWROOM_YAW = Math.PI; // car faces +Z (towards the default camera)

const isTyre = (mesh) => {
  const names = `${mesh.name} ${mesh.parent?.name ?? ''}`.toLowerCase();
  const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material)?.name?.toLowerCase() ?? '';
  if (/steer|caliper|brake/.test(names)) return false;
  return /\b(wheel|tyre|tire)/.test(names) || /tyre|tire/.test(mat);
};

const materialName = (mesh) =>
  ((Array.isArray(mesh.material) ? mesh.material[0] : mesh.material)?.name ?? '').toLowerCase();

const forEachMaterial = (mesh, fn) => {
  if (Array.isArray(mesh.material)) mesh.material.forEach(fn);
  else if (mesh.material) fn(mesh.material);
};

/** Groups tyre meshes with the rim / disc / caliper meshes inside them. */
function rigWheels(rig, model, carLength) {
  rig.updateMatrixWorld(true);
  const meshes = [];
  model.traverse((o) => o.isMesh && meshes.push(o));

  const box = new THREE.Box3();
  const tyres = [];
  for (const mesh of meshes) {
    if (!isTyre(mesh)) continue;
    box.setFromObject(mesh);
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.max(size.y, size.z) / 2;
    // Reject anything that isn't plausibly a single wheel (e.g. one
    // mesh containing all four tyres).
    if (radius < carLength * 0.02 || radius > carLength * 0.2) continue;
    // Axle must be across the car (X) for this rig.
    if (size.x > Math.min(size.y, size.z)) continue;
    tyres.push({ mesh, center: box.getCenter(new THREE.Vector3()), radius, halfWidth: size.x / 2 });
  }
  if (tyres.length === 0) return { wheels: [], wheelbase: carLength * 0.6 };

  const tyreSet = new Set(tyres.map((t) => t.mesh));
  const parts = tyres.map(() => ({ spin: [], steer: [] }));
  const c = new THREE.Vector3();
  const s = new THREE.Vector3();

  for (const mesh of meshes) {
    if (tyreSet.has(mesh)) continue;
    box.setFromObject(mesh);
    box.getCenter(c);
    box.getSize(s);
    const isCaliper = /caliper/.test(`${materialName(mesh)} ${mesh.name.toLowerCase()}`);
    tyres.forEach((t, i) => {
      const r = t.radius;
      // Calipers sit off-centre on the disc; rotating parts are concentric.
      const inDisc = Math.hypot(c.y - t.center.y, c.z - t.center.z) < r * (isCaliper ? 0.85 : 0.5);
      const fits = Math.max(s.y, s.z) < r * 2.05 && s.x < r * 1.2;
      const nearAxle = Math.abs(c.x - t.center.x) < t.halfWidth + r * 0.6;
      if (!(inDisc && fits && nearAxle)) return;
      (isCaliper ? parts[i].steer : parts[i].spin).push(mesh);
    });
  }

  const wheels = tyres.map((t, i) => {
    const steer = new THREE.Group();
    steer.name = `WheelSteer_${i}`;
    steer.position.copy(t.center);
    rig.add(steer);

    const spin = new THREE.Group();
    spin.name = `WheelSpin_${i}`;
    steer.add(spin);
    rig.updateMatrixWorld(true);

    // attach() keeps world transforms while re-parenting.
    spin.attach(t.mesh);
    parts[i].spin.forEach((m) => spin.attach(m));
    parts[i].steer.forEach((m) => steer.attach(m));

    return { steer, spin, radius: t.radius, front: t.center.z < 0, center: t.center.clone() };
  });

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

  // ── Carve doors + per-side lamp segments (before materials are
  //    cloned, so the new parts join both material sets) ─────────
  const parts = carveCarParts(model, size);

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

  // Paint: every material that looks like body colour, in both sets.
  const paintMaterials = [];
  for (const [clean, holo] of holoFor) {
    if (/body.?colou?r|paint|body|exterior/i.test(clean.name)) paintMaterials.push(clean, holo);
  }
  if (paintMaterials.length === 0) {
    // Fallback: the material of the largest mesh is almost always the shell.
    let best = null;
    let bestVol = 0;
    for (const m of meshes) {
      const s = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3());
      const vol = s.x * s.y * s.z;
      if (vol > bestVol && !Array.isArray(m.material)) [best, bestVol] = [m.material, vol];
    }
    if (best) paintMaterials.push(best, holoFor.get(best));
  }

  const doors = parts.mountDoors(body);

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
  return {
    rig,
    body,
    wheels,
    wheelbase,
    doors,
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
