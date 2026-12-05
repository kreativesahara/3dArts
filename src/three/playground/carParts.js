import * as THREE from 'three';
import { clamp } from './math';

/* ─────────────────────────────────────────────────────────────
   Carves the merged Sketchfab mesh into parts an animator can
   rig: two doors on hinges, and per-side light segments with
   their own materials (so left and right indicators, tail,
   brake and reverse lamps can light independently).

   The model ships the whole body as three merged paint meshes
   and every lamp as one mesh spanning both sides, so parts are
   cut out by *triangle centroid* against seams measured on the
   model's own geometry (panel-gap edge loops show up as dense
   vertex rings). Cut halves share the original vertex buffers;
   only the index differs, so nothing is duplicated.

   All measurements are in "reference units": the car normalised
   to 7.5 long, centred on X/Z, wheels on y = 0, front at −Z
   (left is −X). They're scaled to whatever size the loader used.

   Must run after scale normalisation and BEFORE materials are
   cloned for the hologram, so the new meshes and light materials
   join both material sets like any other part.
   ───────────────────────────────────────────────────────────── */

const REF_LENGTH = 7.5;
const lerp = THREE.MathUtils.lerp;

// ── Door seams (reference units) ──────────────────────────────
const DOOR = {
  innerX: 1.02,   // door card inner face; anything further in is cabin
  sill: 0.47,
  hinge: { x: 1.45, z: -1.02 },
  openAngle: THREE.MathUtils.degToRad(64),
};
/** Front seam: vertical, then slanting back towards the mirror. */
const doorFrontZ = (y) => (y < 1.1 ? -1.08 : lerp(-1.08, -0.84, clamp((y - 1.1) / 0.35, 0, 1)));
/** Rear seam: leans back as it rises into the side intake. */
const doorRearZ = (y) =>
  y < 0.7 ? 0.88 : y < 1.0 ? lerp(0.88, 1.04, (y - 0.7) / 0.3) : lerp(1.04, 1.08, clamp((y - 1.0) / 0.45, 0, 1));

function doorSide(c, n, material) {
  const ax = Math.abs(c.x);
  if (ax < DOOR.innerX || c.y < DOOR.sill || c.y > 2.05) return null;
  const side = c.x < 0 ? 'left' : 'right';

  // Glass: the side window only (faces sideways), up to the B-pillar.
  // The windscreen and quarter glass have different normals / z.
  if (material.transparent && c.y > 1.4) {
    if (Math.abs(n.x) < 0.45) return null;
    return c.z > -1.15 && c.z < 1.04 ? side : null;
  }
  if (c.y > 1.72) return null;              // roof
  if (c.y > 1.62 && ax < 1.3) return null;  // A-pillar / roof rail (mirror sits further out)
  if (!/body|paint/i.test(material.name) && ax < 1.05) return null; // cabin trim
  return c.z > doorFrontZ(c.y) && c.z < doorRearZ(c.y) ? side : null;
}

// ── Lamps ─────────────────────────────────────────────────────
// blinkers      front indicator clusters (one mesh, both corners)
// Material.002  rear LED clusters: inner → reverse, middle → tail /
//               brake, outer (wrapping round the corner) → indicator
// Material.004  daytime running lights
// Material.001  headlamp lenses
const LAMP_RULES = [
  { test: /^blinkers$/i, key: (c) => `indicator.${c.x < 0 ? 'left' : 'right'}` },
  {
    test: /^material\.002$/i,
    key: (c) => {
      const side = c.x < 0 ? 'left' : 'right';
      const ax = Math.abs(c.x);
      // Roughly thirds along each cluster: inner reverse, middle
      // tail/brake, outer indicator (rear-facing and the corner wrap).
      if (ax < 0.97) return `reverse.${side}`;
      if (ax > 1.12) return `rearIndicator.${side}`;
      return `tail.${side}`;
    },
  },
];
const DRL = /^material\.004$/i;
const HEADLAMP_LENS = /^material\.001$/i;

// Scratch
const a = new THREE.Vector3();
const b = new THREE.Vector3();
const c3 = new THREE.Vector3();
const centroid = new THREE.Vector3();
const normal = new THREE.Vector3();
const ab = new THREE.Vector3();
const ac = new THREE.Vector3();

/**
 * Splits a mesh's triangles into buckets by `classify` (null = stays).
 * New meshes are added as siblings with the same transform.
 * @returns {Map<string, THREE.Mesh>}
 */
function splitMesh(mesh, scale, classify, materialFor) {
  const out = new Map();
  const geo = mesh.geometry;
  if (!geo?.attributes.position || geo.groups.length > 1 || Array.isArray(mesh.material)) return out;
  const pos = geo.attributes.position;
  const index = geo.index?.array ?? null;
  const triCount = (index ? index.length : pos.count) / 3;
  const m = mesh.matrixWorld;

  const keep = [];
  const buckets = new Map();
  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index[t * 3] : t * 3;
    const i1 = index ? index[t * 3 + 1] : t * 3 + 1;
    const i2 = index ? index[t * 3 + 2] : t * 3 + 2;
    a.fromBufferAttribute(pos, i0).applyMatrix4(m);
    b.fromBufferAttribute(pos, i1).applyMatrix4(m);
    c3.fromBufferAttribute(pos, i2).applyMatrix4(m);
    centroid.copy(a).add(b).add(c3).multiplyScalar(1 / (3 * scale));
    normal.crossVectors(ab.subVectors(b, a), ac.subVectors(c3, a)).normalize();
    const key = classify(centroid, normal, mesh.material);
    const list = key ? buckets.get(key) ?? buckets.set(key, []).get(key) : keep;
    list.push(i0, i1, i2);
  }
  if (buckets.size === 0) return out;

  const build = (indices) => {
    const g = new THREE.BufferGeometry();
    for (const name of Object.keys(geo.attributes)) g.setAttribute(name, geo.attributes[name]);
    const Arr = pos.count > 65535 ? Uint32Array : Uint16Array;
    g.setIndex(new THREE.BufferAttribute(new Arr(indices), 1));
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  };

  for (const [key, indices] of buckets) {
    const part = new THREE.Mesh(build(indices), materialFor(key, mesh.material));
    part.name = `${mesh.name}:${key}`;
    part.position.copy(mesh.position);
    part.quaternion.copy(mesh.quaternion);
    part.scale.copy(mesh.scale);
    mesh.parent.add(part);
    part.updateMatrixWorld(true);
    out.set(key, part);
  }
  if (keep.length) mesh.geometry = build(keep);
  else mesh.removeFromParent();
  return out;
}

/**
 * @param model  the normalised gltf.scene (rig/body still at identity)
 * @param size   its bounding-box size (Vector3)
 */
export function carveCarParts(model, size) {
  const scale = size.z / REF_LENGTH;
  model.updateMatrixWorld(true);

  const meshes = [];
  model.traverse((o) => o.isMesh && meshes.push(o));

  // Only meshes that reach the door zone need a triangle pass.
  const zone = new THREE.Box3(
    new THREE.Vector3(-9, DOOR.sill, -1.15).multiplyScalar(scale),
    new THREE.Vector3(9, 2.05, 1.1).multiplyScalar(scale)
  );
  const box = new THREE.Box3();

  const doorMeshes = { left: [], right: [] };
  const lights = {
    indicator: { left: [], right: [] },
    rearIndicator: { left: [], right: [] },
    tail: { left: [], right: [] },
    reverse: { left: [], right: [] },
    drl: [],
    headlamp: [],
  };

  // Each lamp segment gets its own material so it can be lit alone.
  const lampMaterials = new Map();
  const lampMaterialFor = (key, source) => {
    if (!lampMaterials.has(key)) {
      const mat = source.clone();
      mat.name = `${source.name}.${key}`;
      lampMaterials.set(key, mat);
      const [group, side] = key.split('.');
      lights[group][side].push(mat);
    }
    return lampMaterials.get(key);
  };

  for (const mesh of meshes) {
    const matName = mesh.material?.name ?? '';
    const rule = LAMP_RULES.find((r) => r.test.test(matName));
    if (rule) {
      splitMesh(mesh, scale, (c) => rule.key(c), lampMaterialFor);
      continue;
    }
    if (DRL.test(matName) && !lights.drl.includes(mesh.material)) lights.drl.push(mesh.material);
    if (HEADLAMP_LENS.test(matName) && !lights.headlamp.includes(mesh.material)) lights.headlamp.push(mesh.material);

    box.setFromObject(mesh);
    if (!box.intersectsBox(zone) || Math.max(Math.abs(box.min.x), Math.abs(box.max.x)) < DOOR.innerX * scale) continue;
    const parts = splitMesh(mesh, scale, doorSide, (_key, material) => material);
    parts.forEach((part, side) => doorMeshes[side].push(part));
  }

  const ref = (x, y, z) => new THREE.Vector3(x, y, z).multiplyScalar(scale);

  return {
    lights,
    anchors: {
      // Beam origins sit just ahead of the nose: a spotlight inside the
      // lamp housing would blast the chrome reflector at point-blank
      // range (inverse square) and bloom over the whole front.
      headlamps: [ref(-1.05, 1.1, -3.85), ref(1.05, 1.1, -3.85)],
      rear: ref(0, 0.85, 4.15), // just behind the bumper, so it washes the floor, not the cabin
      // Rear lamp glow cards, on the lens surface of each cluster
      // (the LED strip itself is flat and edge-on from behind).
      rearLamps: {
        indicator: [ref(-1.36, 1.27, 3.22), ref(1.36, 1.27, 3.22)],
        tail: [ref(-1.18, 1.27, 3.45), ref(1.18, 1.27, 3.45)],
        reverse: [ref(-0.98, 1.28, 3.53), ref(0.98, 1.28, 3.53)],
      },
    },

    /**
     * Hangs the door meshes on hinge pivots under `body`. Call after
     * the material sets are built (re-parenting keeps world transforms).
     */
    mountDoors(body) {
      return ['left', 'right']
        .filter((side) => doorMeshes[side].length > 0)
        .map((side) => {
          const sign = side === 'left' ? -1 : 1;
          const hinge = new THREE.Group();
          hinge.name = `DoorHinge_${side}`;
          hinge.position.copy(ref(sign * DOOR.hinge.x, 0, DOOR.hinge.z));
          body.add(hinge);
          body.updateMatrixWorld(true);
          doorMeshes[side].forEach((m) => hinge.attach(m));
          // Swinging out: the rear edge moves away from the car.
          return { side, hinge, openAngle: sign * DOOR.openAngle };
        });
    },
  };
}
