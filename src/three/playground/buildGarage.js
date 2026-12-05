import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector';
import { disposeObject } from './disposeObject';
import { parseCarSignLines } from './partStorage';

/* ── Room dimensions (shared with physics + camera) ─────────── */
export const GARAGE = {
  width: 18,   // x
  depth: 22,   // z
  height: 7,   // y
  floorY: -0.5,
  doorHalfW: 7.6,
  doorHeight: 5.4,
};

/* ─────────────────────────────────────────────────────────────
   Builds the garage environment (walls, floor, ceiling, props)
   — all procedural Three.js geometry.

   Returns handles other systems animate or collide with. GPU
   resources are freed by disposing the whole scene graph.
   ───────────────────────────────────────────────────────────── */
export default function buildGarage(scene) {
  const assets = [];
  let disposed = false;

  // ── Dimensions ──────────────────────────────────────────────
  const W = GARAGE.width;
  const D = GARAGE.depth;
  const H = GARAGE.height;
  const floorY = GARAGE.floorY;

  // ── Materials ───────────────────────────────────────────────
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x14141e,
    roughness: 0.95,
    metalness: 0.02,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x6c63ff,
    emissive: 0x6c63ff,
    emissiveIntensity: 0.8,
    roughness: 0.4,
    metalness: 0.6,
  });

  const warmAccentMat = new THREE.MeshStandardMaterial({
    color: 0xff6b35,
    emissive: 0xff6b35,
    emissiveIntensity: 0.6,
    roughness: 0.4,
    metalness: 0.6,
  });

  // ── Floor (reflective) ─────────────────────────────────────
  const floorGeo = new THREE.PlaneGeometry(W, D);
  const reflector = new Reflector(floorGeo, {
    clipBias: 0.003,
    textureWidth: 256,
    textureHeight: 256,
    color: 0x111118,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.y = floorY;
  scene.add(reflector);
  assets.push(reflector);

  // ── Shadow-catching ground plane ───────────────────────────
  // Reflector can't receive standard shadows, so this transparent
  // ShadowMaterial plane sits just above it to catch realistic
  // contact shadows from the car and props.
  const shadowPlaneGeo = new THREE.PlaneGeometry(W, D);
  const shadowPlaneMat = new THREE.ShadowMaterial({
    opacity: 0.55,
    color: 0x000000,
  });
  const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = floorY + 0.002;
  shadowPlane.receiveShadow = true;
  scene.add(shadowPlane);
  assets.push(shadowPlane);

  // Slightly-above overlay for epoxy-sheen look
  const overlayGeo = new THREE.PlaneGeometry(W, D);
  const overlayMat = new THREE.MeshStandardMaterial({
    color: 0x0f0f18,
    roughness: 0.35,
    metalness: 0.15,
    transparent: true,
    opacity: 0.55,
  });
  const overlay = new THREE.Mesh(overlayGeo, overlayMat);
  overlay.rotation.x = -Math.PI / 2;
  overlay.position.y = floorY + 0.007;
  overlay.receiveShadow = true;
  scene.add(overlay);
  assets.push(overlay);

  // ── Floor grid lines (epoxy markings) ──────────────────────
  const gridLineMat = new THREE.MeshStandardMaterial({
    color: 0x6c63ff,
    emissive: 0x6c63ff,
    emissiveIntensity: 0.25,
    transparent: true,
    opacity: 0.12,
  });
  // Two parking-bay side lines
  for (const xPos of [-2.8, 2.8]) {
    const lineGeo = new THREE.PlaneGeometry(0.08, D * 0.6);
    const line = new THREE.Mesh(lineGeo, gridLineMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(xPos, floorY + 0.01, -1);
    scene.add(line);
    assets.push(line);
  }

  // ── Back Wall ──────────────────────────────────────────────
  const backWallGeo = new THREE.PlaneGeometry(W, H);
  const backWall = new THREE.Mesh(backWallGeo, wallMat.clone());
  backWall.position.set(0, floorY + H / 2, -D / 2);
  scene.add(backWall);
  assets.push(backWall);

  // Accent stripe on back wall
  const stripeGeo = new THREE.PlaneGeometry(W, 0.06);
  const stripe = new THREE.Mesh(stripeGeo, accentMat.clone());
  stripe.position.set(0, floorY + 1.2, -D / 2 + 0.01);
  scene.add(stripe);
  assets.push(stripe);

  // Secondary warm stripe
  const stripe2 = new THREE.Mesh(stripeGeo.clone(), warmAccentMat.clone());
  stripe2.position.set(0, floorY + 1.3, -D / 2 + 0.01);
  scene.add(stripe2);
  assets.push(stripe2);

  // ── Dynamic Back-Wall Neon Sign (assumes uploaded car name) ──
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 1024;
  signCanvas.height = 512;

  const signTexture = new THREE.CanvasTexture(signCanvas);
  signTexture.anisotropy = 4;

  const signGeo = new THREE.PlaneGeometry(8, 4);
  const signMat = new THREE.MeshBasicMaterial({
    map: signTexture,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  const sign = new THREE.Mesh(signGeo, signMat);
  sign.position.set(0, floorY + H / 2 + 0.5, -D / 2 + 0.03);
  scene.add(sign);
  assets.push(sign);

  const signState = { line1: 'PORSCHE', line2: '911' };

  function fitSignFont(ctx, text, startPx, minPx, maxWidth = 930) {
    let px = startPx;
    while (px > minPx) {
      ctx.font = `${px}px Michroma, sans-serif`;
      if (ctx.measureText(text).width <= maxWidth) break;
      px -= 6;
    }
    ctx.font = `${px}px Michroma, sans-serif`;
    return px;
  }

  // Draw the active sign text (re-called once webfont finishes loading)
  function drawSignText() {
    const ctx = signCanvas.getContext('2d');
    ctx.clearRect(0, 0, signCanvas.width, signCanvas.height);
    ctx.textAlign = 'center';

    const drawNeonLine = (text, y, startPx, minPx, glowBlur, coreBlur) => {
      if (!text) return;
      fitSignFont(ctx, text, startPx, minPx);
      ctx.shadowColor = '#6c63ff';
      ctx.shadowBlur = glowBlur;
      ctx.fillStyle = '#6c63ff';
      ctx.fillText(text, signCanvas.width / 2, y);

      ctx.shadowColor = '#00d4ff';
      ctx.shadowBlur = coreBlur;
      ctx.fillStyle = '#f0f0f5';
      ctx.fillText(text, signCanvas.width / 2, y);
    };

    if (!signState.line2) {
      drawNeonLine(signState.line1, 295, 160, 52, 48, 24);
    } else {
      drawNeonLine(signState.line1, 170, 130, 44, 40, 20);
      drawNeonLine(signState.line2, 370, 200, 52, 50, 25);
    }

    signTexture.needsUpdate = true;
  }

  // Draw immediately (fallback font), then re-draw once Michroma loads
  drawSignText();
  document.fonts.ready.then(() => {
    if (!disposed) drawSignText();
  });

  // ── Side Walls ─────────────────────────────────────────────
  const sideWallGeo = new THREE.PlaneGeometry(D, H);

  const leftWall = new THREE.Mesh(sideWallGeo, wallMat.clone());
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(-W / 2, floorY + H / 2, 0);
  scene.add(leftWall);
  assets.push(leftWall);

  const rightWall = new THREE.Mesh(sideWallGeo, wallMat.clone());
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.position.set(W / 2, floorY + H / 2, 0);
  scene.add(rightWall);
  assets.push(rightWall);

  // Side wall accent strips (vertical neon)
  for (const side of [-1, 1]) {
    const neonGeo = new THREE.PlaneGeometry(0.04, H * 0.8);
    const neon = new THREE.Mesh(neonGeo, accentMat.clone());
    neon.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
    neon.position.set(side * (W / 2 - 0.01), floorY + H * 0.45, -3);
    scene.add(neon);
    assets.push(neon);
  }

  // ── Ceiling (transparent for aerial view) ──────────────────
  const ceilingGeo = new THREE.PlaneGeometry(W, D);
  const transparentCeilingMat = new THREE.MeshStandardMaterial({
    color: 0x0e0e16,
    roughness: 1,
    metalness: 0,
    side: THREE.BackSide,
    transparent: true,
    opacity: 0.15,
    depthWrite: false,
  });
  const ceiling = new THREE.Mesh(ceilingGeo, transparentCeilingMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = floorY + H;
  ceiling.renderOrder = 1; // render after opaques so transparency works
  scene.add(ceiling);
  assets.push(ceiling);

  // ── Overhead Fluorescent Tubes ─────────────────────────────
  const tubeGeo = new THREE.CylinderGeometry(0.04, 0.04, 6, 8);
  const tubeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xddeeff,
    emissiveIntensity: 1.5,
    roughness: 0.2,
    metalness: 0.1,
  });

  const tubePositions = [
    { x: -3, z: -4 },
    { x: 3, z: -4 },
    { x: -3, z: 3 },
    { x: 3, z: 3 },
  ];

  const bracketGeo = new THREE.BoxGeometry(6.4, 0.08, 0.3);
  const bracketMat = new THREE.MeshStandardMaterial({ color: 0x222233, roughness: 0.8 });

  tubePositions.forEach(({ x, z }) => {
    const tube = new THREE.Mesh(tubeGeo, tubeMat);
    tube.rotation.z = Math.PI / 2;
    tube.position.set(x, floorY + H - 0.15, z);
    scene.add(tube);
    assets.push(tube);

    // Housing bracket
    const bracket = new THREE.Mesh(bracketGeo, bracketMat);
    bracket.position.set(x, floorY + H - 0.06, z);
    scene.add(bracket);
    assets.push(bracket);
  });

  // ── Neon Under-glow Strips (floor edges) ───────────────────
  const neonStripGeo = new THREE.BoxGeometry(W * 0.9, 0.02, 0.06);
  const neonStripMat = new THREE.MeshStandardMaterial({
    color: 0x00d4ff,
    emissive: 0x00d4ff,
    emissiveIntensity: 1.2,
    transparent: true,
    opacity: 0.7,
  });

  const neonBack = new THREE.Mesh(neonStripGeo, neonStripMat);
  neonBack.position.set(0, floorY + 0.02, -D / 2 + 0.1);
  scene.add(neonBack);
  assets.push(neonBack);

  // ── Tool Rack / Pegboard Silhouettes (back wall) ───────────
  const pegGeo = new THREE.PlaneGeometry(5, 3);
  const pegMat = new THREE.MeshStandardMaterial({
    color: 0x1e1e30,
    roughness: 0.85,
    metalness: 0.1,
  });

  // Left pegboard
  const pegL = new THREE.Mesh(pegGeo, pegMat);
  pegL.position.set(-5, floorY + 3.5, -D / 2 + 0.02);
  scene.add(pegL);
  assets.push(pegL);

  // Right pegboard
  const pegR = new THREE.Mesh(pegGeo, pegMat);
  pegR.position.set(5, floorY + 3.5, -D / 2 + 0.02);
  scene.add(pegR);
  assets.push(pegR);

  // Pegboard tool silhouettes (simple shapes)
  const toolMat = new THREE.MeshStandardMaterial({
    color: 0x2a2a42,
    roughness: 0.6,
    metalness: 0.3,
  });

  // Wrench shapes on left board
  [-5.8, -5, -4.2].forEach((x, i) => {
    const height = 1.0 + i * 0.3;
    const toolGeo = new THREE.BoxGeometry(0.12, height, 0.04);
    const tool = new THREE.Mesh(toolGeo, toolMat);
    tool.position.set(x, floorY + 3 + i * 0.15, -D / 2 + 0.04);
    scene.add(tool);
    assets.push(tool);

    // Wrench head
    const headGeo = new THREE.BoxGeometry(0.3, 0.15, 0.04);
    const head = new THREE.Mesh(headGeo, toolMat);
    head.position.set(x, floorY + 3 + height / 2 + i * 0.15, -D / 2 + 0.04);
    scene.add(head);
    assets.push(head);
  });

  // Circular shapes on right board (gauges / wheels)
  [4.3, 5.1, 5.8].forEach((x) => {
    const ringGeo = new THREE.RingGeometry(0.28, 0.35, 16);
    const ring = new THREE.Mesh(ringGeo, toolMat);
    ring.position.set(x, floorY + 3.8, -D / 2 + 0.04);
    scene.add(ring);
    assets.push(ring);
  });

  // ── Workbench (left side) ──────────────────────────────────
  const benchTopGeo = new THREE.BoxGeometry(4, 0.12, 1.5);
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x2a2a3a, roughness: 0.7, metalness: 0.15 });
  const benchTop = new THREE.Mesh(benchTopGeo, benchMat);
  benchTop.position.set(-6.5, floorY + 1.1, -D / 2 + 1.2);
  scene.add(benchTop);
  assets.push(benchTop);

  // Legs
  const legGeo = new THREE.BoxGeometry(0.1, 1.6, 0.1);
  const legMat = new THREE.MeshStandardMaterial({ color: 0x333344, roughness: 0.6, metalness: 0.3 });
  [[-8.3, -D / 2 + 0.5], [-8.3, -D / 2 + 1.9], [-4.7, -D / 2 + 0.5], [-4.7, -D / 2 + 1.9]].forEach(([x, z]) => {
    const leg = new THREE.Mesh(legGeo, legMat);
    leg.position.set(x, floorY + 0.8, z);
    scene.add(leg);
    assets.push(leg);
  });

  // ── Barrel / Oil Drum (right rear) ─────────────────────────
  const barrelGeo = new THREE.CylinderGeometry(0.45, 0.45, 1.3, 16);
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x1a3a1a, roughness: 0.7, metalness: 0.2 });
  const barrel = new THREE.Mesh(barrelGeo, barrelMat);
  barrel.position.set(7, floorY + 0.65, -D / 2 + 1.5);
  scene.add(barrel);
  assets.push(barrel);

  // Barrel rim highlight
  const rimGeo = new THREE.TorusGeometry(0.45, 0.03, 8, 24);
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x444444, roughness: 0.3, metalness: 0.6 });
  const rimTop = new THREE.Mesh(rimGeo, rimMat);
  rimTop.rotation.x = Math.PI / 2;
  rimTop.position.set(7, floorY + 1.3, -D / 2 + 1.5);
  scene.add(rimTop);
  assets.push(rimTop);

  // Second barrel
  const barrel2 = barrel.clone();
  barrel2.position.set(7.9, floorY + 0.65, -D / 2 + 2.2);
  barrel2.material = barrelMat.clone();
  barrel2.material.color.setHex(0x2a1a1a);
  scene.add(barrel2);
  assets.push(barrel2);

  // ── Tire Stack (right side) ────────────────────────────────
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.95, metalness: 0.02 });
  const tireGeo = new THREE.TorusGeometry(0.38, 0.18, 12, 24);
  [0, 0.5, 1.0].forEach((yOff) => {
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.rotation.x = Math.PI / 2;
    tire.position.set(7.5, floorY + 0.2 + yOff, 3);
    scene.add(tire);
    assets.push(tire);
  });

  // ── Parts Storage Bay (left wall: racks + inspection pedestal) ──
  const rackX = -8.2;
  const rackZ0 = -5.6;
  const rackLen = 6.6;
  const rackDepth = 1.3;
  const rackH = 4.4;
  const rackZC = rackZ0 + rackLen / 2;
  const rackSteelMat = new THREE.MeshStandardMaterial({ color: 0x1e2230, roughness: 0.55, metalness: 0.65 });
  const shelfMat = new THREE.MeshStandardMaterial({ color: 0x262b3b, roughness: 0.72, metalness: 0.35 });
  const rackLedMat = new THREE.MeshStandardMaterial({
    color: 0x00d4ff,
    emissive: 0x00d4ff,
    emissiveIntensity: 1.15,
    roughness: 0.3,
  });

  // Vertical steel uprights (4 pairs along Z)
  const postGeo = new THREE.BoxGeometry(0.1, rackH, 0.1);
  for (let i = 0; i < 4; i++) {
    const pz = rackZ0 + (rackLen * i) / 3;
    for (const dx of [-rackDepth / 2 + 0.06, rackDepth / 2 - 0.06]) {
      const post = new THREE.Mesh(postGeo, rackSteelMat);
      post.position.set(rackX + dx, floorY + rackH / 2, pz);
      scene.add(post);
      assets.push(post);
    }
  }

  // 3 steel shelf decks + under-shelf cyan LED trim
  const shelfYLevels = [floorY + 0.4, floorY + 1.85, floorY + 3.3];
  const shelfGeo = new THREE.BoxGeometry(rackDepth, 0.08, rackLen + 0.12);
  const shelfLedGeo = new THREE.BoxGeometry(0.03, 0.03, rackLen);
  for (const sy of shelfYLevels) {
    const shelf = new THREE.Mesh(shelfGeo, shelfMat);
    shelf.position.set(rackX, sy, rackZC);
    shelf.receiveShadow = true;
    scene.add(shelf);
    assets.push(shelf);

    const led = new THREE.Mesh(shelfLedGeo, rackLedMat);
    led.position.set(rackX + rackDepth / 2 + 0.01, sy - 0.03, rackZC);
    scene.add(led);
    assets.push(led);
  }

  // Backlit overhead "PARTS STORAGE" bay header facing into the garage (+X)
  const storageSignCanvas = document.createElement('canvas');
  storageSignCanvas.width = 1024;
  storageSignCanvas.height = 192;
  const stCtx = storageSignCanvas.getContext('2d');
  stCtx.clearRect(0, 0, 1024, 192);
  stCtx.fillStyle = '#0c101b';
  stCtx.fillRect(0, 0, 1024, 192);
  stCtx.strokeStyle = 'rgba(0, 212, 255, 0.45)';
  stCtx.lineWidth = 6;
  stCtx.strokeRect(10, 10, 1004, 172);
  stCtx.textAlign = 'center';
  stCtx.textBaseline = 'middle';
  stCtx.shadowColor = '#00d4ff';
  stCtx.shadowBlur = 18;
  stCtx.fillStyle = '#e6f6ff';
  stCtx.font = 'bold 60px Michroma, sans-serif';
  stCtx.fillText(' STORAGE   BAY ', 512, 96);
  const storageSignTex = new THREE.CanvasTexture(storageSignCanvas);
  storageSignTex.colorSpace = THREE.SRGBColorSpace;
  storageSignTex.anisotropy = 4;
  const storageHeader = new THREE.Mesh(
    new THREE.PlaneGeometry(rackLen, 0.9),
    new THREE.MeshBasicMaterial({ map: storageSignTex })
  );
  storageHeader.rotation.y = Math.PI / 2;
  storageHeader.position.set(rackX + rackDepth / 2 + 0.02, floorY + rackH + 0.35, rackZC);
  scene.add(storageHeader);
  assets.push(storageHeader);

  // Storage inspection turntable pedestal at front end of storage bay
  const pedX = -7.65;
  const pedZ = 2.6;
  const pedBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 1.1, 0.72, 8),
    rackSteelMat
  );
  pedBase.position.set(pedX, floorY + 0.36, pedZ);
  pedBase.receiveShadow = true;
  scene.add(pedBase);
  assets.push(pedBase);

  const pedRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.96, 0.025, 8, 32),
    rackLedMat
  );
  pedRing.rotation.x = Math.PI / 2;
  pedRing.position.set(pedX, floorY + 0.73, pedZ);
  scene.add(pedRing);
  assets.push(pedRing);

  // Dynamic group for rack thumbnails & spinning inspection preview (excluded from matrix freeze)
  const storageRackGroup = new THREE.Group();
  storageRackGroup.name = 'StorageRackParts';
  scene.add(storageRackGroup);

  const storageStage = new THREE.Group();
  storageStage.name = 'StorageInspectionStage';
  storageStage.position.set(pedX, floorY + 1.48, pedZ);
  scene.add(storageStage);

  const shelfSlots = [
    // Middle shelf (eye-level first!)
    new THREE.Vector3(rackX + 0.08, shelfYLevels[1] + 0.56, rackZ0 + 5.45),
    new THREE.Vector3(rackX + 0.08, shelfYLevels[1] + 0.56, rackZ0 + 3.3),
    new THREE.Vector3(rackX + 0.08, shelfYLevels[1] + 0.56, rackZ0 + 1.15),
    // Top shelf
    new THREE.Vector3(rackX + 0.08, shelfYLevels[2] + 0.56, rackZ0 + 5.45),
    new THREE.Vector3(rackX + 0.08, shelfYLevels[2] + 0.56, rackZ0 + 3.3),
    new THREE.Vector3(rackX + 0.08, shelfYLevels[2] + 0.56, rackZ0 + 1.15),
    // Bottom shelf
    new THREE.Vector3(rackX + 0.08, shelfYLevels[0] + 0.56, rackZ0 + 5.45),
    new THREE.Vector3(rackX + 0.08, shelfYLevels[0] + 0.56, rackZ0 + 3.3),
    new THREE.Vector3(rackX + 0.08, shelfYLevels[0] + 0.56, rackZ0 + 1.15),
  ];

  // Sleek display cradles under every rack slot
  const padGeo = new THREE.BoxGeometry(0.95, 0.04, 1.45);
  shelfSlots.forEach((pt, idx) => {
    const tierY = shelfYLevels[idx < 3 ? 1 : idx < 6 ? 2 : 0];
    const pad = new THREE.Mesh(padGeo, rackSteelMat);
    pad.position.set(pt.x, tierY + 0.06, pt.z);
    scene.add(pad);
    assets.push(pad);
  });

  const doorHalfW = GARAGE.doorHalfW;
  const doorH = GARAGE.doorHeight;

  // ── Front Hangar Portal (z = +D / 2) ───────────────────────
  const wallThick = 0.45;
  const pillarW = W / 2 - doorHalfW;
  const frontMat = new THREE.MeshStandardMaterial({
    color: 0x161822,
    roughness: 0.85,
    metalness: 0.18,
  });

  // Left & right front wall piers framing the open bay
  for (const side of [-1, 1]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(pillarW, H, wallThick), frontMat);
    pier.position.set(side * (doorHalfW + pillarW / 2), floorY + H / 2, D / 2);
    pier.castShadow = true;
    pier.receiveShadow = true;
    scene.add(pier);
    assets.push(pier);
  }

  // Header lintel above the doorway
  const headerH = H - doorH;
  const header = new THREE.Mesh(new THREE.BoxGeometry(doorHalfW * 2, headerH, wallThick), frontMat);
  header.position.set(0, floorY + doorH + headerH / 2, D / 2);
  header.castShadow = true;
  header.receiveShadow = true;
  scene.add(header);
  assets.push(header);

  // Rolled-up sectional hangar shutter tucked under the lintel
  const shutterMat = new THREE.MeshStandardMaterial({
    color: 0x262938,
    roughness: 0.55,
    metalness: 0.45,
  });
  const shutterDrum = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, doorHalfW * 2 - 0.1, 14),
    shutterMat
  );
  shutterDrum.rotation.z = Math.PI / 2;
  shutterDrum.position.set(0, floorY + doorH - 0.05, D / 2 - 0.12);
  scene.add(shutterDrum);
  assets.push(shutterDrum);

  // Animated sectional hangar bay door (slides up into header when open)
  const bayDoor = new THREE.Group();
  const panelMat = new THREE.MeshStandardMaterial({
    color: 0x1d202c,
    roughness: 0.65,
    metalness: 0.35,
  });
  const ribMat = new THREE.MeshStandardMaterial({
    color: 0x2f3548,
    roughness: 0.5,
    metalness: 0.5,
  });
  const slatCount = 6;
  const slatH = doorH / slatCount;
  for (let i = 0; i < slatCount; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(doorHalfW * 2 - 0.1, slatH - 0.06, 0.12), panelMat);
    slat.position.y = slatH * (i + 0.5);
    bayDoor.add(slat);
    const rib = new THREE.Mesh(
      new THREE.BoxGeometry(doorHalfW * 2 - 0.1, 0.05, 0.16),
      i === 0 ? new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 }) : ribMat
    );
    rib.position.y = slatH * i + 0.04;
    bayDoor.add(rib);
  }
  bayDoor.position.set(0, floorY + doorH, D / 2); // starts open
  bayDoor.visible = false;
  scene.add(bayDoor);
  assets.push(bayDoor);

  // Portal neon frame + amber threshold strip
  const portalTrimMat = new THREE.MeshStandardMaterial({
    color: 0x00d4ff,
    emissive: 0x00d4ff,
    emissiveIntensity: 1.35,
    roughness: 0.3,
  });
  for (const side of [-1, 1]) {
    const postStrip = new THREE.Mesh(new THREE.BoxGeometry(0.06, doorH, 0.08), portalTrimMat);
    postStrip.position.set(side * (doorHalfW - 0.02), floorY + doorH / 2, D / 2 + wallThick / 2 + 0.02);
    scene.add(postStrip);
    assets.push(postStrip);
  }
  const lintelStrip = new THREE.Mesh(new THREE.BoxGeometry(doorHalfW * 2, 0.06, 0.08), portalTrimMat);
  lintelStrip.position.set(0, floorY + doorH + 0.02, D / 2 + wallThick / 2 + 0.02);
  scene.add(lintelStrip);
  assets.push(lintelStrip);

  const thresholdStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(doorHalfW * 2, 0.32),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.7, metalness: 0.1 })
  );
  thresholdStrip.rotation.x = -Math.PI / 2;
  thresholdStrip.position.set(0, floorY + 0.012, D / 2);
  scene.add(thresholdStrip);
  assets.push(thresholdStrip);

  // ── Exterior Architectural Cladding (visible from the airfield) ─
  const extMat = new THREE.MeshStandardMaterial({
    color: 0x1a1c28,
    roughness: 0.78,
    metalness: 0.25,
  });
  const extBack = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.5, H + 0.3), extMat);
  extBack.rotation.y = Math.PI;
  extBack.position.set(0, floorY + (H + 0.3) / 2, -D / 2 - 0.06);
  scene.add(extBack);
  assets.push(extBack);

  const extSideGeo = new THREE.PlaneGeometry(D + wallThick, H + 0.3);
  const extLeft = new THREE.Mesh(extSideGeo, extMat);
  extLeft.rotation.y = -Math.PI / 2;
  extLeft.position.set(-W / 2 - 0.06, floorY + (H + 0.3) / 2, 0);
  scene.add(extLeft);
  assets.push(extLeft);

  const extRight = new THREE.Mesh(extSideGeo, extMat);
  extRight.rotation.y = Math.PI / 2;
  extRight.position.set(W / 2 + 0.06, floorY + (H + 0.3) / 2, 0);
  scene.add(extRight);
  assets.push(extRight);

  // Exterior fascia parapet + "HANGAR 01" glowing sign facing the apron
  const frontFascia = new THREE.Mesh(new THREE.BoxGeometry(W + 0.6, 0.45, 0.55), extMat);
  frontFascia.position.set(0, floorY + H + 0.15, D / 2 + 0.02);
  scene.add(frontFascia);
  assets.push(frontFascia);
  const backFascia = new THREE.Mesh(new THREE.BoxGeometry(W + 0.6, 0.45, 0.4), extMat);
  backFascia.position.set(0, floorY + H + 0.15, -D / 2 - 0.02);
  scene.add(backFascia);
  assets.push(backFascia);
  for (const side of [-1, 1]) {
    const sideFascia = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.45, D + 0.5), extMat);
    sideFascia.position.set(side * (W / 2 + 0.05), floorY + H + 0.15, 0);
    scene.add(sideFascia);
    assets.push(sideFascia);
  }

  const extSignCanvas = document.createElement('canvas');
  extSignCanvas.width = 1024;
  extSignCanvas.height = 192;
  const extSignTex = new THREE.CanvasTexture(extSignCanvas);
  extSignTex.anisotropy = 4;
  const extSign = new THREE.Mesh(
    new THREE.PlaneGeometry(8.6, 1.2),
    new THREE.MeshBasicMaterial({ map: extSignTex, transparent: true, depthWrite: false })
  );
  extSign.position.set(0, floorY + doorH + headerH * 0.5, D / 2 + wallThick / 2 + 0.04);
  scene.add(extSign);
  assets.push(extSign);

  function drawExtSign() {
    const ctx = extSignCanvas.getContext('2d');
    ctx.clearRect(0, 0, extSignCanvas.width, extSignCanvas.height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#00d4ff';
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#e2f4ff';
    ctx.font = 'bold 64px Michroma, sans-serif';
    ctx.fillText('HANGAR 01  //  911', extSignCanvas.width / 2, extSignCanvas.height / 2);
    extSignTex.needsUpdate = true;
  }
  drawExtSign();
  document.fonts.ready.then(() => {
    if (!disposed) drawExtSign();
  });

  // ── Under-Car Turntable Plinth & Hydraulic Scissor Lift ─────
  const platformGroup = new THREE.Group();
  platformGroup.name = 'GaragePlatform';
  platformGroup.position.set(0, floorY, 0);
  platformGroup.visible = false;
  scene.add(platformGroup);
  assets.push(platformGroup);

  const plinthGroup = new THREE.Group();
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x1a1d26, roughness: 0.42, metalness: 0.65 });
  const rimSteelMat = new THREE.MeshStandardMaterial({ color: 0x3b4254, roughness: 0.28, metalness: 0.85 });
  const platformLedMat = new THREE.MeshStandardMaterial({
    color: 0xd8ecff,
    emissive: 0x7dd3fc,
    emissiveIntensity: 0.85,
    roughness: 0.25,
  });

  const plinthDisc = new THREE.Mesh(new THREE.CylinderGeometry(4.05, 4.25, 0.06, 56), deckMat);
  plinthDisc.position.y = 0.03;
  plinthDisc.receiveShadow = true;
  plinthGroup.add(plinthDisc);

  const plinthBezel = new THREE.Mesh(new THREE.TorusGeometry(4.12, 0.02, 8, 64), platformLedMat);
  plinthBezel.rotation.x = Math.PI / 2;
  plinthBezel.position.y = 0.055;
  plinthGroup.add(plinthBezel);

  // Subtle radial index markers so platter rotation reads clearly
  const markerGeo = new THREE.BoxGeometry(0.06, 0.01, 0.45);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const mk = new THREE.Mesh(markerGeo, rimSteelMat);
    mk.position.set(Math.sin(a) * 3.7, 0.062, Math.cos(a) * 3.7);
    mk.rotation.y = a;
    plinthGroup.add(mk);
  }
  platformGroup.add(plinthGroup);

  // Hydraulic scissor-arm wheel lift
  const liftGroup = new THREE.Group();
  liftGroup.visible = false;
  const liftRunwayGroup = new THREE.Group();
  const runwayGeo = new THREE.BoxGeometry(1.12, 0.055, 6.2);
  for (const sx of [-1.28, 1.28]) {
    const rw = new THREE.Mesh(runwayGeo, rimSteelMat);
    rw.position.set(sx, 0.03, 0);
    rw.castShadow = true;
    rw.receiveShadow = true;
    liftRunwayGroup.add(rw);
  }
  const crossDeck = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.04, 1.35), deckMat);
  crossDeck.position.set(0, 0.02, 0);
  liftRunwayGroup.add(crossDeck);
  liftGroup.add(liftRunwayGroup);

  const liftArmPairs = [];
  const strutGeo = new THREE.BoxGeometry(0.1, 0.07, 1.45);
  for (const sx of [-1.15, 1.15]) {
    for (const dir of [-1, 1]) {
      const arm = new THREE.Mesh(strutGeo, rimSteelMat);
      arm.castShadow = true;
      liftGroup.add(arm);
      liftArmPairs.push({ arm, sx, dir });
    }
  }
  platformGroup.add(liftGroup);

  let platformMode = 'off'; // 'off' | 'plinth' | 'lift'
  let liftTarget = 0;
  let liftProgress = 0;
  const LIFT_MAX_Y = 0.56;
  const PLINTH_Y = 0.06;

  function syncPlatformGeometry() {
    if (platformMode === 'off' && liftProgress < 0.005) {
      platformGroup.visible = false;
      return;
    }
    platformGroup.visible = true;
    plinthGroup.visible = platformMode === 'plinth';
    liftGroup.visible = platformMode === 'lift' || liftProgress > 0.005;
    const h = liftProgress * LIFT_MAX_Y;
    liftRunwayGroup.position.y = h;
    const angle = Math.atan2(Math.max(0.02, h), 1.32);
    for (const { arm, sx, dir } of liftArmPairs) {
      arm.position.set(sx, 0.04 + h * 0.5, 0);
      arm.rotation.x = dir * angle;
    }
  }

  // ── Collision data (XZ footprints, world units) ─────────────
  const bounds = { halfW: W / 2, halfD: D / 2, floorY, ceilingY: floorY + H, doorHalfW };
  const bayDoorCollider = {
    minX: -doorHalfW,
    maxX: doorHalfW,
    minZ: D / 2 - 0.25,
    maxZ: D / 2 + 0.25,
    disabled: true,
  };
  const obstacles = [
    { minX: -8.6, maxX: -4.4, minZ: -D / 2, maxZ: -D / 2 + 2.0 },          // workbench
    { minX: -W / 2, maxX: -6.5, minZ: -5.8, maxZ: 3.8 },                    // parts storage bay & pedestal
    { minX: 6.5, maxX: 8.4, minZ: -D / 2 + 1.0, maxZ: -D / 2 + 2.7 },      // oil drums
    { minX: 6.9, maxX: 8.1, minZ: 2.4, maxZ: 3.6 },                        // tyre stack
    { minX: -W / 2, maxX: -doorHalfW, minZ: D / 2 - 0.35, maxZ: D / 2 + 0.35 }, // front left pier
    { minX: doorHalfW, maxX: W / 2, minZ: D / 2 - 0.35, maxZ: D / 2 + 0.35 },   // front right pier
    bayDoorCollider,
  ];

  let bayDoorTarget = 1; // 1 = open, 0 = closed
  let bayDoorProgress = 1;

  // Freeze static transforms so Three.js skips matrix recomputation per frame.
  for (const obj of assets) {
    if (obj === bayDoor || obj === reflector || obj === platformGroup) continue;
    obj.updateMatrix();
    obj.matrixAutoUpdate = false;
  }

  let storageStageOwned = false;

  function fitObjectToBox(obj, maxExtent) {
    obj.position.set(0, 0, 0);
    obj.rotation.set(0, 0, 0);
    obj.scale.set(1, 1, 1);
    obj.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(obj);
    if (b.isEmpty()) return;
    const sz = b.getSize(new THREE.Vector3());
    const c = b.getCenter(new THREE.Vector3());
    const m = Math.max(sz.x, sz.y, sz.z, 1e-4);
    const s = maxExtent / m;
    obj.scale.setScalar(s);
    obj.position.set(-c.x * s, -c.y * s, -c.z * s);
  }

  function clearGroupChildren(group, defaultOwned) {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      const isOwned = child.userData?.ownedStorageItem ?? defaultOwned;
      if (isOwned) {
        child.traverse((o) => {
          if (!o.isMesh) return;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => { if (m) m.envMap = null; });
        });
        disposeObject(child);
      }
    }
  }

  return {
    assets,
    reflector,
    bounds,
    obstacles,
    shadowPlane,
    shadowOpacity: shadowPlaneMat.opacity,
    tubeMaterial: tubeMat,
    tubeEmissive: tubeMat.emissiveIntensity,
    storageRackGroup,
    storageSlotCount: shelfSlots.length,
    getPlatformMode: () => platformMode,
    setPlatformMode(mode = 'off', { instant = false } = {}) {
      platformMode = mode === 'plinth' || mode === 'lift' ? mode : 'off';
      liftTarget = platformMode === 'lift' ? 1 : 0;
      if (instant) liftProgress = liftTarget;
      syncPlatformGeometry();
    },
    getCarElevation() {
      if (platformMode === 'plinth') return PLINTH_Y;
      if (platformMode === 'lift' || liftProgress > 0.005) return 0.058 + liftProgress * LIFT_MAX_Y;
      return 0;
    },
    updatePlatform(dt, spinSpeed = 0) {
      if (platformMode === 'plinth' && spinSpeed) {
        plinthGroup.rotation.y += spinSpeed * dt;
      }
      if (Math.abs(liftTarget - liftProgress) > 1e-4) {
        const step = Math.min(1, dt * 1.8);
        liftProgress += Math.sign(liftTarget - liftProgress) * Math.min(step, Math.abs(liftTarget - liftProgress));
        syncPlatformGeometry();
      }
    },
    setWallSignName(rawName) {
      const parsed = parseCarSignLines(rawName);
      signState.line1 = parsed.line1;
      signState.line2 = parsed.line2;
      drawSignText();
      return parsed;
    },
    setStoragePreview(object3D, { owned = false } = {}) {
      clearGroupChildren(storageStage, storageStageOwned);
      storageStageOwned = owned;
      if (!object3D) return;
      fitObjectToBox(object3D, 1.55);
      storageStage.rotation.y = 0.4;
      storageStage.add(object3D);
    },
    setStorageRackItems(entries) {
      clearGroupChildren(storageRackGroup, false);
      entries.slice(0, shelfSlots.length).forEach((entry, i) => {
        if (!entry) return;
        const obj = entry.node || entry;
        const wrap = new THREE.Group();
        wrap.userData.ownedStorageItem = !!entry.owned;
        wrap.userData.storageItem = entry.meta || null;
        fitObjectToBox(obj, 1.12);
        wrap.position.copy(shelfSlots[i]);
        wrap.rotation.y = Math.PI / 2;
        wrap.add(obj);
        storageRackGroup.add(wrap);
      });
    },
    updateStorage(dt) {
      if (storageStage.children.length > 0) {
        storageStage.rotation.y += dt * 0.65;
      }
    },
    isBayDoorOpen: () => bayDoorTarget === 1,
    setBayDoorOpen(open, { instant = false } = {}) {
      bayDoorTarget = open ? 1 : 0;
      if (instant) {
        bayDoorProgress = bayDoorTarget;
        bayDoor.position.y = floorY + doorH * bayDoorProgress;
        bayDoor.scale.y = Math.max(0.01, 1 - bayDoorProgress);
        bayDoor.visible = bayDoorProgress < 0.99;
        bayDoorCollider.disabled = bayDoorProgress >= 0.85;
      }
    },
    updateBayDoor(dt) {
      if (Math.abs(bayDoorTarget - bayDoorProgress) < 1e-4) return;
      const step = Math.min(1, dt * 1.4);
      bayDoorProgress += Math.sign(bayDoorTarget - bayDoorProgress) * Math.min(step, Math.abs(bayDoorTarget - bayDoorProgress));
      bayDoor.position.y = floorY + doorH * bayDoorProgress;
      bayDoor.scale.y = Math.max(0.01, 1 - bayDoorProgress);
      bayDoor.visible = bayDoorProgress < 0.99;
      bayDoorCollider.disabled = bayDoorProgress >= 0.85;
    },
    dispose() {
      disposed = true;
      clearGroupChildren(storageStage, storageStageOwned);
      clearGroupChildren(storageRackGroup, false);
    },
  };
}
