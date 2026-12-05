import * as THREE from 'three';
import { GARAGE } from './buildGarage';

/* ── Shared aerodrome layout (used by physics + camera) ──────
   - Hangar apron / taxiway throat: x ∈ [-apronHalfW, apronHalfW], z ∈ [garageZ, zStart]
   - Main asphalt runway: x ∈ [-runwayHalfW, runwayHalfW], z ∈ [zStart, zEnd]
   - Perimeter taxiway loop: stadium centerline at distance `loopRadius`
     from segment (loopCx, zStart)..(loopCx, zEnd), half-width `taxiHalfW`.
   ───────────────────────────────────────────────────────────── */
export const AERODROME = {
  floorY: GARAGE.floorY,
  garageZ: GARAGE.depth / 2, // 11
  apronHalfW: 8.5,
  runwayHalfW: 9.5,
  loopCx: 55,
  zStart: 60,
  zEnd: 250,
  loopRadius: 55,
  taxiHalfW: 8.5,
  worldBounds: {
    minX: -95,
    maxX: 165,
    minZ: -65,
    maxZ: 340,
    maxY: 75,
  },
};

const UV_SCALE = 0.14;

/** Procedural tileable asphalt diffuse + roughness textures. */
function createAsphaltTextures() {
  const size = 512;
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = diffCanvas.height = size;
  const dCtx = diffCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  // Base dark asphalt
  dCtx.fillStyle = '#1b1d24';
  dCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#cfcfcf';
  rCtx.fillRect(0, 0, size, size);

  // Deterministic pseudo-random aggregate speckle (fast & tileable)
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Subtle large-scale tonal patches
  for (let i = 0; i < 60; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 18 + rand() * 48;
    const dark = rand() > 0.5;
    dCtx.fillStyle = dark ? 'rgba(10, 12, 16, 0.12)' : 'rgba(48, 52, 62, 0.08)';
    rCtx.fillStyle = dark ? 'rgba(175, 175, 175, 0.18)' : 'rgba(230, 230, 230, 0.14)';
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        dCtx.beginPath();
        dCtx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        dCtx.fill();
        rCtx.beginPath();
        rCtx.arc(x + ox, y + oy, r, 0, Math.PI * 2);
        rCtx.fill();
      }
    }
  }

  // Fine stone aggregate grain
  for (let i = 0; i < 16000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 1 + rand() * 2.2;
    const v = 22 + Math.floor(rand() * 34);
    dCtx.fillStyle = `rgb(${v}, ${v + 2}, ${v + 6})`;
    dCtx.fillRect(x, y, w, w);

    const rv = 155 + Math.floor(rand() * 85);
    rCtx.fillStyle = `rgb(${rv}, ${rv}, ${rv})`;
    rCtx.fillRect(x, y, w, w);
  }

  const map = new THREE.CanvasTexture(diffCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = 4;

  return { map, roughnessMap };
}

/** Procedural mowed airfield night-turf texture. */
function createTurfTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#090f11';
  ctx.fillRect(0, 0, size, size);

  // Subtle mowing strips
  ctx.fillStyle = '#0c1516';
  ctx.fillRect(0, 0, size / 2, size);

  let seed = 4242;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 3000; i++) {
    const v = 8 + Math.floor(rand() * 14);
    ctx.fillStyle = `rgb(${v}, ${v + 7}, ${v + 5})`;
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(60, 60);
  return tex;
}

/** Runway designation stencil ("09" / "27"). */
function createRunwayNumberTexture(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);
  ctx.fillStyle = 'rgba(236, 240, 246, 0.88)';
  ctx.font = 'bold 310px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 268);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Soft radial additive pool texture for airfield floodlights. */
function createLightPoolTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(180, 220, 255, 0.34)');
  g.addColorStop(0.45, 'rgba(130, 185, 255, 0.12)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Set planar world-space UVs so asphalt grain scale matches everywhere. */
function applyWorldUVs(geometry, offsetX = 0, offsetZ = 0) {
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + offsetX;
    // PlaneGeometry / RingGeometry before -PI/2 X-rotation: local Y maps to -worldZ
    const z = -pos.getY(i) + offsetZ;
    uv.setXY(i, x * UV_SCALE, z * UV_SCALE);
  }
  uv.needsUpdate = true;
}

/** Build a curved steel Quonset-style auxiliary hangar. */
function createAuxHangar(width, depth, height, x, z, floorY, rotY) {
  const group = new THREE.Group();
  group.position.set(x, floorY, z);
  group.rotation.y = rotY;

  const shellMat = new THREE.MeshStandardMaterial({
    color: 0x1a1e28,
    roughness: 0.72,
    metalness: 0.35,
  });
  const doorMat = new THREE.MeshStandardMaterial({
    color: 0x11131b,
    roughness: 0.85,
    metalness: 0.25,
  });

  // Main hangar body + curved barrel roof
  const bodyH = height * 0.68;
  const body = new THREE.Mesh(new THREE.BoxGeometry(width, bodyH, depth), shellMat);
  body.position.y = bodyH / 2;
  group.add(body);

  const roof = new THREE.Mesh(
    new THREE.CylinderGeometry(width / 2, width / 2, depth, 16, 1, false, 0, Math.PI),
    shellMat
  );
  roof.rotation.z = Math.PI / 2;
  roof.rotation.y = Math.PI / 2;
  roof.scale.set(1, 1, 0.55);
  roof.position.y = bodyH;
  group.add(roof);

  // Closed bay doors facing the apron + glowing aviation accent bar
  const bay = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.72, bodyH * 0.82), doorMat);
  bay.position.set(0, bodyH * 0.42, depth / 2 + 0.03);
  group.add(bay);

  const strip = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.74, 0.08, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xfacc15, emissiveIntensity: 1.2 })
  );
  strip.position.set(0, bodyH * 0.86, depth / 2 + 0.04);
  group.add(strip);

  // Red rooftop obstruction beacon
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xff2222,
    emissive: 0xff2222,
    emissiveIntensity: 2.2,
  });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), beaconMat);
  beacon.position.set(0, bodyH + width * 0.28 + 0.2, 0);
  group.add(beacon);

  return { group, beaconMat };
}

/** Build an airfield control tower with rotating radar and beacon. */
function createControlTower(x, z, floorY) {
  const group = new THREE.Group();
  group.position.set(x, floorY, z);

  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x202532,
    roughness: 0.82,
    metalness: 0.15,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x131722,
    roughness: 0.55,
    metalness: 0.55,
  });
  const cabGlassMat = new THREE.MeshStandardMaterial({
    color: 0x164e63,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.9,
    roughness: 0.15,
    metalness: 0.3,
  });

  // Shaft
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.2, 16, 8), concreteMat);
  shaft.position.y = 8;
  group.add(shaft);

  // Observation deck collar
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 2.0, 1.4, 8), darkMetalMat);
  collar.position.y = 16.5;
  group.add(collar);

  // Flared observation glass cab
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 3.3, 2.3, 8), cabGlassMat);
  cab.position.y = 18.3;
  group.add(cab);

  // Cab roof overhang
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.1, 0.6, 8), darkMetalMat);
  roof.position.y = 19.75;
  group.add(roof);

  // Rotating radar array on the roof
  const radarPivot = new THREE.Group();
  radarPivot.position.y = 20.8;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.5, 8), darkMetalMat);
  mast.position.y = -0.35;
  radarPivot.add(mast);
  const scanner = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.45, 0.25), concreteMat);
  scanner.position.y = 0.5;
  radarPivot.add(scanner);
  group.add(radarPivot);

  // Twin red aviation beacons
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xff2222,
    emissive: 0xff2222,
    emissiveIntensity: 2.5,
  });
  for (const side of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), beaconMat);
    b.position.set(side * 3.8, 20.2, 0);
    group.add(b);
  }

  return { group, radarPivot, beaconMat };
}

/** Build an animated orange-and-white airfield windsock. */
function createWindsock(x, z, floorY) {
  const group = new THREE.Group();
  group.position.set(x, floorY, z);

  const poleMat = new THREE.MeshStandardMaterial({ color: 0xd4d8e2, roughness: 0.5, metalness: 0.4 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 5.2, 8), poleMat);
  pole.position.y = 2.6;
  group.add(pole);

  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.8, 6), poleMat);
  arm.rotation.z = Math.PI / 2;
  arm.position.set(0.4, 5.1, 0);
  group.add(arm);

  const sockPivot = new THREE.Group();
  sockPivot.position.set(0.8, 5.1, 0);
  group.add(sockPivot);

  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.7 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.7 });
  const segments = [];
  for (let i = 0; i < 4; i++) {
    const r1 = 0.28 - i * 0.04;
    const r2 = 0.24 - i * 0.04;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, 0.48, 10, 1, true), i % 2 === 0 ? orangeMat : whiteMat);
    seg.material.side = THREE.DoubleSide;
    seg.rotation.z = -Math.PI / 2 + 0.18;
    seg.position.set(0.24 + i * 0.44, -0.06 * i, 0);
    sockPivot.add(seg);
    segments.push(seg);
  }

  return { group, sockPivot, segments };
}

/** Build instanced galvanized W-beam guardrails along polyline runs. */
function buildGuardrails(scene, runs, floorY) {
  const posts = [];
  const rails = [];
  const reflectors = [];

  for (const pts of runs) {
    for (let i = 0; i < pts.length; i++) {
      posts.push(pts[i]);
      if (i > 0) {
        const [x1, z1] = pts[i - 1];
        const [x2, z2] = pts[i];
        const dx = x2 - x1;
        const dz = z2 - z1;
        const len = Math.hypot(dx, dz);
        if (len > 0.05) {
          const angle = Math.atan2(-dz, dx);
          rails.push({ mx: (x1 + x2) / 2, mz: (z1 + z2) / 2, len, angle });
          if (i % 2 === 0) reflectors.push({ x: x2, z: z2, angle });
        }
      }
    }
  }

  const postMat = new THREE.MeshStandardMaterial({ color: 0x3a4152, roughness: 0.55, metalness: 0.65 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x8b95a8, roughness: 0.42, metalness: 0.72 });
  const reflMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.4,
    roughness: 0.25,
  });

  const dummy = new THREE.Object3D();
  const postInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.11, 0.78, 0.11), postMat, posts.length);
  posts.forEach(([px, pz], idx) => {
    dummy.position.set(px, floorY + 0.39, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    postInst.setMatrixAt(idx, dummy.matrix);
  });
  postInst.instanceMatrix.needsUpdate = true;
  postInst.matrixAutoUpdate = false;
  scene.add(postInst);

  const railInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.24, 0.08), railMat, rails.length);
  rails.forEach(({ mx, mz, len, angle }, idx) => {
    dummy.position.set(mx, floorY + 0.54, mz);
    dummy.rotation.set(0, angle, 0);
    dummy.scale.set(len + 0.04, 1, 1);
    dummy.updateMatrix();
    railInst.setMatrixAt(idx, dummy.matrix);
  });
  railInst.instanceMatrix.needsUpdate = true;
  railInst.matrixAutoUpdate = false;
  scene.add(railInst);

  if (reflectors.length) {
    const reflInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.08, 0.14), reflMat, reflectors.length);
    reflectors.forEach(({ x, z, angle }, idx) => {
      dummy.position.set(x, floorY + 0.72, z);
      dummy.rotation.set(0, angle, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      reflInst.setMatrixAt(idx, dummy.matrix);
    });
    reflInst.instanceMatrix.needsUpdate = true;
    reflInst.matrixAutoUpdate = false;
    scene.add(reflInst);
  }
}

/** Build instanced highway/aerodrome streetlights + instanced ground light pools. */
function buildStreetlights(scene, poles, floorY, poolMat) {
  if (!poles.length) return;
  const poleH = 7.4;
  const armLen = 2.1;

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x2b3242, roughness: 0.48, metalness: 0.65 });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0xcce8ff,
    emissiveIntensity: 2.8,
    roughness: 0.2,
  });

  const dummy = new THREE.Object3D();
  const poleInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.14, poleH, 8), steelMat, poles.length);
  const armInst = new THREE.InstancedMesh(new THREE.BoxGeometry(armLen, 0.09, 0.09), steelMat, poles.length);
  const headInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.75, 0.1, 0.34), lampMat, poles.length);
  const poolInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(16, 16), poolMat, poles.length);

  poles.forEach(({ x, z, yaw }, idx) => {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);

    dummy.position.set(x, floorY + poleH / 2, z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(idx, dummy.matrix);

    // Outreach arm tilted slightly upward toward the asphalt
    dummy.position.set(x + cos * (armLen * 0.45), floorY + poleH + 0.12, z - sin * (armLen * 0.45));
    dummy.rotation.set(0, yaw, 0.14);
    dummy.updateMatrix();
    armInst.setMatrixAt(idx, dummy.matrix);

    const hx = x + cos * (armLen * 0.92);
    const hz = z - sin * (armLen * 0.92);
    dummy.position.set(hx, floorY + poleH + 0.24, hz);
    dummy.rotation.set(0, yaw, 0);
    dummy.updateMatrix();
    headInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(hx, floorY + 0.013, hz);
    dummy.rotation.set(-Math.PI / 2, 0, 0);
    dummy.updateMatrix();
    poolInst.setMatrixAt(idx, dummy.matrix);
  });

  poleInst.instanceMatrix.needsUpdate = true;
  armInst.instanceMatrix.needsUpdate = true;
  headInst.instanceMatrix.needsUpdate = true;
  poolInst.instanceMatrix.needsUpdate = true;
  poleInst.matrixAutoUpdate = false;
  armInst.matrixAutoUpdate = false;
  headInst.matrixAutoUpdate = false;
  poolInst.matrixAutoUpdate = false;
  scene.add(poleInst, armInst, headInst, poolInst);
}

export default function buildAerodrome(scene) {
  const { floorY, garageZ, apronHalfW, runwayHalfW, loopCx, zStart, zEnd, loopRadius, taxiHalfW } =
    AERODROME;

  const { map: asphaltMap, roughnessMap: asphaltRough } = createAsphaltTextures();
  const asphaltMat = new THREE.MeshStandardMaterial({
    map: asphaltMap,
    roughnessMap: asphaltRough,
    roughness: 0.9,
    metalness: 0.05,
  });

  // ── 1. Surrounding Airfield Turf Ground ─────────────────────
  const turfGeo = new THREE.PlaneGeometry(700, 700);
  const turfMat = new THREE.MeshLambertMaterial({
    map: createTurfTexture(),
  });
  const turf = new THREE.Mesh(turfGeo, turfMat);
  turf.rotation.x = -Math.PI / 2;
  turf.position.set(40, floorY - 0.03, 130);
  turf.receiveShadow = true;
  turf.updateMatrix();
  turf.matrixAutoUpdate = false;
  scene.add(turf);

  // ── 2. Asphalt Surfaces (Apron, Runway, Taxiway Loop) ───────
  const addAsphaltPlane = (w, d, x, z, yOffset = 0.001) => {
    const geo = new THREE.PlaneGeometry(w, d);
    applyWorldUVs(geo, x, z);
    const mesh = new THREE.Mesh(geo, asphaltMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, floorY + yOffset, z);
    mesh.receiveShadow = true;
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    return mesh;
  };

  // Hangar apron & taxiway entry (z = 11..60)
  const apronLen = zStart - garageZ;
  addAsphaltPlane(apronHalfW * 2, apronLen, 0, garageZ + apronLen / 2, 0.001);

  // Main runway straight (z = 60..250)
  const runwayLen = zEnd - zStart;
  addAsphaltPlane(runwayHalfW * 2, runwayLen, 0, zStart + runwayLen / 2, 0.002);

  // Backstretch taxiway (x = loopCx + loopRadius = 110, z = 60..250)
  addAsphaltPlane(taxiHalfW * 2, runwayLen, loopCx + loopRadius, zStart + runwayLen / 2, 0.002);

  // Semicircular turnaround taxiways (bottom z <= 60, top z >= 250)
  const innerR = loopRadius - taxiHalfW;
  const outerR = loopRadius + taxiHalfW;

  const bottomCurveGeo = new THREE.RingGeometry(innerR, outerR, 56, 1, 0, Math.PI);
  applyWorldUVs(bottomCurveGeo, loopCx, zStart);
  const bottomCurve = new THREE.Mesh(bottomCurveGeo, asphaltMat);
  bottomCurve.rotation.x = -Math.PI / 2;
  bottomCurve.position.set(loopCx, floorY + 0.0015, zStart);
  bottomCurve.receiveShadow = true;
  bottomCurve.updateMatrix();
  bottomCurve.matrixAutoUpdate = false;
  scene.add(bottomCurve);

  const topCurveGeo = new THREE.RingGeometry(innerR, outerR, 56, 1, Math.PI, Math.PI);
  applyWorldUVs(topCurveGeo, loopCx, zEnd);
  const topCurve = new THREE.Mesh(topCurveGeo, asphaltMat);
  topCurve.rotation.x = -Math.PI / 2;
  topCurve.position.set(loopCx, floorY + 0.0015, zEnd);
  topCurve.receiveShadow = true;
  topCurve.updateMatrix();
  topCurve.matrixAutoUpdate = false;
  scene.add(topCurve);

  // ── 3. Aviation Runway & Taxiway Paint Markings ─────────────
  const whitePaintMat = new THREE.MeshLambertMaterial({
    color: 0xe6ebf2,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const yellowPaintMat = new THREE.MeshLambertMaterial({
    color: 0xfacc15,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const whiteStripes = [];
  const yellowStripes = [];
  const addStripe = (w, d, x, z, mat, yOffset = 0.009) => {
    (mat === yellowPaintMat ? yellowStripes : whiteStripes).push({ w, d, x, z, yOffset });
  };

  // Yellow taxiway lead-in line from hangar doorway to runway start
  addStripe(0.24, apronLen - 3, 0, garageZ + apronLen / 2, yellowPaintMat, 0.008);

  // Runway solid side stripes
  for (const side of [-1, 1]) {
    addStripe(0.38, runwayLen - 4, side * (runwayHalfW - 0.65), zStart + runwayLen / 2, whitePaintMat);
  }

  // Runway threshold piano keys (both ends of main runway)
  for (const threshZ of [zStart + 7, zEnd - 7]) {
    for (const px of [-7.0, -5.0, -3.0, -1.2, 1.2, 3.0, 5.0, 7.0]) {
      addStripe(0.85, 8.5, px, threshZ, whitePaintMat);
    }
  }

  // Runway numbers "09" (near start) and "27" (near far end)
  const addRunwayNumber = (label, zPos, rotY) => {
    const tex = createRunwayNumberTexture(label);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(6.5, 6.5),
      new THREE.MeshLambertMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = rotY;
    mesh.position.set(0, floorY + 0.011, zPos);
    mesh.receiveShadow = true;
    mesh.updateMatrix();
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
  };
  addRunwayNumber('09', zStart + 18, 0);
  addRunwayNumber('27', zEnd - 18, Math.PI);

  // Dashed white runway centerline
  for (let z = zStart + 28; z <= zEnd - 30; z += 11) {
    addStripe(0.36, 5.8, 0, z, whitePaintMat);
  }

  // Touchdown aiming blocks
  for (const aimZ of [zStart + 44, zEnd - 44]) {
    for (const side of [-1, 1]) {
      addStripe(1.3, 9.5, side * 4.5, aimZ, whitePaintMat);
    }
  }

  // Yellow perimeter taxiway centerline (backstretch + both curves)
  addStripe(0.24, runwayLen, loopCx + loopRadius, zStart + runwayLen / 2, yellowPaintMat, 0.008);

  const flushStripes = (list, mat) => {
    if (!list.length) return;
    const inst = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, list.length);
    const mDummy = new THREE.Object3D();
    list.forEach(({ w, d, x, z, yOffset }, idx) => {
      mDummy.position.set(x, floorY + yOffset, z);
      mDummy.rotation.set(-Math.PI / 2, 0, 0);
      mDummy.scale.set(w, d, 1);
      mDummy.updateMatrix();
      inst.setMatrixAt(idx, mDummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.receiveShadow = true;
    inst.matrixAutoUpdate = false;
    scene.add(inst);
  };
  flushStripes(whiteStripes, whitePaintMat);
  flushStripes(yellowStripes, yellowPaintMat);

  const taxiCurveCenterGeo = (thetaStart, thetaLen) =>
    new THREE.RingGeometry(loopRadius - 0.13, loopRadius + 0.13, 56, 1, thetaStart, thetaLen);
  const bottomYellow = new THREE.Mesh(taxiCurveCenterGeo(0, Math.PI), yellowPaintMat);
  bottomYellow.rotation.x = -Math.PI / 2;
  bottomYellow.position.set(loopCx, floorY + 0.008, zStart);
  bottomYellow.updateMatrix();
  bottomYellow.matrixAutoUpdate = false;
  scene.add(bottomYellow);

  const topYellow = new THREE.Mesh(taxiCurveCenterGeo(Math.PI, Math.PI), yellowPaintMat);
  topYellow.rotation.x = -Math.PI / 2;
  topYellow.position.set(loopCx, floorY + 0.008, zEnd);
  topYellow.updateMatrix();
  topYellow.matrixAutoUpdate = false;
  scene.add(topYellow);

  // ── 4. Instanced Airfield Edge Lights (zero extra scene lights) ─
  const lightBaseGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.16, 8);
  const lightBulbGeo = new THREE.SphereGeometry(0.11, 8, 6);
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x222633, roughness: 0.6, metalness: 0.5 });

  const makeBulbMat = (hex, intensity = 2.4) =>
    new THREE.MeshStandardMaterial({
      color: hex,
      emissive: hex,
      emissiveIntensity: intensity,
      roughness: 0.2,
    });

  const positions = {
    blue: [],   // taxiway / apron edge lights
    white: [],  // runway edge lights
    amber: [],  // runway caution zone (last portion)
    green: [],  // runway entry threshold
    red: [],    // runway far end
  };

  // Apron edge lights
  for (let z = garageZ + 4; z <= zStart - 4; z += 7.5) {
    positions.blue.push([-apronHalfW - 0.35, z]);
    // Skip right edge inside the merge zone where bottom taxiway enters
    const dRight = Math.hypot(apronHalfW - loopCx, z - zStart);
    if (dRight > outerR + 0.8) positions.blue.push([apronHalfW + 0.35, z]);
  }

  // Runway edge lights
  for (let z = zStart + 4; z <= zEnd - 4; z += 10) {
    const bucket = z >= zEnd - 40 ? positions.amber : positions.white;
    bucket.push([-runwayHalfW - 0.4, z]);
    // Skip inner-right edge where top/bottom taxiway meets runway if inside taxiway curve
    if (z > zStart + 10 && z < zEnd - 10) {
      bucket.push([runwayHalfW + 0.4, z]);
    }
  }

  // Runway threshold green & end red wing markers (keep center clear to roll straight through)
  for (const x of [-8.8, -7.4, 7.4, 8.8]) {
    positions.green.push([x, zStart + 0.4]);
    positions.red.push([x, zEnd - 0.4]);
  }

  // Backstretch taxiway blue edge lights
  for (let z = zStart + 6; z <= zEnd - 6; z += 11) {
    positions.blue.push([loopCx + loopRadius - taxiHalfW - 0.35, z]);
    positions.blue.push([loopCx + loopRadius + taxiHalfW + 0.35, z]);
  }

  // Curved taxiway blue edge lights
  const addArcLights = (cz, thetaStart, thetaEnd) => {
    const steps = 16;
    for (let i = 1; i < steps; i++) {
      const th = thetaStart + ((thetaEnd - thetaStart) * i) / steps;
      const cos = Math.cos(th);
      const sin = Math.sin(th);
      // Inner edge
      positions.blue.push([loopCx + (innerR - 0.35) * cos, cz - (innerR - 0.35) * sin]);
      // Outer edge (skip merge opening near hangar apron)
      const ox = loopCx + (outerR + 0.35) * cos;
      const oz = cz - (outerR + 0.35) * sin;
      if (!(ox < apronHalfW + 0.6 && oz < zStart && oz > garageZ + 6)) {
        positions.blue.push([ox, oz]);
      }
    }
  };
  addArcLights(zStart, 0, Math.PI);
  addArcLights(zEnd, Math.PI, Math.PI * 2);

  const allLights = Object.entries(positions).flatMap(([type, pts]) => pts.map((p) => ({ type, p })));
  const baseInst = new THREE.InstancedMesh(lightBaseGeo, baseMat, allLights.length);
  const dummy = new THREE.Object3D();
  allLights.forEach(({ p: [lx, lz] }, idx) => {
    dummy.position.set(lx, floorY + 0.08, lz);
    dummy.updateMatrix();
    baseInst.setMatrixAt(idx, dummy.matrix);
  });
  baseInst.instanceMatrix.needsUpdate = true;
  baseInst.matrixAutoUpdate = false;
  scene.add(baseInst);

  const bulbSpecs = [
    ['blue', 0x38bdf8, 2.5],
    ['white', 0xf8fafc, 2.2],
    ['amber', 0xfbbf24, 2.4],
    ['green', 0x22c55e, 2.4],
    ['red', 0xef4444, 2.4],
  ];
  for (const [key, hex, intensity] of bulbSpecs) {
    const pts = positions[key];
    if (!pts.length) continue;
    const inst = new THREE.InstancedMesh(lightBulbGeo, makeBulbMat(hex, intensity), pts.length);
    pts.forEach(([lx, lz], idx) => {
      dummy.position.set(lx, floorY + 0.2, lz);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.matrixAutoUpdate = false;
    scene.add(inst);
  }

  // ── 5. Apron Floodlight Masts + Additive Ground Pools ───────
  const poolTex = createLightPoolTexture();
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const mastMat = new THREE.MeshStandardMaterial({ color: 0x2a3040, roughness: 0.6, metalness: 0.5 });
  const floodHeadMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0xbae6fd,
    emissiveIntensity: 2.2,
  });

  [
    { x: -13.5, z: 18, rotY: 0.65, poolX: -2, poolZ: 24 },
    { x: 13.5, z: 22, rotY: -0.65, poolX: 2, poolZ: 30 },
  ].forEach(({ x, z, rotY, poolX, poolZ }) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 9.5, 8), mastMat);
    pole.position.set(x, floorY + 4.75, z);
    scene.add(pole);

    const head = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.35, 0.45), floodHeadMat);
    head.position.set(x, floorY + 9.5, z);
    head.rotation.y = rotY;
    scene.add(head);

    const pool = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(poolX, floorY + 0.014, poolZ);
    scene.add(pool);
  });

  // ── 5b. Guardrails along Asphalt Road Edges ─────────────────
  const sampleLine = (x1, z1, x2, z2, step = 5.5) => {
    const n = Math.max(2, Math.ceil(Math.hypot(x2 - x1, z2 - z1) / step) + 1);
    const pts = [];
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      pts.push([x1 + (x2 - x1) * t, z1 + (z2 - z1) * t]);
    }
    return pts;
  };
  const sampleArc = (cx, cz, r, th0, th1, step = 5.5) => {
    const arcLen = Math.abs(th1 - th0) * r;
    const n = Math.max(3, Math.ceil(arcLen / step) + 1);
    const pts = [];
    for (let i = 0; i < n; i++) {
      const th = th0 + (th1 - th0) * (i / (n - 1));
      pts.push([cx + r * Math.cos(th), cz - r * Math.sin(th)]);
    }
    return pts;
  };

  const guardOffset = 0.85;
  const gInnerR = innerR - guardOffset;
  const gOuterR = outerR + guardOffset;
  const mergeMaxTheta = Math.acos((apronHalfW + 1.5 - loopCx) / gOuterR);

  buildGuardrails(
    scene,
    [
      // Left apron & main runway outer guardrail
      sampleLine(-apronHalfW - guardOffset, garageZ + 2.5, -apronHalfW - guardOffset, zStart - 1.5),
      sampleLine(-runwayHalfW - guardOffset, zStart + 1.5, -runwayHalfW - guardOffset, zEnd - 1.5),
      // Right apron short guardrail before merge opening
      sampleLine(apronHalfW + guardOffset, garageZ + 2.5, apronHalfW + guardOffset, 15.5),
      // Inner runway guardrail (clear of top/bottom taxiway junctions)
      sampleLine(runwayHalfW + guardOffset, zStart + 12, runwayHalfW + guardOffset, zEnd - 12),
      // Backstretch taxiway inner & outer guardrails
      sampleLine(loopCx + gInnerR, zStart, loopCx + gInnerR, zEnd),
      sampleLine(loopCx + gOuterR, zStart, loopCx + gOuterR, zEnd),
      // Top curve inner & outer guardrails
      sampleArc(loopCx, zEnd, gInnerR, Math.PI + 0.14, Math.PI * 2),
      sampleArc(loopCx, zEnd, gOuterR, Math.PI + 0.03, Math.PI * 2),
      // Bottom curve inner & outer guardrails (leaves apron merge open)
      sampleArc(loopCx, zStart, gInnerR, 0, Math.PI - 0.14),
      sampleArc(loopCx, zStart, gOuterR, 0, mergeMaxTheta),
    ],
    floorY
  );

  // ── 5c. Streetlights along Asphalt Road ─────────────────────
  const streetPoles = [];
  for (const z of [24, 46]) streetPoles.push({ x: -apronHalfW - 1.4, z, yaw: 0 });
  for (let z = zStart + 14; z <= zEnd - 14; z += 26) {
    streetPoles.push({ x: -runwayHalfW - 1.5, z, yaw: 0 });
  }
  for (let z = zStart + 14; z <= zEnd - 10; z += 30) {
    streetPoles.push({ x: loopCx + outerR + 1.5, z, yaw: Math.PI });
  }
  const lightR = outerR + 1.5;
  for (let i = 1; i <= 5; i++) {
    const th = Math.PI + (Math.PI * i) / 6;
    streetPoles.push({ x: loopCx + lightR * Math.cos(th), z: zEnd - lightR * Math.sin(th), yaw: Math.PI + th });
  }
  for (let i = 1; i <= 4; i++) {
    const th = (mergeMaxTheta - 0.15) * (i / 4.5);
    streetPoles.push({ x: loopCx + lightR * Math.cos(th), z: zStart - lightR * Math.sin(th), yaw: Math.PI + th });
  }
  buildStreetlights(scene, streetPoles, floorY, poolMat);

  // ── 6. Airfield Landmarks (Tower, Aux Hangars, Windsock) ────
  const tower = createControlTower(34, 118, floorY);
  scene.add(tower.group);

  const auxHangar1 = createAuxHangar(16, 20, 7.5, -24, 22, floorY, Math.PI / 2);
  scene.add(auxHangar1.group);

  const auxHangar2 = createAuxHangar(18, 22, 8, -26, 56, floorY, Math.PI / 2);
  scene.add(auxHangar2.group);

  const windsock = createWindsock(16, 46, floorY);
  scene.add(windsock.group);

  return {
    bounds: AERODROME,
    worldBounds: AERODROME.worldBounds,
    update(dt, elapsed) {
      tower.radarPivot.rotation.y += dt * 1.15;
      const pulse = 1.2 + 1.4 * Math.max(0, Math.sin(elapsed * 2.8));
      tower.beaconMat.emissiveIntensity = pulse;
      auxHangar1.beaconMat.emissiveIntensity = pulse;
      auxHangar2.beaconMat.emissiveIntensity = pulse;

      // Gentle breeze flutter on the windsock
      windsock.sockPivot.rotation.y = 0.25 + Math.sin(elapsed * 1.6) * 0.14;
      windsock.segments.forEach((seg, i) => {
        seg.position.y = -0.06 * i + Math.sin(elapsed * 5.2 - i * 0.8) * 0.025 * (i + 1);
      });
    },
  };
}
