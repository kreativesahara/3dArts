import * as THREE from 'three';
import { clamp, dampAngle } from './math';

/* ─────────────────────────────────────────────────────────────
   Dynamic articulated garage mechanic & rolling tool chest.

   Works continuously around the car, racks, and workbench:
     - Carries & clips car-body parts (forged spare wheel + carbon
       aero clip) flush onto wheel hubs and mounting points
     - Opens & closes the hood (bonnet), rear hatch, and L/R doors
     - Climbs into the driver cockpit seat, shuts the door, and
       occasionally blips the throttle to rev the Flat-6 engine
     - Steps safely clear whenever the user drives the car
   ───────────────────────────────────────────────────────────── */

function makeCapsuleLimb(topR, botR, len, mat) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(topR, botR, len, 10), mat);
  mesh.position.y = -len / 2;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function createGarageMechanic(scene, { floorY = -0.5 } = {}) {
  const root = new THREE.Group();
  root.name = 'GarageMechanic';
  root.position.set(2.4, floorY, 1.8);
  root.rotation.y = -Math.PI * 0.5;
  scene.add(root);

  // Rolling mechanic tool chest parked beside the back-left workbench bay
  const cartGroup = new THREE.Group();
  cartGroup.name = 'MechanicToolCart';
  cartGroup.position.set(-3.6, floorY, -9.2);
  cartGroup.rotation.y = 0.25;
  scene.add(cartGroup);

  const redPaint = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.38, metalness: 0.45 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.45, metalness: 0.72 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.88 });
  const suitMat = new THREE.MeshStandardMaterial({ color: 0x1f2d42, roughness: 0.76, metalness: 0.08 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78, metalness: 0.05 });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.35,
    roughness: 0.4,
  });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc68b67, roughness: 0.68, metalness: 0.02 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: 0x11151d, roughness: 0.8, metalness: 0.1 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x151518, roughness: 0.85, metalness: 0.1 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.72, metalness: 0.1 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.32, metalness: 0.78 });
  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.35, metalness: 0.4 });
  const toolLedMat = new THREE.MeshStandardMaterial({
    color: 0xe0f2fe,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.8,
  });
  const sparkMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // ── Tool Cart Construction ──
  const cartBody = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.82, 0.54), redPaint);
  cartBody.position.y = 0.54;
  cartBody.castShadow = true;
  cartBody.receiveShadow = true;
  cartGroup.add(cartBody);

  for (let d = 0; d < 4; d++) {
    const drawer = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.12, 0.03), darkMetal);
    drawer.position.set(0, 0.28 + d * 0.16, 0.275);
    cartGroup.add(drawer);
    const pull = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.025, 0.035), chromeMat);
    pull.position.set(0, 0.31 + d * 0.16, 0.295);
    cartGroup.add(pull);
  }
  const cartTop = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.05, 0.58), darkMetal);
  cartTop.position.y = 0.97;
  cartGroup.add(cartTop);

  const tablet = new THREE.Mesh(
    new THREE.BoxGeometry(0.34, 0.24, 0.025),
    new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0284c7, emissiveIntensity: 0.9 })
  );
  tablet.position.set(-0.22, 1.12, -0.05);
  tablet.rotation.x = -0.35;
  cartGroup.add(tablet);

  for (const [cx, cz] of [[-0.4, -0.2], [0.4, -0.2], [-0.4, 0.2], [0.4, 0.2]]) {
    const caster = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.05, 8), bootMat);
    caster.rotation.z = Math.PI / 2;
    caster.position.set(cx, 0.065, cz);
    cartGroup.add(caster);
  }

  // ── Articulated Mechanic Rig (~1.74m tall) ──
  const pelvis = new THREE.Group();
  pelvis.position.y = 0.92;
  root.add(pelvis);

  const hipMesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.2), suitMat);
  hipMesh.castShadow = true;
  pelvis.add(hipMesh);

  function buildLeg(sideSign) {
    const hip = new THREE.Group();
    hip.position.set(sideSign * 0.11, -0.04, 0);
    hip.add(makeCapsuleLimb(0.088, 0.072, 0.42, suitMat));

    const knee = new THREE.Group();
    knee.position.y = -0.42;
    knee.add(makeCapsuleLimb(0.07, 0.058, 0.41, suitMat));

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.09, 0.23), bootMat);
    boot.position.set(0, -0.42, 0.045);
    boot.castShadow = true;
    knee.add(boot);

    hip.add(knee);
    pelvis.add(hip);
    return { hip, knee };
  }
  const legL = buildLeg(1);
  const legR = buildLeg(-1);

  const spine = new THREE.Group();
  spine.position.y = 0.08;
  pelvis.add(spine);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.48, 0.22), suitMat);
  torso.position.y = 0.24;
  torso.castShadow = true;
  torso.receiveShadow = true;
  spine.add(torso);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.22, 0.24), shirtMat);
  chest.position.y = 0.36;
  chest.castShadow = true;
  spine.add(chest);

  const safetyStripe = new THREE.Mesh(new THREE.BoxGeometry(0.41, 0.045, 0.246), stripeMat);
  safetyStripe.position.y = 0.28;
  spine.add(safetyStripe);

  const headPivot = new THREE.Group();
  headPivot.position.y = 0.52;
  spine.add(headPivot);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.1, 8), skinMat);
  neck.position.y = 0.04;
  headPivot.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), skinMat);
  head.scale.set(0.92, 1.06, 0.98);
  head.position.y = 0.16;
  head.castShadow = true;
  headPivot.add(head);

  const capDome = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.54), capMat);
  capDome.position.set(0, 0.18, -0.01);
  headPivot.add(capDome);

  const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.02, 0.12), capMat);
  capBrim.position.set(0, 0.20, 0.105);
  capBrim.rotation.x = 0.14;
  headPivot.add(capBrim);

  const headLamp = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.032, 0.03), toolLedMat);
  headLamp.position.set(0, 0.23, 0.115);
  headPivot.add(headLamp);

  function buildArm(sideSign) {
    const shoulder = new THREE.Group();
    shoulder.position.set(sideSign * 0.24, 0.44, 0);
    shoulder.add(makeCapsuleLimb(0.062, 0.052, 0.29, suitMat));

    const elbow = new THREE.Group();
    elbow.position.y = -0.29;
    elbow.add(makeCapsuleLimb(0.05, 0.042, 0.27, skinMat));

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), gloveMat);
    hand.position.y = -0.28;
    elbow.add(hand);

    shoulder.add(elbow);
    spine.add(shoulder);
    return { shoulder, elbow, hand };
  }
  const armL = buildArm(1);
  const armR = buildArm(-1);

  // Impact Wrench in right hand
  const wrenchGroup = new THREE.Group();
  wrenchGroup.position.set(0, -0.28, 0.04);
  const wrenchGrip = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.14, 0.04), bootMat);
  const wrenchBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.19, 8), chromeMat);
  wrenchBarrel.rotation.x = Math.PI / 2;
  wrenchBarrel.position.set(0, 0.06, 0.08);
  const wrenchBit = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.07, 8), darkMetal);
  wrenchBit.rotation.x = Math.PI / 2;
  wrenchBit.position.set(0, 0.06, 0.20);
  const sparkOrb = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), sparkMat);
  sparkOrb.position.set(0, 0.06, 0.24);
  wrenchGroup.add(wrenchGrip, wrenchBarrel, wrenchBit, sparkOrb);
  armR.elbow.add(wrenchGroup);

  // Diagnostic scanner / tablet in left hand
  const scannerMesh = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.025, 0.14), darkMetal);
  scannerMesh.position.set(0, -0.28, 0.06);
  const scannerScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.1), toolLedMat);
  scannerScreen.rotation.x = -Math.PI / 2;
  scannerScreen.position.set(0, 0.014, 0);
  scannerMesh.add(scannerScreen);
  armL.elbow.add(scannerMesh);

  // Carried spare forged wheel + rotor prop (for clipping wheels onto hubs!)
  const carriedWheel = new THREE.Group();
  carriedWheel.name = 'CarriedWheelProp';
  carriedWheel.visible = false;
  const cwTire = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.085, 10, 20), bootMat);
  cwTire.castShadow = true;
  const cwRim = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.14, 14), goldMat);
  cwRim.rotation.x = Math.PI / 2;
  const cwHub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.16, 10), chromeMat);
  cwHub.rotation.x = Math.PI / 2;
  carriedWheel.add(cwTire, cwRim, cwHub);
  carriedWheel.position.set(0, 0.22, 0.44);
  spine.add(carriedWheel);

  // Carried carbon body trim / aero clip prop (for clipping body splitters/intakes)
  const carriedTrim = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.06, 0.18), carbonMat);
  carriedTrim.visible = false;
  carriedTrim.position.set(0, 0.24, 0.42);
  carriedTrim.castShadow = true;
  spine.add(carriedTrim);

  // ── Showroom Coordinate Helpers ──
  // Showroom frame: +Z front, -Z rear, +X driver-left (L), -X passenger-right (R).
  const tmpShowroomVec = new THREE.Vector3();
  const UP_AXIS = new THREE.Vector3(0, 1, 0);
  function showroomToWorld(sx, sz, car) {
    tmpShowroomVec.set(sx, 0, sz);
    if (car) {
      tmpShowroomVec.applyAxisAngle(UP_AXIS, car.rig.rotation.y - car.showroomYaw);
      tmpShowroomVec.x += car.rig.position.x;
      tmpShowroomVec.z += car.rig.position.z;
    }
    return { x: tmpShowroomVec.x, z: tmpShowroomVec.z };
  }

  // ── Station Sequence (Work, Clip Parts, Open Hood/Hatch/Doors, Cockpit Rev) ──
  const STATIONS = [
    { id: 'wheel_FL', mode: 'kneel', tool: 'wrench', duration: 4.5 },
    { id: 'hood_work', mode: 'lean', tool: 'wrench', duration: 5.5, openPanel: 'bonnet' },
    { id: 'cockpit_rev', mode: 'cockpit', tool: 'none', duration: 7.4 },
    { id: 'fetch_wheel', mode: 'reach', tool: 'scanner', duration: 2.8, pickup: 'wheel' },
    { id: 'clip_wheel_FR', mode: 'kneel', tool: 'wrench', duration: 4.8, clipPart: 'wheel' },
    { id: 'door_R_check', mode: 'lean', tool: 'scanner', duration: 4.2, openDoor: 'right' },
    { id: 'hatch_work', mode: 'lean', tool: 'wrench', duration: 5.2, openPanel: 'rearHatch' },
    { id: 'workbench', mode: 'stand', tool: 'wrench', duration: 4.0, pickup: 'trim' },
    { id: 'front_clip', mode: 'kneel', tool: 'wrench', duration: 4.2, clipPart: 'trim' },
  ];

  function getStationPose(st, car) {
    const hw = (car?.size?.width || 3.0) * 0.5;
    const hl = (car?.size?.length || 7.5) * 0.5;
    const elev = car ? Math.max(0, car.rig.position.y - floorY) : 0;
    const lifted = elev > 0.25;

    if (st.id === 'workbench') {
      return { x: -5.5, z: -8.1, faceX: -6.2, faceZ: -9.8, mode: 'stand' };
    }
    if (st.id === 'fetch_wheel') {
      return { x: -5.45, z: -0.2, faceX: -8.2, faceZ: -0.2, mode: 'reach' };
    }

    // Car-relative stations in Showroom coordinates -> transformed to World
    let sx = hw + 0.62;
    let sz = hl * 0.46;
    let fx = 0;
    let fz = hl * 0.46;
    let mode = st.mode;

    if (st.id === 'wheel_FL') {
      sx = hw + 0.56;
      sz = hl * 0.46;
      fx = 0;
      fz = hl * 0.46;
      mode = lifted ? 'stand' : 'kneel';
    } else if (st.id === 'clip_wheel_FR') {
      sx = -(hw + 0.56);
      sz = hl * 0.46;
      fx = 0;
      fz = hl * 0.46;
      mode = lifted ? 'stand' : 'kneel';
    } else if (st.id === 'hood_work') {
      sx = 0.55;
      sz = hl + 0.65;
      fx = 0.1;
      fz = hl * 0.55;
      mode = lifted ? 'stand' : 'lean';
    } else if (st.id === 'front_clip') {
      sx = -0.35;
      sz = hl + 0.58;
      fx = 0;
      fz = hl * 0.7;
      mode = lifted ? 'stand' : 'kneel';
    } else if (st.id === 'hatch_work') {
      sx = -0.45;
      sz = -(hl + 0.66);
      fx = 0;
      fz = -(hl * 0.6);
      mode = lifted ? 'stand' : 'lean';
    } else if (st.id === 'door_R_check') {
      sx = -(hw + 0.72);
      sz = -0.05;
      fx = 0;
      fz = 0.1;
      mode = 'lean';
    } else if (st.id === 'cockpit_rev') {
      sx = hw + 0.74;
      sz = -0.05;
      fx = 0;
      fz = 0.05;
      mode = 'cockpit';
    }

    const posW = showroomToWorld(sx, sz, car);
    const faceW = showroomToWorld(fx, fz, car);
    return { x: posW.x, z: posW.z, faceX: faceW.x, faceZ: faceW.z, mode };
  }

  function segmentIntersectsBox(ax, az, bx, bz, minX, maxX, minZ, maxZ) {
    let t0 = 0;
    let t1 = 1;
    const dx = bx - ax;
    const dz = bz - az;
    const checks = [[-dx, ax - minX], [dx, maxX - ax], [-dz, az - minZ], [dz, maxZ - az]];
    for (const [p, q] of checks) {
      if (Math.abs(p) < 1e-8) {
        if (q < 0) return false;
      } else {
        const r = q / p;
        if (p < 0) {
          if (r > t1) return false;
          if (r > t0) t0 = r;
        } else {
          if (r < t0) return false;
          if (r < t1) t1 = r;
        }
      }
    }
    return t0 <= t1;
  }

  function buildWalkPath(fromX, fromZ, toX, toZ, car) {
    const padX = (car?.size?.width || 3.0) * 0.5 + 0.42;
    const padZ = (car?.size?.length || 7.5) * 0.5 + 0.42;
    const cx = car?.rig?.position?.x || 0;
    const cz = car?.rig?.position?.z || 0;

    if (!segmentIntersectsBox(fromX, fromZ, toX, toZ, cx - padX, cx + padX, cz - padZ, cz + padZ)) {
      return [{ x: toX, z: toZ }];
    }

    const rx = padX + 0.28;
    const rz = padZ + 0.28;
    const ring = [
      { x: cx + rx, z: cz + rz },
      { x: cx + rx, z: cz - rz },
      { x: cx - rx, z: cz - rz },
      { x: cx - rx, z: cz + rz },
    ];
    const nearestIdx = (px, pz) => {
      let best = 0;
      let bestD = Infinity;
      for (let i = 0; i < 4; i++) {
        const d = Math.hypot(ring[i].x - px, ring[i].z - pz);
        if (d < bestD) { bestD = d; best = i; }
      }
      return best;
    };
    const startI = nearestIdx(fromX, fromZ);
    const endI = nearestIdx(toX, toZ);
    const pathLen = (pts) => {
      let sum = 0;
      let px = fromX;
      let pz = fromZ;
      for (const p of pts) {
        sum += Math.hypot(p.x - px, p.z - pz);
        px = p.x;
        pz = p.z;
      }
      return sum + Math.hypot(toX - px, toZ - pz);
    };

    const cw = [ring[startI]];
    for (let i = startI; i !== endI;) {
      i = (i + 1) % 4;
      cw.push(ring[i]);
    }
    const ccw = [ring[startI]];
    for (let i = startI; i !== endI;) {
      i = (i + 3) % 4;
      ccw.push(ring[i]);
    }
    const chosen = pathLen(cw) <= pathLen(ccw) ? cw : ccw;
    // Prune trailing ring corners once we have clear line-of-sight to destination
    while (chosen.length > 1) {
      const prev = chosen[chosen.length - 2];
      if (!segmentIntersectsBox(prev.x, prev.z, toX, toZ, cx - padX, cx + padX, cz - padZ, cz + padZ)) {
        chosen.pop();
      } else {
        break;
      }
    }
    chosen.push({ x: toX, z: toZ });
    return chosen;
  }

  let stationIdx = 0;
  let queuedSlotId = null;
  let workTimer = 2.0;
  let stationElapsed = 0;
  let pathQueue = [];
  let walkPhase = 0;
  let activeMode = 'kneel';
  let activeTool = 'wrench';
  let targetFaceYaw = -Math.PI * 0.5;
  let knocked = false;
  let knockPhase = 'none'; // 'none' | 'down' | 'getup'
  let knockTimer = 0;
  let knockCooldown = 0;
  const knockVel = new THREE.Vector3();
  let fallDir = 1; // +1 forward pitch, -1 backward pitch
  let rollDir = 0;

  // Dynamic car interactions state
  let heldPart = null; // null | 'wheel' | 'trim'
  let openedDoor = null; // null | 'left' | 'right'
  let openedPanel = null; // null | 'bonnet' | 'rearHatch'
  let inCockpit = false;
  let isRevving = false;

  const pose = {
    pelvisY: 0.92,
    pelvisRotX: 0,
    pelvisRotZ: 0,
    spineX: 0,
    spineY: 0,
    headX: 0,
    headY: 0,
    hipLX: 0, kneeLX: 0,
    hipRX: 0, kneeRX: 0,
    shLX: 0, shLZ: 0.14, elbLX: -0.3,
    shRX: 0, shRZ: -0.14, elbRX: -0.3,
  };

  function releaseOpenedCarParts(electrics) {
    if (openedDoor) {
      electrics?.setDoor?.(openedDoor, false, 0);
      openedDoor = null;
    }
    if (openedPanel) {
      electrics?.setPanel?.(openedPanel, false, 0);
      openedPanel = null;
    }
    inCockpit = false;
    isRevving = false;
    root.position.y = floorY;
  }

  function startStation(idx, car, electrics = null) {
    releaseOpenedCarParts(electrics);
    stationIdx = ((idx % STATIONS.length) + STATIONS.length) % STATIONS.length;
    const st = STATIONS[stationIdx];
    const dest = getStationPose(st, car);
    activeMode = dest.mode;
    activeTool = st.tool;
    workTimer = st.duration;
    stationElapsed = 0;
    targetFaceYaw = Math.atan2(dest.faceX - dest.x, dest.faceZ - dest.z);
    pathQueue = buildWalkPath(root.position.x, root.position.z, dest.x, dest.z, car);
  }

  function attendSlot(slotId) {
    queuedSlotId = slotId || null;
  }

  function pickNextStation(car, electrics = null) {
    const prev = STATIONS[stationIdx];
    if (prev?.pickup) heldPart = prev.pickup;

    if (queuedSlotId) {
      const s = queuedSlotId;
      queuedSlotId = null;
      let matchIdx = 1;
      if (s === 'bonnet' || s === 'front_bumper' || s.startsWith('headlamp_')) matchIdx = 1; // hood_work
      else if (s === 'rear_hatch' || s === 'wing' || s === 'diffuser' || s.startsWith('taillamp_') || s === 'rear_bumper') matchIdx = 6; // hatch_work
      else if (s === 'door_R' || s === 'mirror_R' || s === 'side_intake_R') matchIdx = 5; // door_R_check
      else if (s === 'door_L' || s === 'mirror_L' || s === 'side_intake_L') matchIdx = 2; // cockpit_rev
      else if (s.startsWith('wheel_') || s.startsWith('caliper_')) {
        matchIdx = s.endsWith('R') ? 4 : 0;
        if (matchIdx === 4) heldPart = 'wheel';
      }
      startStation(matchIdx, car, electrics);
      return;
    }
    startStation(stationIdx + 1, car, electrics);
  }

  function applyPose(dt) {
    const k = Math.min(1, dt * (knocked ? 12 : 8.5));
    pelvis.position.y += (pose.pelvisY - pelvis.position.y) * k;
    pelvis.rotation.x += (pose.pelvisRotX - pelvis.rotation.x) * k;
    pelvis.rotation.z += (pose.pelvisRotZ - pelvis.rotation.z) * k;
    spine.rotation.x += (pose.spineX - spine.rotation.x) * k;
    spine.rotation.y += (pose.spineY - spine.rotation.y) * k;
    headPivot.rotation.x += (pose.headX - headPivot.rotation.x) * k;
    headPivot.rotation.y += (pose.headY - headPivot.rotation.y) * k;

    legL.hip.rotation.x += (pose.hipLX - legL.hip.rotation.x) * k;
    legL.knee.rotation.x += (pose.kneeLX - legL.knee.rotation.x) * k;
    legR.hip.rotation.x += (pose.hipRX - legR.hip.rotation.x) * k;
    legR.knee.rotation.x += (pose.kneeRX - legR.knee.rotation.x) * k;

    armL.shoulder.rotation.x += (pose.shLX - armL.shoulder.rotation.x) * k;
    armL.shoulder.rotation.z += (pose.shLZ - armL.shoulder.rotation.z) * k;
    armL.elbow.rotation.x += (pose.elbLX - armL.elbow.rotation.x) * k;
    armR.shoulder.rotation.x += (pose.shRX - armR.shoulder.rotation.x) * k;
    armR.shoulder.rotation.z += (pose.shRZ - armR.shoulder.rotation.z) * k;
    armR.elbow.rotation.x += (pose.elbRX - armR.elbow.rotation.x) * k;
  }

  /** Detect collision between moving car OBB and mechanic cylinder (returns hit info or null). */
  function detectCarCollision(car, speed) {
    if (!car || Math.abs(speed) < 0.45) return null;
    const p = car.rig.position;
    const yaw = car.rig.rotation.y;
    const hw = (car.size?.width || 3.0) * 0.5;
    const hl = (car.size?.length || 7.5) * 0.5;
    const mechRadius = 0.46;

    const dx = root.position.x - p.x;
    const dz = root.position.z - p.z;
    // Quick broad-phase sphere check
    if (dx * dx + dz * dz > (hw + hl + 1) ** 2) return null;

    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const localX = dx * c - dz * s;
    const localZ = -dx * s - dz * c;

    const cx = clamp(localX, -hw, hw);
    const cz = clamp(localZ, -hl, hl);
    const ox = localX - cx;
    const oz = localZ - cz;
    const distSq = ox * ox + oz * oz;
    if (distSq > mechRadius * mechRadius) return null;

    // Push outward normal in world XZ + car travel vector
    const dist = Math.sqrt(distSq);
    const nLocalX = dist > 1e-4 ? ox / dist : 0;
    const nLocalZ = dist > 1e-4 ? oz / dist : Math.sign(speed) || 1;
    const nWorldX = nLocalX * c - nLocalZ * s;
    const nWorldZ = -nLocalX * s - nLocalZ * c;

    // Car forward in world is (-sin(yaw), -cos(yaw))
    const driveSign = Math.sign(speed) || 1;
    const carDirX = -s * driveSign;
    const carDirZ = -c * driveSign;
    let pushX = nWorldX * 0.55 + carDirX * 0.75;
    let pushZ = nWorldZ * 0.55 + carDirZ * 0.75;
    const pLen = Math.hypot(pushX, pushZ) || 1;
    pushX /= pLen;
    pushZ /= pLen;

    const absSpeed = Math.abs(speed);
    return {
      x: root.position.x,
      z: root.position.z,
      nx: pushX,
      nz: pushZ,
      speed: absSpeed,
      impact: clamp(absSpeed / 14, 0.22, 1),
    };
  }

  function triggerKnockdown(hit, electrics = null) {
    releaseOpenedCarParts(electrics);
    heldPart = null;
    pathQueue = [];
    knocked = true;
    knockPhase = 'down';
    knockTimer = 0;
    knockCooldown = 0.65;

    const horizSpeed = clamp(2.6 + hit.speed * 0.65, 2.8, 9.5);
    knockVel.set(hit.nx * horizSpeed, clamp(1.8 + hit.speed * 0.25, 2.0, 4.4), hit.nz * horizSpeed);

    // Push immediately outside car perimeter slightly so next frame doesn't double-trigger inside bumper
    root.position.x += hit.nx * 0.45;
    root.position.z += hit.nz * 0.45;

    // Determine whether he gets knocked onto his back (-1) or face-first (+1)
    const fwdDot = hit.nx * Math.sin(root.rotation.y) + hit.nz * Math.cos(root.rotation.y);
    fallDir = fwdDot >= 0 ? 1 : -1;
    rollDir = (hit.nx * Math.cos(root.rotation.y) - hit.nz * Math.sin(root.rotation.y)) * 0.38;
  }

  function update(dt, elapsed, car = null, electrics = null, userDriving = false, carSpeed = 0) {
    if (!dt || dt <= 0) return null;
    let hitEvent = null;

    if (knockCooldown > 0) knockCooldown = Math.max(0, knockCooldown - dt);

    // Check if driving car hits mechanic while he is on foot (or getting back up)
    if (userDriving && !inCockpit && knockCooldown <= 0 && (!knocked || knockVel.lengthSq() < 0.8)) {
      const hit = detectCarCollision(car, carSpeed);
      if (hit) {
        triggerKnockdown(hit, electrics);
        hitEvent = hit;
      }
    }

    if (knocked) {
      knockTimer += dt;
      carriedWheel.visible = false;
      carriedTrim.visible = false;
      wrenchGroup.visible = false;
      scannerMesh.visible = false;
      sparkMat.opacity = 0;

      if (knockPhase === 'down') {
        // Ballistic launch + floor slide + garage wall bounce
        knockVel.y -= 14.5 * dt;
        root.position.x += knockVel.x * dt;
        root.position.y += knockVel.y * dt;
        root.position.z += knockVel.z * dt;

        // Bounce / clamp inside interior garage walls
        if (root.position.x > 8.2) { root.position.x = 8.2; knockVel.x = -Math.abs(knockVel.x) * 0.4; }
        else if (root.position.x < -8.2) { root.position.x = -8.2; knockVel.x = Math.abs(knockVel.x) * 0.4; }
        if (root.position.z > 10.2) { root.position.z = 10.2; knockVel.z = -Math.abs(knockVel.z) * 0.4; }
        else if (root.position.z < -10.2) { root.position.z = -10.2; knockVel.z = Math.abs(knockVel.z) * 0.4; }

        if (root.position.y <= floorY) {
          root.position.y = floorY;
          if (knockVel.y < -2.1) {
            knockVel.y = -knockVel.y * 0.28;
          } else {
            knockVel.y = 0;
          }
          const drag = Math.exp(-5.8 * dt);
          knockVel.x *= drag;
          knockVel.z *= drag;
        }

        const airborne = root.position.y > floorY + 0.05;
        pose.pelvisY = airborne ? 0.42 : 0.16;
        pose.pelvisRotX = fallDir * (Math.PI * 0.48);
        pose.pelvisRotZ = rollDir;
        pose.spineX = airborne ? -0.25 * fallDir : 0.05 * fallDir;
        pose.spineY = airborne ? Math.sin(elapsed * 14) * 0.2 : 0.12 * fallDir;
        pose.headX = -0.2 * fallDir;
        pose.headY = 0.25;
        pose.hipLX = airborne ? -0.7 : -0.15;
        pose.kneeLX = airborne ? 0.95 : 0.32;
        pose.hipRX = airborne ? 0.3 : 0.12;
        pose.kneeRX = airborne ? 0.65 : 0.18;
        pose.shLX = -1.9 + (airborne ? Math.sin(elapsed * 18) * 0.5 : 0);
        pose.shLZ = 0.65;
        pose.elbLX = -0.4;
        pose.shRX = -1.8 + (airborne ? Math.cos(elapsed * 18) * 0.5 : 0);
        pose.shRZ = -0.65;
        pose.elbRX = -0.45;

        // Transition to getting back up after lying still for ~2.1s
        const settled = !airborne && knockVel.x * knockVel.x + knockVel.z * knockVel.z < 0.08;
        if (settled && knockTimer > 2.2) {
          knockPhase = 'getup';
          knockTimer = 0;
        }
      } else {
        // Recover cleanly from floor -> kneeling -> standing -> resume work
        const p = clamp(knockTimer / 1.35, 0, 1);
        const s = p * p * (3 - 2 * p);
        root.position.y = floorY;
        if (p < 0.5) {
          const half = p * 2;
          pose.pelvisY = THREE.MathUtils.lerp(0.16, 0.58, half);
          pose.pelvisRotX = fallDir * (Math.PI * 0.48) * (1 - half);
          pose.pelvisRotZ = rollDir * (1 - half);
          pose.spineX = 0.42;
          pose.spineY = 0;
          pose.hipLX = -1.15;
          pose.kneeLX = 1.45;
          pose.hipRX = -0.35;
          pose.kneeRX = 1.25;
          pose.shLX = pose.shRX = -0.75;
          pose.shLZ = 0.25;
          pose.shRZ = -0.25;
          pose.elbLX = pose.elbRX = -0.6;
        } else {
          const half = (p - 0.5) * 2;
          pose.pelvisY = THREE.MathUtils.lerp(0.58, 0.92, half);
          pose.pelvisRotX = 0;
          pose.pelvisRotZ = 0;
          pose.spineX = 0.42 * (1 - half);
          pose.spineY = Math.sin(half * Math.PI * 3) * 0.15; // shake off the hit
          pose.headX = 0.08;
          pose.headY = Math.sin(half * Math.PI * 4) * 0.28;
          pose.hipLX = -1.15 * (1 - s);
          pose.kneeLX = 1.45 * (1 - s);
          pose.hipRX = -0.35 * (1 - s);
          pose.kneeRX = 1.25 * (1 - s);
          pose.shLX = -0.75 * (1 - half);
          pose.shRX = -0.75 * (1 - half);
          pose.shLZ = 0.14;
          pose.shRZ = -0.14;
          pose.elbLX = pose.elbRX = -0.35;
        }
        if (p >= 1) {
          knocked = false;
          knockPhase = 'none';
          pose.pelvisRotX = 0;
          pose.pelvisRotZ = 0;
          if (!userDriving) startStation(stationIdx + 1, car, electrics);
        }
      }

      applyPose(dt);
      return hitEvent;
    }

    pose.pelvisRotX = 0;
    pose.pelvisRotZ = 0;

    // When entering Drive while inside cockpit, cleanly exit to driver sill so car can drive & mechanic stays strikeable
    if (userDriving && (inCockpit || openedDoor || openedPanel)) {
      const hw = (car?.size?.width || 3.0) * 0.5;
      const sillW = showroomToWorld(hw + 0.78, -0.05, car);
      releaseOpenedCarParts(electrics);
      root.position.set(sillW.x, floorY, sillW.z);
      pathQueue = [];
    }

    if (queuedSlotId && !userDriving) {
      pickNextStation(car, electrics);
    }

    const st = STATIONS[stationIdx];
    const walking = !userDriving && pathQueue.length > 0;
    const carryingNow = !userDriving && heldPart !== null;

    carriedWheel.visible = heldPart === 'wheel';
    carriedTrim.visible = heldPart === 'trim';
    wrenchGroup.visible = !walking && !carryingNow && !userDriving && activeTool === 'wrench';
    scannerMesh.visible = !walking && !carryingNow && !userDriving && activeTool === 'scanner';

    if (userDriving) {
      // On foot in the garage watching the driver — can be driven into and knocked over!
      const carP = car?.rig?.position;
      const lookYaw = carP ? Math.atan2(carP.x - root.position.x, carP.z - root.position.z) : targetFaceYaw;
      root.position.y = floorY;
      root.rotation.y = dampAngle(root.rotation.y, lookYaw, 6, dt);
      pose.pelvisY = 0.92;
      pose.spineX = 0.04;
      pose.spineY = Math.sin(elapsed * 1.1) * 0.06;
      pose.headX = 0.03;
      pose.headY = Math.sin(elapsed * 1.3) * 0.1;
      pose.hipLX = pose.hipRX = pose.kneeLX = pose.kneeRX = 0;
      pose.shLX = -0.25;
      pose.shLZ = 0.18;
      pose.elbLX = -0.45;
      pose.shRX = -0.25;
      pose.shRZ = -0.18;
      pose.elbRX = -0.45;
      sparkMat.opacity = 0;
      applyPose(dt);
      return hitEvent;
    }

    if (walking) {
      root.position.y = floorY;
      inCockpit = false;
      isRevving = false;

      const wp = pathQueue[0];
      const dx = wp.x - root.position.x;
      const dz = wp.z - root.position.z;
      const dist = Math.hypot(dx, dz);
      const step = Math.min(dist, dt * 1.75);

      if (dist < 0.08) {
        pathQueue.shift();
      } else {
        root.position.x += (dx / dist) * step;
        root.position.z += (dz / dist) * step;
        root.rotation.y = dampAngle(root.rotation.y, Math.atan2(dx, dz), 9.5, dt);
      }

      walkPhase += dt * 7.2;
      const stride = Math.sin(walkPhase);
      const lift = Math.max(0, Math.cos(walkPhase));
      pose.pelvisY = 0.92 + Math.abs(Math.cos(walkPhase)) * 0.032;
      pose.spineX = carryingNow ? -0.04 : 0.06;
      pose.spineY = -stride * 0.07;
      pose.headX = 0.05;
      pose.headY = 0;

      pose.hipLX = stride * 0.55;
      pose.kneeLX = stride < 0 ? 0.45 * lift : 0.08;
      pose.hipRX = -stride * 0.55;
      pose.kneeRX = stride > 0 ? 0.45 * lift : 0.08;

      if (carryingNow) {
        pose.shLX = -0.82;
        pose.shLZ = 0.22;
        pose.elbLX = -0.78;
        pose.shRX = -0.82;
        pose.shRZ = -0.22;
        pose.elbRX = -0.78;
      } else {
        pose.shLX = -stride * 0.42;
        pose.shLZ = 0.14;
        pose.elbLX = -0.35;
        pose.shRX = stride * 0.42;
        pose.shRZ = -0.14;
        pose.elbRX = -0.35;
      }
      sparkMat.opacity = 0;
    } else {
      // Arrived at active work station
      stationElapsed += dt;
      workTimer -= dt;

      if (st.id === 'cockpit_rev') {
        const hw = (car?.size?.width || 3.0) * 0.5;
        const sillW = showroomToWorld(hw + 0.74, -0.05, car);
        const seatW = showroomToWorld(0.56, -0.12, car);
        const carForwardYaw = car ? car.rig.rotation.y - car.showroomYaw : 0;
        const t = stationElapsed;

        if (t < 0.85) {
          // Open driver door L
          if (openedDoor !== 'left') {
            electrics?.setDoor?.('left', true, 0);
            openedDoor = 'left';
          }
          inCockpit = false;
          isRevving = false;
          root.rotation.y = dampAngle(root.rotation.y, targetFaceYaw, 8, dt);
          pose.pelvisY = 0.92;
          pose.spineX = 0.1;
          pose.shRX = -0.95;
          pose.elbRX = -0.5;
          pose.shLX = -0.25;
          pose.elbLX = -0.35;
          pose.hipLX = pose.hipRX = pose.kneeLX = pose.kneeRX = 0;
        } else if (t < 1.8) {
          // Slide cleanly into driver bucket seat
          const p = clamp((t - 0.85) / 0.95, 0, 1);
          const s = p * p * (3 - 2 * p);
          root.position.x = THREE.MathUtils.lerp(sillW.x, seatW.x, s);
          root.position.z = THREE.MathUtils.lerp(sillW.z, seatW.z, s);
          root.position.y = THREE.MathUtils.lerp(floorY, (car?.rig?.position?.y ?? floorY) + 0.04, s);
          root.rotation.y = dampAngle(root.rotation.y, carForwardYaw, 7, dt);
          inCockpit = p > 0.65;
          isRevving = false;
          pose.pelvisY = THREE.MathUtils.lerp(0.92, 0.52, s);
          pose.spineX = 0.06;
          pose.hipLX = pose.hipRX = -1.32 * s;
          pose.kneeLX = pose.kneeRX = 1.42 * s;
          pose.shLX = -1.05 * s;
          pose.shRX = -1.05 * s;
          pose.elbLX = pose.elbRX = -0.55 * s;
        } else if (t < 5.75) {
          // Seated inside cockpit with door closed, revving engine in throttle bursts!
          if (openedDoor === 'left') {
            electrics?.setDoor?.('left', false, 0);
            openedDoor = null;
          }
          root.position.set(seatW.x, (car?.rig?.position?.y ?? floorY) + 0.04, seatW.z);
          root.rotation.y = dampAngle(root.rotation.y, carForwardYaw, 10, dt);
          inCockpit = true;
          const rt = t - 1.8;
          isRevving = (rt > 0.55 && rt < 1.35) || (rt > 1.85 && rt < 2.55) || (rt > 2.95 && rt < 3.65);

          pose.pelvisY = 0.52;
          pose.spineX = isRevving ? -0.05 : 0.04;
          pose.spineY = Math.sin(elapsed * 2.1) * 0.05;
          pose.headX = isRevving ? -0.04 : 0.02;
          pose.headY = Math.sin(elapsed * 1.4) * 0.1;
          pose.hipLX = -1.32;
          pose.kneeLX = 1.42;
          // Right foot presses accelerator pedal during rev bursts
          pose.hipRX = isRevving ? -1.42 : -1.32;
          pose.kneeRX = isRevving ? 1.56 : 1.42;
          pose.shLX = -1.12;
          pose.shLZ = 0.12;
          pose.elbLX = -0.52;
          pose.shRX = -1.12;
          pose.shRZ = -0.12;
          pose.elbRX = -0.52;
        } else if (t < 6.45) {
          // Stop revving and open door to step out
          isRevving = false;
          if (openedDoor !== 'left') {
            electrics?.setDoor?.('left', true, 0);
            openedDoor = 'left';
          }
          pose.pelvisY = 0.54;
        } else {
          // Step back out onto floor beside sill & close door
          inCockpit = false;
          isRevving = false;
          const p = clamp((t - 6.45) / 0.9, 0, 1);
          const s = p * p * (3 - 2 * p);
          root.position.x = THREE.MathUtils.lerp(seatW.x, sillW.x, s);
          root.position.z = THREE.MathUtils.lerp(seatW.z, sillW.z, s);
          root.position.y = THREE.MathUtils.lerp((car?.rig?.position?.y ?? floorY) + 0.04, floorY, s);
          root.rotation.y = dampAngle(root.rotation.y, targetFaceYaw, 7, dt);
          pose.pelvisY = THREE.MathUtils.lerp(0.54, 0.92, s);
          pose.hipLX = pose.hipRX = -1.32 * (1 - s);
          pose.kneeLX = pose.kneeRX = 1.42 * (1 - s);
          if (p >= 0.92 && openedDoor === 'left') {
            electrics?.setDoor?.('left', false, 0);
            openedDoor = null;
          }
        }
        sparkMat.opacity = 0;
      } else {
        // Non-cockpit station: open/close door/hood/hatch or clip held car part + work
        root.rotation.y = dampAngle(root.rotation.y, targetFaceYaw, 7.5, dt);

        if (st.openPanel && stationElapsed > 0.45 && workTimer > 0.7 && openedPanel !== st.openPanel) {
          electrics?.setPanel?.(st.openPanel, true, 0);
          openedPanel = st.openPanel;
        } else if (st.openPanel && workTimer <= 0.7 && openedPanel === st.openPanel) {
          electrics?.setPanel?.(st.openPanel, false, 0);
          openedPanel = null;
        }

        if (st.openDoor && stationElapsed > 0.4 && workTimer > 0.65 && openedDoor !== st.openDoor) {
          electrics?.setDoor?.(st.openDoor, true, 0);
          openedDoor = st.openDoor;
        } else if (st.openDoor && workTimer <= 0.65 && openedDoor === st.openDoor) {
          electrics?.setDoor?.(st.openDoor, false, 0);
          openedDoor = null;
        }

        // Clip carried part onto the car hub/nose after pressing it into place (~1.4s in)
        if (st.clipPart && heldPart === st.clipPart) {
          const push = clamp(stationElapsed / 1.35, 0, 1);
          carriedWheel.position.z = 0.44 + push * 0.24;
          carriedTrim.position.z = 0.42 + push * 0.22;
          if (stationElapsed >= 1.35) {
            heldPart = null;
            carriedWheel.position.z = 0.44;
            carriedTrim.position.z = 0.42;
          }
        }

        const workPulse = Math.sin(elapsed * 8.5);
        const slowSway = Math.sin(elapsed * 1.9);
        const wrenchBurst = !carryingNow && activeTool === 'wrench' && Math.sin(elapsed * 2.2) > 0.25;
        sparkMat.opacity = wrenchBurst ? clamp(Math.sin(elapsed * 32) * 0.5 + 0.5, 0, 0.85) : 0;

        if (carryingNow) {
          // Pressing held wheel/trim against mount before snapping it in
          pose.pelvisY = activeMode === 'kneel' ? 0.58 : 0.90;
          pose.spineX = 0.24;
          pose.spineY = slowSway * 0.08;
          pose.headX = -0.1;
          pose.headY = 0;
          pose.hipLX = activeMode === 'kneel' ? -1.25 : -0.1;
          pose.kneeLX = activeMode === 'kneel' ? 1.45 : 0.12;
          pose.hipRX = activeMode === 'kneel' ? -0.55 : 0.08;
          pose.kneeRX = activeMode === 'kneel' ? 1.55 : 0.04;
          pose.shLX = -1.05;
          pose.shLZ = 0.18;
          pose.elbLX = -0.55;
          pose.shRX = -1.05;
          pose.shRZ = -0.18;
          pose.elbRX = -0.55;
        } else if (activeMode === 'kneel') {
          pose.pelvisY = 0.56;
          pose.spineX = 0.24;
          pose.spineY = slowSway * 0.1;
          pose.headX = -0.08 + slowSway * 0.05;
          pose.headY = slowSway * 0.14;
          pose.hipLX = -1.25;
          pose.kneeLX = 1.45;
          pose.hipRX = -0.55;
          pose.kneeRX = 1.55;
          pose.shLX = -0.45;
          pose.shLZ = 0.2;
          pose.elbLX = -0.7;
          pose.shRX = -0.95 + (wrenchBurst ? workPulse * 0.08 : 0);
          pose.shRZ = -0.18;
          pose.elbRX = -0.65 + (wrenchBurst ? workPulse * 0.1 : 0);
        } else if (activeMode === 'lean') {
          pose.pelvisY = 0.90;
          pose.spineX = 0.38;
          pose.spineY = slowSway * 0.12;
          pose.headX = -0.16;
          pose.headY = slowSway * 0.18;
          pose.hipLX = -0.12;
          pose.kneeLX = 0.18;
          pose.hipRX = 0.08;
          pose.kneeRX = 0.05;
          pose.shLX = -0.78 + slowSway * 0.08;
          pose.shLZ = 0.16;
          pose.elbLX = -0.65;
          pose.shRX = -1.1 + (wrenchBurst ? workPulse * 0.12 : slowSway * 0.1);
          pose.shRZ = -0.14;
          pose.elbRX = -0.52 + (wrenchBurst ? workPulse * 0.14 : 0);
        } else if (activeMode === 'reach') {
          pose.pelvisY = 0.92;
          pose.spineX = -0.05;
          pose.spineY = slowSway * 0.16;
          pose.headX = -0.22;
          pose.headY = slowSway * 0.2;
          pose.hipLX = pose.hipRX = pose.kneeLX = pose.kneeRX = 0;
          pose.shLX = -0.72;
          pose.shLZ = 0.18;
          pose.elbLX = -0.82;
          pose.shRX = -1.75 + slowSway * 0.15;
          pose.shRZ = -0.12;
          pose.elbRX = -0.38;
        } else {
          pose.pelvisY = 0.92;
          pose.spineX = 0.12;
          pose.spineY = slowSway * 0.14;
          pose.headX = 0.08;
          pose.headY = slowSway * 0.16;
          pose.hipLX = -0.06;
          pose.kneeLX = 0.08;
          pose.hipRX = 0.06;
          pose.kneeRX = 0.04;
          pose.shLX = activeTool === 'scanner' ? -0.78 : -0.55;
          pose.shLZ = 0.18;
          pose.elbLX = activeTool === 'scanner' ? -0.88 : -0.65;
          pose.shRX = -0.95 + (wrenchBurst ? workPulse * 0.1 : slowSway * 0.12);
          pose.shRZ = -0.14;
          pose.elbRX = -0.75 + (wrenchBurst ? workPulse * 0.15 : 0);
        }
      }

      if (workTimer <= 0) {
        pickNextStation(car, electrics);
      }
    }

    wrenchBit.rotation.y = elapsed * 14;
    applyPose(dt);
    return hitEvent;
  }

  function dispose() {
    scene.remove(root);
    scene.remove(cartGroup);
    const mats = new Set();
    const geos = new Set();
    for (const g of [root, cartGroup]) {
      g.traverse((o) => {
        if (!o.isMesh) return;
        if (o.geometry) geos.add(o.geometry);
        if (Array.isArray(o.material)) o.material.forEach((m) => m && mats.add(m));
        else if (o.material) mats.add(o.material);
      });
    }
    geos.forEach((geo) => geo.dispose());
    mats.forEach((mat) => mat.dispose());
  }

  startStation(0, null, null);

  return {
    root,
    cart: cartGroup,
    update,
    attendSlot,
    dispose,
    get station() {
      return STATIONS[stationIdx]?.id;
    },
    get inCockpit() {
      return inCockpit;
    },
    get isRevving() {
      return isRevving;
    },
    get heldPart() {
      return heldPart;
    },
    get isKnocked() {
      return knocked;
    },
  };
}
