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

/** Build an open-bay steel aircraft hangar facing the center tarmac apron. */
function createOpenBayHangar(width, depth, height, x, z, floorY, rotY, poolMat) {
  const group = new THREE.Group();
  group.position.set(x, floorY, z);
  group.rotation.y = rotY;

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x1c212d, roughness: 0.72, metalness: 0.42 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x333b4d, roughness: 0.5, metalness: 0.65 });
  const interiorFloorMat = new THREE.MeshStandardMaterial({ color: 0x2a303c, roughness: 0.62, metalness: 0.15 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0xbfe6ff,
    emissiveIntensity: 2.0,
    roughness: 0.25,
  });

  const wallH = height * 0.72;
  const wallT = 0.35;

  // Interior poured concrete bay slab
  const slab = new THREE.Mesh(new THREE.BoxGeometry(width - 0.2, 0.06, depth - 0.2), interiorFloorMat);
  slab.position.set(0, 0.03, 0);
  slab.receiveShadow = true;
  group.add(slab);

  // Back wall + left/right side walls (front left open to see inside from the track!)
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(width, wallH, wallT), wallMat);
  backWall.position.set(0, wallH / 2, -depth / 2 + wallT / 2);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  group.add(backWall);

  for (const side of [-1, 1]) {
    const sideWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, depth), wallMat);
    sideWall.position.set(side * (width / 2 - wallT / 2), wallH / 2, 0);
    sideWall.castShadow = true;
    sideWall.receiveShadow = true;
    group.add(sideWall);

    // Rolled-open sliding hangar door leaves tucked at the corners
    const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(width * 0.22, wallH * 0.92, 0.22), trimMat);
    doorLeaf.position.set(side * (width / 2 - width * 0.12), wallH * 0.46, depth / 2 + 0.14);
    group.add(doorLeaf);
  }

  // Barrel-vaulted corrugated hangar roof + open front header truss
  const roof = new THREE.Mesh(
    new THREE.CylinderGeometry(width / 2, width / 2, depth + 0.3, 18, 1, false, 0, Math.PI),
    trimMat
  );
  roof.rotation.z = Math.PI / 2;
  roof.rotation.y = Math.PI / 2;
  roof.scale.set(1, 1, 0.42);
  roof.position.y = wallH;
  roof.castShadow = true;
  group.add(roof);

  const headerBeam = new THREE.Mesh(new THREE.BoxGeometry(width, 0.9, 0.45), trimMat);
  headerBeam.position.set(0, wallH - 0.45, depth / 2 - 0.2);
  group.add(headerBeam);

  // Yellow-amber hangar clearance stripe on the front lintel
  const hazardBar = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.94, 0.14, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.9 })
  );
  hazardBar.position.set(0, wallH - 0.85, depth / 2 + 0.05);
  group.add(hazardBar);

  // Overhead bay light strips inside ceiling + soft apron light pool
  for (const lz of [-depth * 0.22, depth * 0.22]) {
    const lightStrip = new THREE.Mesh(new THREE.BoxGeometry(width * 0.65, 0.12, 0.35), glowMat);
    lightStrip.position.set(0, wallH + 0.4, lz);
    group.add(lightStrip);
  }
  if (poolMat) {
    const apronGlow = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.15, depth * 1.25), poolMat);
    apronGlow.rotation.x = -Math.PI / 2;
    apronGlow.position.set(0, 0.045, depth * 0.35);
    group.add(apronGlow);
  }

  // Rooftop obstruction beacon
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xff2222,
    emissive: 0xff2222,
    emissiveIntensity: 2.2,
  });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), beaconMat);
  beacon.position.set(0, wallH + width * 0.21 + 0.25, depth / 2 - 0.8);
  group.add(beacon);

  return { group, beaconMat };
}

/**
 * Procedural multi-part aircraft builder for hangar tarmac display props.
 * Styles: 'jet' (business/executive jet), 'airliner' (heavy twin-engine liner),
 *         'prop' (twin-turboprop cruiser), 'fighter' (swept-delta jet).
 */
function createAircraftProp({
  style = 'jet',
  x = 0,
  z = 0,
  floorY = 0,
  rotY = 0,
  scale = 1,
  primaryHex = 0xe8edf5,
  accentHex = 0x1d4ed8,
} = {}) {
  const group = new THREE.Group();
  group.position.set(x, floorY, z);
  group.rotation.y = rotY;
  group.scale.setScalar(scale);

  const hullMat = new THREE.MeshStandardMaterial({ color: primaryHex, roughness: 0.34, metalness: 0.48 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.38, metalness: 0.45 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x3f4756, roughness: 0.35, metalness: 0.78 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x12151c, roughness: 0.85, metalness: 0.1 });
  const cockpitMat = new THREE.MeshStandardMaterial({
    color: 0x16293d,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.45,
    roughness: 0.12,
    metalness: 0.6,
  });
  const strobeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xf8fafc,
    emissiveIntensity: 1.5,
  });

  const isHeavy = style === 'airliner';
  const isFighter = style === 'fighter';
  const isProp = style === 'prop';

  const fuseR = isFighter ? 0.56 : isHeavy ? 1.15 : isProp ? 0.72 : 0.78;
  const fuseLen = isFighter ? 8.2 : isHeavy ? 13.5 : isProp ? 8.8 : 10.2;
  const bodyY = isFighter ? 1.25 : isHeavy ? 2.15 : 1.55;

  // Main cylindrical fuselage along local Z (+Z nose, -Z tail)
  const fuse = new THREE.Mesh(new THREE.CylinderGeometry(fuseR * 0.92, fuseR, fuseLen, 16), hullMat);
  fuse.rotation.x = Math.PI / 2;
  fuse.position.y = bodyY;
  fuse.castShadow = true;
  fuse.receiveShadow = true;
  group.add(fuse);

  // Tapered radome nose cone
  const noseLen = isFighter ? 3.2 : fuseR * 2.7;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(fuseR * 0.92, noseLen, 16), hullMat);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, bodyY - (isFighter ? 0.04 : 0.08), fuseLen / 2 + noseLen / 2 - 0.05);
  nose.castShadow = true;
  group.add(nose);

  // Tapered tail cone
  const tailConeLen = fuseR * 3.1;
  const tailCone = new THREE.Mesh(new THREE.ConeGeometry(fuseR * 0.98, tailConeLen, 16), hullMat);
  tailCone.rotation.x = -Math.PI / 2;
  tailCone.position.set(0, bodyY + 0.14, -fuseLen / 2 - tailConeLen / 2 + 0.15);
  group.add(tailCone);

  // Livery cheatline stripe along fuselage flanks
  if (!isFighter) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(fuseR * 2.04, 0.16, fuseLen * 0.88), accentMat);
    stripe.position.set(0, bodyY - 0.04, 0);
    group.add(stripe);
  }

  // Cockpit canopy / windshield visor
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(fuseR * (isFighter ? 0.72 : 0.78), 14, 10),
    cockpitMat
  );
  canopy.scale.set(0.85, 0.65, isFighter ? 2.4 : 1.6);
  canopy.position.set(0, bodyY + fuseR * 0.62, fuseLen * 0.36);
  group.add(canopy);

  // Cabin window lights for executive / airliner craft
  if (style === 'jet' || style === 'airliner') {
    const winCount = isHeavy ? 8 : 5;
    for (let i = 0; i < winCount; i++) {
      const wz = -fuseLen * 0.28 + (i / (winCount - 1)) * fuseLen * 0.56;
      for (const side of [-1, 1]) {
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.24), cockpitMat);
        win.position.set(side * (fuseR * 0.97), bodyY + 0.18, wz);
        group.add(win);
      }
    }
  }

  // Main swept wings (with dihedrals)
  const wingSpan = isFighter ? 9.4 : isHeavy ? 18.2 : isProp ? 13.8 : 13.4;
  const halfSpan = wingSpan / 2;
  const rootChord = isFighter ? 4.4 : isHeavy ? 3.2 : 2.1;
  const sweep = isFighter ? -2.4 : isProp ? -0.35 : -1.55;
  const wingY = isProp ? bodyY + fuseR * 0.55 : bodyY - fuseR * 0.35;

  for (const side of [-1, 1]) {
    const wingPivot = new THREE.Group();
    wingPivot.position.set(side * (fuseR * 0.45), wingY, isFighter ? -0.4 : 0.3);
    const wingPanel = new THREE.Mesh(new THREE.BoxGeometry(halfSpan, 0.16, rootChord), hullMat);
    wingPanel.position.set(side * (halfSpan * 0.48), 0.1, sweep * 0.45);
    wingPanel.rotation.y = side * (isFighter ? -0.58 : isProp ? -0.08 : -0.34);
    wingPanel.castShadow = true;
    wingPanel.receiveShadow = true;
    wingPivot.add(wingPanel);

    // Wingtip accent / winglets + Red (port, +X? Wait: nose +Z -> pilot left = +X) / Green (starboard -X) nav lights
    const tipX = side * (halfSpan * 0.94);
    const tipZ = sweep * 0.92;
    if (!isFighter) {
      const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.95, 0.65), accentMat);
      winglet.position.set(tipX, 0.52, tipZ);
      winglet.rotation.z = -side * 0.22;
      wingPivot.add(winglet);
    }
    const navHex = side > 0 ? 0xff2a2a : 0x22c55e;
    const navBulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 6, 6),
      new THREE.MeshStandardMaterial({ color: navHex, emissive: navHex, emissiveIntensity: 2.6 })
    );
    navBulb.position.set(tipX, 0.16, tipZ);
    wingPivot.add(navBulb);
    group.add(wingPivot);
  }

  // Vertical tail fin + horizontal stabilizers
  const finH = isFighter ? 2.1 : isHeavy ? 3.5 : 2.35;
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.14, finH, isHeavy ? 2.6 : 1.7), accentMat);
  fin.position.set(0, bodyY + finH * 0.52 + 0.1, -fuseLen / 2 - 0.6);
  fin.rotation.x = -0.38;
  fin.castShadow = true;
  group.add(fin);

  const tailPlaneSpan = wingSpan * 0.36;
  const hStab = new THREE.Mesh(new THREE.BoxGeometry(tailPlaneSpan, 0.12, 1.15), hullMat);
  hStab.position.set(0, style === 'jet' ? bodyY + finH * 0.9 : bodyY + 0.22, -fuseLen / 2 - 0.85);
  group.add(hStab);

  // Engines (rear-mounted jet pods, underwing turbofans, or twin wing-mounted propellers)
  const props = [];
  if (isProp) {
    for (const side of [-1, 1]) {
      const nac = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 1.85, 10), metalMat);
      nac.rotation.x = Math.PI / 2;
      nac.position.set(side * 2.55, wingY + 0.08, 0.95);
      group.add(nac);

      const spinner = new THREE.Group();
      spinner.position.set(side * 2.55, wingY + 0.08, 1.95);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.42, 10), accentMat);
      cone.rotation.x = Math.PI / 2;
      spinner.add(cone);
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.45, 0.04), darkMat);
        blade.rotation.z = (b * Math.PI * 2) / 3;
        spinner.add(blade);
      }
      group.add(spinner);
      props.push(spinner);
    }
  } else {
    const enginePods = style === 'jet'
      ? [
          { x: -fuseR * 1.38, y: bodyY + 0.32, z: -fuseLen * 0.34, r: 0.42, l: 2.3 },
          { x: fuseR * 1.38, y: bodyY + 0.32, z: -fuseLen * 0.34, r: 0.42, l: 2.3 },
        ]
      : isHeavy
        ? [
            { x: -3.25, y: wingY - 0.65, z: 0.65, r: 0.68, l: 2.7 },
            { x: 3.25, y: wingY - 0.65, z: 0.65, r: 0.68, l: 2.7 },
          ]
        : [
            { x: -0.34, y: bodyY - 0.04, z: -fuseLen * 0.46, r: 0.32, l: 1.4 },
            { x: 0.34, y: bodyY - 0.04, z: -fuseLen * 0.46, r: 0.32, l: 1.4 },
          ];
    for (const ep of enginePods) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(ep.r, ep.r * 0.88, ep.l, 12), metalMat);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(ep.x, ep.y, ep.z);
      pod.castShadow = true;
      group.add(pod);
      const glow = new THREE.Mesh(
        new THREE.CircleGeometry(ep.r * 0.7, 12),
        new THREE.MeshBasicMaterial({ color: isFighter ? 0x38bdf8 : 0x475569 })
      );
      glow.rotation.y = Math.PI;
      glow.position.set(ep.x, ep.y, ep.z - ep.l / 2 - 0.01);
      group.add(glow);
    }
  }

  // Tricycle landing gear struts + rubber tires
  const gearPts = [
    [0, fuseLen * 0.36],
    [-fuseR * 1.45, -0.35],
    [fuseR * 1.45, -0.35],
  ];
  const tireR = isHeavy ? 0.36 : 0.24;
  for (const [gx, gz] of gearPts) {
    const strutH = bodyY - fuseR * 0.65 - tireR;
    if (strutH > 0.1) {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, strutH, 6), metalMat);
      strut.position.set(gx, tireR + strutH / 2, gz);
      group.add(strut);
    }
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(tireR, tireR, 0.22, 12), darkMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(gx, tireR, gz);
    group.add(wheel);
  }

  // Tail anti-collision strobe
  const tailStrobe = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), strobeMat);
  tailStrobe.position.set(0, bodyY + finH + 0.18, -fuseLen / 2 - 0.95);
  group.add(tailStrobe);

  return { group, props, strobeMat };
}

/** Build a twin-turbine utility/rescue helicopter parked on an apron pad. */
function createHelicopterProp({ x = 0, z = 0, floorY = 0, rotY = 0, primaryHex = 0xf1f5f9, accentHex = 0xef4444 } = {}) {
  const group = new THREE.Group();
  group.position.set(x, floorY, z);
  group.rotation.y = rotY;

  const bodyMat = new THREE.MeshStandardMaterial({ color: primaryHex, roughness: 0.35, metalness: 0.45 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.4, metalness: 0.4 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.72 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x11151c, roughness: 0.8 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f2b3d,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.5,
    roughness: 0.12,
    metalness: 0.55,
  });

  // Cabin + nose glass bubble
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.55, 3.8), bodyMat);
  cabin.position.set(0, 1.25, 0.35);
  cabin.castShadow = true;
  group.add(cabin);

  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.92, 12, 10), glassMat);
  canopy.scale.set(0.92, 0.82, 1.25);
  canopy.position.set(0, 1.25, 2.15);
  group.add(canopy);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.25, 3.6), accentMat);
  stripe.position.set(0, 1.15, 0.3);
  group.add(stripe);

  // Tail boom + fin + tail rotor
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.36, 4.4, 8), bodyMat);
  boom.rotation.x = Math.PI / 2;
  boom.position.set(0, 1.45, -3.55);
  group.add(boom);

  const vFin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.35, 0.85), accentMat);
  vFin.position.set(0, 2.05, -5.6);
  vFin.rotation.x = -0.35;
  group.add(vFin);

  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.22, 2.1, -5.7);
  for (let i = 0; i < 2; i++) {
    const tb = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.15, 0.12), darkMat);
    tb.rotation.x = (i * Math.PI) / 2;
    tailRotor.add(tb);
  }
  group.add(tailRotor);

  // Twin tubular landing skids
  for (const sx of [-0.92, 0.92]) {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.2, 6), steelMat);
    skid.rotation.x = Math.PI / 2;
    skid.position.set(sx, 0.08, 0.5);
    group.add(skid);
    for (const sz of [-0.65, 1.45]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.65, 6), steelMat);
      leg.position.set(sx * 0.82, 0.35, sz);
      leg.rotation.z = Math.sign(sx) * -0.25;
      group.add(leg);
    }
  }

  // Overhead turbine cowling + spinning 4-blade main rotor
  const cowling = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.55, 2.4), steelMat);
  cowling.position.set(0, 2.25, 0.1);
  group.add(cowling);

  const rotorPivot = new THREE.Group();
  rotorPivot.position.set(0, 2.7, 0.25);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.4, 8), steelMat);
  mast.position.y = -0.15;
  rotorPivot.add(mast);
  for (let b = 0; b < 4; b++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 5.4), darkMat);
    blade.rotation.y = (b * Math.PI) / 2;
    blade.position.y = 0.04;
    rotorPivot.add(blade);
  }
  group.add(rotorPivot);

  return { group, rotorPivot, tailRotor };
}

/** Build center-track aviation ground support equipment, full oval infield paving, & zero-gap sector props. */
function createSupportPropsGroup(floorY, poolMat) {
  const gse = new THREE.Group();
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.45, metalness: 0.35 });
  const redTruckMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42, metalness: 0.35 });
  const tankerMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4, metalness: 0.55 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.65 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.55 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x161922, roughness: 0.85, metalness: 0.15 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.92, metalness: 0.05 });

  // Full stadium-shaped infield concrete/tarmac deck (covers 100% of track center interior inside r <= 43.2m)
  const apronMat = new THREE.MeshStandardMaterial({ color: 0x1c212b, roughness: 0.86, metalness: 0.08 });
  const centerSlab = new THREE.Mesh(new THREE.BoxGeometry(86, 0.04, 190), apronMat);
  centerSlab.position.set(55, floorY + 0.02, 155);
  centerSlab.receiveShadow = true;
  gse.add(centerSlab);

  for (const capZ of [60, 250]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(43, 43, 0.04, 44), apronMat);
    cap.position.set(55, floorY + 0.02, capZ);
    cap.receiveShadow = true;
    gse.add(cap);
  }

  // Painted compound perimeter shoulder border + north-south central service lane (connects south -> north bays)
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  const whiteLineMat = new THREE.MeshBasicMaterial({ color: 0xcbd5e1 });

  const serviceSpine = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.008, 242), darkMat);
  serviceSpine.position.set(43.5, floorY + 0.044, 155);
  gse.add(serviceSpine);

  for (const laneEdge of [41.5, 45.5]) {
    const edgeStripe = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 240), lineMat);
    edgeStripe.rotation.x = -Math.PI / 2;
    edgeStripe.position.set(laneEdge, floorY + 0.05, 155);
    gse.add(edgeStripe);
  }

  // Cross taxi markings & stand lead-ins + evenly distributed apron light pools
  [
    { x: 52, z: 102, rotY: -0.65, len: 13 },
    { x: 59, z: 152, rotY: -1.9, len: 16 },
    { x: 52, z: 204, rotY: -0.35, len: 12 },
    { x: 55, z: 248, rotY: 0, len: 18 },
    { x: 31, z: 174, rotY: 0, len: 11 },
    { x: 30, z: 206, rotY: 0, len: 11 },
  ].forEach(({ x, z, rotY, len }) => {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.26, len), lineMat);
    line.rotation.x = -Math.PI / 2;
    line.rotation.z = rotY;
    line.position.set(x, floorY + 0.051, z);
    gse.add(line);
  });

  if (poolMat) {
    const poolCoords = [
      [45, 48], [67, 48], [32, 65], [68, 68],
      [27, 98], [54, 102], [84, 102],
      [27, 142], [59, 152], [86, 152],
      [34, 174], [28, 205], [53, 204], [85, 206],
      [55, 250], [55, 276],
    ];
    for (const [px, pz] of poolCoords) {
      const spot = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), poolMat);
      spot.rotation.x = -Math.PI / 2;
      spot.position.set(px, floorY + 0.052, pz);
      gse.add(spot);
    }
  }

  // ── A. SOUTH INFIELD SECTOR (z = 24..82): Twin Helipads + Fuel Farm + ARFF Fire Station ──
  const greenLedMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 2.2 });
  for (const [hx, hz] of [[45, 48], [67, 48]]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(6.8, 7.25, 32), lineMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(hx, floorY + 0.05, hz);
    gse.add(ring);
    // Painted "H"
    for (const dx of [-1.4, 1.4]) {
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 3.6), whiteLineMat);
      bar.rotation.x = -Math.PI / 2;
      bar.position.set(hx + dx, floorY + 0.051, hz);
      gse.add(bar);
    }
    const cross = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.55), whiteLineMat);
    cross.rotation.x = -Math.PI / 2;
    cross.position.set(hx, floorY + 0.051, hz);
    gse.add(cross);

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 6), greenLedMat);
      bulb.position.set(hx + Math.cos(a) * 7.5, floorY + 0.12, hz + Math.sin(a) * 7.5);
      gse.add(bulb);
    }
  }

  // Jet-A1 Fuel Farm (4 horizontal cylindrical tanks on concrete saddles at (30, 65))
  const fuelPad = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.25, 11), steelMat);
  fuelPad.position.set(30, floorY + 0.15, 65);
  gse.add(fuelPad);
  for (let i = 0; i < 4; i++) {
    const tz = 61 + i * 2.65;
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 7.8, 14), tankerMat);
    tank.rotation.z = Math.PI / 2;
    tank.position.set(30, floorY + 1.35, tz);
    tank.castShadow = true;
    gse.add(tank);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.97, 0.97, 0.35, 14), yellowMat);
    band.rotation.z = Math.PI / 2;
    band.position.set(30, floorY + 1.35, tz);
    gse.add(band);
  }

  // ARFF Fire Station & Parked Red Fire Rescue Truck at (70, 68)
  const fireBay = new THREE.Mesh(new THREE.BoxGeometry(10.5, 4.4, 9.5), steelMat);
  fireBay.position.set(74, floorY + 2.2, 68);
  fireBay.castShadow = true;
  gse.add(fireBay);
  const fireStripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.35, 9.6),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.9 })
  );
  fireStripe.position.set(68.7, floorY + 3.6, 68);
  gse.add(fireStripe);

  const fireTruck = new THREE.Group();
  fireTruck.position.set(65, floorY + 0.04, 68);
  fireTruck.rotation.y = -1.35;
  const ftBody = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.85, 6.8), redTruckMat);
  ftBody.position.y = 1.35;
  ftBody.castShadow = true;
  fireTruck.add(ftBody);
  const ftBeacon = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 0.22, 0.45),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 2.2 })
  );
  ftBeacon.position.set(0, 2.38, 2.4);
  fireTruck.add(ftBeacon);
  for (const [wx, wz] of [[-1.1, 2.1], [1.1, 2.1], [-1.1, -0.5], [1.1, -0.5], [-1.1, -2.3], [1.1, -2.3]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.3, 10), tireMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(wx, 0.45, wz);
    fireTruck.add(w);
  }
  gse.add(fireTruck);

  // South Solar Array Canopy & Transformer Bank at (55, 29)
  const solarMat = new THREE.MeshStandardMaterial({ color: 0x0f2547, roughness: 0.22, metalness: 0.72 });
  for (let i = -2; i <= 2; i++) {
    const sx = 55 + i * 5.2;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 2.1, 6), steelMat);
    post.position.set(sx, floorY + 1.05, 29);
    gse.add(post);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.1, 5.2), solarMat);
    panel.position.set(sx, floorY + 2.15, 29);
    panel.rotation.x = 0.26;
    gse.add(panel);
  }

  // ── B. WEST RUNWAY SHOULDER OPS LINE (x = 20..38, z = 82..238) ──
  // Terminal Operations Bldg + Geodesic Radome at (24, 96)
  const opsBldg = new THREE.Mesh(new THREE.BoxGeometry(8.5, 4.2, 16), trimMat);
  opsBldg.position.set(24, floorY + 2.1, 95);
  opsBldg.castShadow = true;
  gse.add(opsBldg);
  const opsWin = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 1.35, 13.5),
    new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x38bdf8, emissiveIntensity: 0.85 })
  );
  opsWin.position.set(28.3, floorY + 2.75, 95);
  gse.add(opsWin);

  const radome = new THREE.Mesh(new THREE.SphereGeometry(2.85, 14, 10), tankerMat);
  radome.position.set(24, floorY + 5.8, 91);
  gse.add(radome);

  // Covered Canopy Aircraft Shelter at (25, 142) housing twin utility vans + canopy strip lights
  const canopyRoof = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.28, 22), trimMat);
  canopyRoof.position.set(25, floorY + 4.8, 142);
  canopyRoof.castShadow = true;
  gse.add(canopyRoof);
  for (const cx of [20, 30]) {
    for (const cz of [132, 142, 152]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 4.8, 8), steelMat);
      col.position.set(cx, floorY + 2.4, cz);
      gse.add(col);
    }
  }
  const shelterGlow = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 0.1, 18),
    new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: 0xbae6fd, emissiveIntensity: 1.8 })
  );
  shelterGlow.position.set(25, floorY + 4.62, 142);
  gse.add(shelterGlow);

  // Blast deflector ramps behind alert fighter pads + West Weather Array at (27, 232)
  for (const [bx, bz] of [[37, 181], [28, 213]]) {
    const blast = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.85, 1.6), steelMat);
    blast.position.set(bx, floorY + 0.95, bz);
    blast.rotation.x = 0.45;
    blast.castShadow = true;
    gse.add(blast);
  }
  const wxMast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 8.5, 8), steelMat);
  wxMast.position.set(28, floorY + 4.25, 233);
  gse.add(wxMast);
  const wxDish = new THREE.Mesh(new THREE.SphereGeometry(1.1, 10, 8), tankerMat);
  wxDish.position.set(28, floorY + 8.6, 233);
  gse.add(wxDish);

  // ── C. CENTRAL APRON SUPPORT VEHICLES & EQUIPMENT ──
  // 1. Yellow Aircraft Pushback Tug at (48, 143)
  const tug = new THREE.Group();
  tug.position.set(48, floorY + 0.04, 143);
  tug.rotation.y = -1.2;
  const tugBody = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.72, 3.4), yellowMat);
  tugBody.position.y = 0.52;
  tugBody.castShadow = true;
  tug.add(tugBody);
  const tugCab = new THREE.Mesh(
    new THREE.BoxGeometry(1.45, 0.75, 1.35),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.5 })
  );
  tugCab.position.set(0, 1.15, 0.35);
  tug.add(tugCab);
  for (const [wx, wz] of [[-0.85, 1.05], [0.85, 1.05], [-0.85, -1.05], [0.85, -1.05]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.25, 10), tireMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(wx, 0.32, wz);
    tug.add(w);
  }
  gse.add(tug);

  // 2. JET-A1 Fuel Bowser Trucks (Central + North Cargo)
  for (const [tx, tz, tryYaw] of [[44, 162, 0.42], [43, 244, -0.35]]) {
    const truck = new THREE.Group();
    truck.position.set(tx, floorY + 0.04, tz);
    truck.rotation.y = tryYaw;
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.45, 5.4), steelMat);
    chassis.position.y = 0.55;
    truck.add(chassis);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 3.6, 14), tankerMat);
    tank.rotation.x = Math.PI / 2;
    tank.position.set(0, 1.45, -0.75);
    tank.castShadow = true;
    truck.add(tank);
    const truckCab = new THREE.Mesh(new THREE.BoxGeometry(1.95, 1.35, 1.45), yellowMat);
    truckCab.position.set(0, 1.25, 1.85);
    truck.add(truckCab);
    for (const [wx, wz] of [[-1.02, 1.8], [1.02, 1.8], [-1.02, -0.5], [1.02, -0.5], [-1.02, -1.9], [1.02, -1.9]]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.28, 10), tireMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, 0.4, wz);
      truck.add(w);
    }
    gse.add(truck);
  }

  // 3. Mobile Boarding Stairs + Cargo Loader Platform
  const stairs = new THREE.Group();
  stairs.position.set(55.5, floorY + 0.04, 146.5);
  stairs.rotation.y = -0.55;
  const stairCart = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.3, 3.1), steelMat);
  stairCart.position.y = 0.35;
  stairs.add(stairCart);
  const ramp = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.22, 3.3), yellowMat);
  ramp.position.set(0, 1.35, 0.2);
  ramp.rotation.x = -0.55;
  stairs.add(ramp);
  gse.add(stairs);

  // ── D. EAST LOGISTICS YARD & NORTH CARGO RAMP (zero gaps behind hangars & up to z = 285) ──
  const containerMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.48, metalness: 0.58 });
  const crates = [
    // East service yard along backstretch (x = 85..92, z = 82..230)
    [87, 84, 0.05, 2.5, 2.4, 5.8], [91, 90, 0.08, 2.5, 2.4, 5.8],
    [86, 114, -0.04, 2.5, 2.4, 5.8], [90, 122, 0.12, 2.5, 2.4, 5.8],
    [88, 142, 0.02, 2.5, 2.4, 5.8], [88, 152, -0.02, 2.5, 2.4, 5.8],
    [87, 174, 0.1, 2.5, 2.4, 5.8], [91, 182, 0.0, 2.5, 2.4, 5.8],
    [87, 206, -0.08, 2.5, 2.4, 5.8], [86, 224, 0.22, 2.4, 2.4, 4.6],
    // North semicircle cargo staging pallets
    [68, 245, 0.15, 2.2, 1.7, 2.2], [71, 248, -0.1, 2.2, 1.7, 2.2],
    [69, 253, 0.28, 2.2, 1.7, 2.2], [41, 258, -0.2, 2.2, 1.7, 2.2],
    // South & mid-ramp LD3 staging
    [72, 178, 0.15, 1.9, 1.65, 1.65], [74.4, 179.5, -0.1, 1.9, 1.65, 1.65],
    [73.2, 182.2, 0.3, 1.9, 1.65, 1.65],
  ];
  const crateGeo = new THREE.BoxGeometry(1, 1, 1);
  const crateInst = new THREE.InstancedMesh(crateGeo, containerMat, crates.length);
  const dummy = new THREE.Object3D();
  crates.forEach(([cx, cz, ry, sx, sy, sz], idx) => {
    dummy.position.set(cx, floorY + 0.04 + sy * 0.5, cz);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    crateInst.setMatrixAt(idx, dummy.matrix);
  });
  crateInst.instanceMatrix.needsUpdate = true;
  crateInst.castShadow = true;
  gse.add(crateInst);

  // North Turnaround Airport Surveillance Radar (ASR) Lattice Tower at (55, 279)
  const asrMast = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.15, 10.5, 6), steelMat);
  asrMast.position.set(55, floorY + 5.25, 279);
  gse.add(asrMast);
  const asrSpinPivot = new THREE.Group();
  asrSpinPivot.position.set(55, floorY + 11.1, 279);
  const asrDish = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.35, 0.55), yellowMat);
  asrSpinPivot.add(asrDish);
  gse.add(asrSpinPivot);

  // Instanced safety cones marking active bays across all zones
  const coneMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xea580c,
    emissiveIntensity: 0.45,
    roughness: 0.55,
  });
  const conePts = [
    [38, 42], [52, 42], [60, 42], [74, 42],
    [45, 97], [60, 96], [48, 111],
    [51, 160], [67, 166], [71, 142],
    [44, 192], [58, 204], [32, 168], [41, 178],
    [25, 198], [33, 212], [47, 240], [63, 240], [49, 265], [61, 265],
  ];
  const coneInst = new THREE.InstancedMesh(new THREE.ConeGeometry(0.24, 0.68, 8), coneMat, conePts.length);
  conePts.forEach(([px, pz], idx) => {
    dummy.position.set(px, floorY + 0.38, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    coneInst.setMatrixAt(idx, dummy.matrix);
  });
  coneInst.instanceMatrix.needsUpdate = true;
  gse.add(coneInst);

  return { group: gse, asrSpinPivot };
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

  // ── 7. Full-Infield Hangar Compound, Airplanes & Zero-Gap Props ──
  const centerProps = createSupportPropsGroup(floorY, poolMat);
  scene.add(centerProps.group);

  const centerJetHangar = createOpenBayHangar(18, 17, 8.2, 70, 98, floorY, -Math.PI / 2, poolMat);
  scene.add(centerJetHangar.group);

  const centerMainHangar = createOpenBayHangar(24, 22, 10.5, 71, 152, floorY, -Math.PI / 2, poolMat);
  scene.add(centerMainHangar.group);

  const centerNorthHangar = createOpenBayHangar(20, 18, 8.8, 71, 206, floorY, -Math.PI / 2, poolMat);
  scene.add(centerNorthHangar.group);

  // Parked aircraft & helicopters filling every zone of the track center
  const southHeli = createHelicopterProp({
    x: 45,
    z: 48,
    floorY: floorY + 0.04,
    rotY: -0.75,
    primaryHex: 0xf8fafc,
    accentHex: 0xef4444,
  });
  scene.add(southHeli.group);

  const canopyPlane = createAircraftProp({
    style: 'jet',
    x: 26,
    z: 142,
    floorY: floorY + 0.04,
    rotY: 0,
    scale: 0.72,
    primaryHex: 0xe2e8f0,
    accentHex: 0x10b981,
  });
  scene.add(canopyPlane.group);

  const bizJet = createAircraftProp({
    style: 'jet',
    x: 54,
    z: 101,
    floorY: floorY + 0.04,
    rotY: -1.15,
    scale: 1.05,
    primaryHex: 0xf1f5f9,
    accentHex: 0x0284c7,
  });
  scene.add(bizJet.group);

  const mainLiner = createAircraftProp({
    style: 'airliner',
    x: 59,
    z: 152,
    floorY: floorY + 0.04,
    rotY: -1.55,
    scale: 1.02,
    primaryHex: 0xe2e8f0,
    accentHex: 0x6c63ff,
  });
  scene.add(mainLiner.group);

  const propCruiser = createAircraftProp({
    style: 'prop',
    x: 53,
    z: 204,
    floorY: floorY + 0.04,
    rotY: -1.25,
    scale: 0.96,
    primaryHex: 0xf8fafc,
    accentHex: 0xf59e0b,
  });
  scene.add(propCruiser.group);

  const northCargo = createAircraftProp({
    style: 'prop',
    x: 55,
    z: 252,
    floorY: floorY + 0.04,
    rotY: Math.PI,
    scale: 1.38,
    primaryHex: 0xcbd5e1,
    accentHex: 0x0ea5e9,
  });
  scene.add(northCargo.group);

  const alertFighter = createAircraftProp({
    style: 'fighter',
    x: 34,
    z: 173,
    floorY: floorY + 0.04,
    rotY: Math.PI * 0.92,
    scale: 1.05,
    primaryHex: 0x475569,
    accentHex: 0xef4444,
  });
  scene.add(alertFighter.group);

  const alertFighter2 = createAircraftProp({
    style: 'fighter',
    x: 28,
    z: 205,
    floorY: floorY + 0.04,
    rotY: Math.PI * 0.96,
    scale: 1.02,
    primaryHex: 0x334155,
    accentHex: 0xf97316,
  });
  scene.add(alertFighter2.group);

  // Overhead patrolling aircraft circling high above the airfield
  const skyPlane = createAircraftProp({
    style: 'jet',
    x: 55,
    z: 150,
    floorY: floorY + 42,
    rotY: 0,
    scale: 1.25,
    primaryHex: 0xe2e8f0,
    accentHex: 0x38bdf8,
  });
  scene.add(skyPlane.group);

  return {
    bounds: AERODROME,
    worldBounds: AERODROME.worldBounds,
    update(dt, elapsed) {
      tower.radarPivot.rotation.y += dt * 1.15;
      centerProps.asrSpinPivot.rotation.y -= dt * 0.95;
      const pulse = 1.2 + 1.4 * Math.max(0, Math.sin(elapsed * 2.8));
      tower.beaconMat.emissiveIntensity = pulse;
      auxHangar1.beaconMat.emissiveIntensity = pulse;
      auxHangar2.beaconMat.emissiveIntensity = pulse;
      centerMainHangar.beaconMat.emissiveIntensity = pulse;
      centerJetHangar.beaconMat.emissiveIntensity = pulse;
      centerNorthHangar.beaconMat.emissiveIntensity = pulse;

      // Idling helicopter rotor + prop blades + strobe pulses
      southHeli.rotorPivot.rotation.y += dt * 4.4;
      southHeli.tailRotor.rotation.x += dt * 11.0;

      const strobePulse = (elapsed % 1.4) < 0.14 ? 4.5 : 0.4;
      [bizJet, mainLiner, propCruiser, northCargo, canopyPlane, alertFighter, alertFighter2, skyPlane].forEach((a) => {
        a.strobeMat.emissiveIntensity = strobePulse;
      });
      propCruiser.props.forEach((p) => { p.rotation.z += dt * 5.2; });
      northCargo.props.forEach((p) => { p.rotation.z += dt * 3.8; });

      // Wide gentle holding pattern overhead
      const orbitA = elapsed * 0.14;
      const orbitRx = 92;
      const orbitRz = 135;
      const px = loopCx + Math.cos(orbitA) * orbitRx;
      const pz = (zStart + zEnd) * 0.5 + Math.sin(orbitA) * orbitRz;
      const vx = -Math.sin(orbitA) * orbitRx;
      const vz = Math.cos(orbitA) * orbitRz;
      skyPlane.group.position.set(px, floorY + 42 + Math.sin(elapsed * 0.6) * 2.5, pz);
      skyPlane.group.rotation.y = Math.atan2(vx, vz);
      skyPlane.group.rotation.z = -0.22; // gentle bank into the turn

      // Gentle breeze flutter on the windsock
      windsock.sockPivot.rotation.y = 0.25 + Math.sin(elapsed * 1.6) * 0.14;
      windsock.segments.forEach((seg, i) => {
        seg.position.y = -0.06 * i + Math.sin(elapsed * 5.2 - i * 0.8) * 0.025 * (i + 1);
      });
    },
  };
}
