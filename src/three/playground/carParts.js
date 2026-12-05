import * as THREE from 'three';

/* ─────────────────────────────────────────────────────────────
   Reads the car's named parts and per-unit lighting wiring.

   Every light unit (headlamp_L/R, taillamp_L/R) carries its own
   wiring inside the GLB:
     • custom metadata in node.userData.lamp_wiring specifying which
       materials/meshes belong to indicator, drl, headlamp, tail,
       brake, or reverse (plus optional colors & anchor offsets)
     • child anchor empties (anchor_beam, anchor_glow_indicator,
       anchor_glow_tail, anchor_glow_reverse) positioned in the
       light unit's local space

   When any light part is swapped at runtime, readLightUnitWiring()
   re-reads that unit's wiring directly in car.body local space so
   carElectrics.rewire() updates spots, glow cards, and emissives.
   ───────────────────────────────────────────────────────────── */

const SIDES = { L: 'left', R: 'right' };
const DOOR_OPEN_ANGLE = THREE.MathUtils.degToRad(64);
const BONNET_OPEN_ANGLE = THREE.MathUtils.degToRad(50);
const HATCH_OPEN_ANGLE = -THREE.MathUtils.degToRad(54);
export const WHEEL_TAGS = ['FL', 'FR', 'RL', 'RR'];
export const CAR_PART_NAMES = [
  'bonnet',
  'caliper_FL',
  'caliper_FR',
  'caliper_RL',
  'caliper_RR',
  'chassis',
  'diffuser',
  'door_L',
  'door_R',
  'front_bumper',
  'glass',
  'headlamp_L',
  'headlamp_R',
  'interior',
  'mirror_L',
  'mirror_R',
  'plate_front',
  'plate_rear',
  'rear_bumper',
  'rear_hatch',
  'shell',
  'side_intake_L',
  'side_intake_R',
  'taillamp_L',
  'taillamp_R',
  'wheel_FL',
  'wheel_FR',
  'wheel_RL',
  'wheel_RR',
  'wing',
];

const DEFAULT_ROLES = {
  headlamp: { lamp_indicator: 'indicator', lamp_drl: 'drl', lamp_head: 'headlamp' },
  taillamp: { lamp_indicator: 'rearIndicator', lamp_tail: 'tail', lamp_brake: 'brake', lamp_reverse: 'reverse' },
};

function find(root, name) {
  return root.getObjectByName(name) ?? null;
}

function findAnchor(root, baseName) {
  const exact = root.getObjectByName(baseName);
  if (exact) return exact;
  let match = null;
  root.traverse((o) => {
    if (!match && o.name && o.name.startsWith(baseName)) match = o;
  });
  return match;
}

function parseWiringMeta(node) {
  let raw = node?.userData?.lamp_wiring;
  if (!raw && node) {
    node.traverse((ch) => {
      if (!raw && ch.userData?.lamp_wiring) raw = ch.userData.lamp_wiring;
    });
  }
  if (!raw) return null;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return typeof raw === 'object' ? raw : null;
}

function inferGroupFromNames(unitKind, matName = '', meshName = '') {
  const s = `${matName} ${meshName}`.toLowerCase();
  if (s.includes('indicator') || s.includes('blinker') || s.includes('turn')) {
    return unitKind === 'taillamp' ? 'rearIndicator' : 'indicator';
  }
  if (unitKind === 'headlamp') {
    if (s.includes('drl') || s.includes('daytime')) return 'drl';
    if (s.includes('head') || s.includes('beam') || s.includes('projector')) return 'headlamp';
  } else {
    if (s.includes('reverse') || s.includes('backup')) return 'reverse';
    if (s.includes('brake') || s.includes('stop')) return 'brake';
    if (s.includes('tail') || s.includes('running')) return 'tail';
  }
  return null;
}

function toBodySpace(point, sourceNode, bodyNode) {
  sourceNode.updateMatrixWorld(true);
  const world = point.clone().applyMatrix4(sourceNode.matrixWorld);
  if (bodyNode) {
    bodyNode.updateMatrixWorld(true);
    bodyNode.worldToLocal(world);
  }
  return world;
}

/**
 * Extracts cloned lamp materials and body-space anchor positions from
 * a single light unit node (headlamp_L/R or taillamp_L/R).
 */
export function readLightUnitWiring(node, slotId, bodyNode = null) {
  const side = slotId.endsWith('_L') ? 'left' : 'right';
  const tag = side === 'left' ? 'L' : 'R';
  const defaultUnit = slotId.startsWith('taillamp') ? 'taillamp' : 'headlamp';
  if (!node) {
    return {
      unit: defaultUnit,
      side,
      segments: { indicator: [], rearIndicator: [], tail: [], brake: [], reverse: [], drl: [], headlamp: [] },
      anchors: {},
      beamColor: null,
    };
  }

  const meta = parseWiringMeta(node);
  const unit = meta?.unit || defaultUnit;
  const declaredLamps = meta?.lamps || {};

  // Build lookup: material/mesh selector → list of electrical groups it drives.
  const matchers = [];
  for (const [group, spec] of Object.entries(declaredLamps)) {
    const cfg = typeof spec === 'string' ? { material: spec } : spec || {};
    matchers.push({ group, material: cfg.material, mesh: cfg.mesh, color: cfg.color || null });
  }

  const segments = { indicator: [], rearIndicator: [], tail: [], brake: [], reverse: [], drl: [], headlamp: [] };
  const copies = new Map(); // origMat -> clonedMat
  const attachedGroups = new Map(); // clonedMat -> Set<group>

  node.updateMatrixWorld(true);
  node.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const nextMats = mats.map((orig) => {
      if (!orig) return orig;
      const groups = [];
      let overrideColor = null;

      for (const m of matchers) {
        const matOk = m.material ? orig.name === m.material || orig.name.startsWith(`${m.material}_`) : false;
        const meshOk = m.mesh ? o.name === m.mesh || o.name.includes(m.mesh) : false;
        if ((m.material && matOk) || (m.mesh && meshOk)) {
          groups.push(m.group);
          if (m.color) overrideColor = m.color;
        }
      }

      if (groups.length === 0) {
        const roleGroup = DEFAULT_ROLES[unit]?.[orig.name] || inferGroupFromNames(unit, orig.name, o.name);
        if (roleGroup) groups.push(roleGroup);
      }

      if (groups.length === 0) return orig;

      let cloned = copies.get(orig);
      if (!cloned) {
        cloned = orig.clone();
        cloned.name = `${orig.name}_${tag}`;
        if (overrideColor && cloned.emissive) {
          cloned.emissive.setRGB(overrideColor[0], overrideColor[1], overrideColor[2]);
        }
        copies.set(orig, cloned);
        attachedGroups.set(cloned, new Set());
      }
      const seen = attachedGroups.get(cloned);
      for (const g of groups) {
        if (!seen.has(g) && segments[g]) {
          seen.add(g);
          segments[g].push(cloned);
        }
      }
      return cloned;
    });
    o.material = Array.isArray(o.material) ? nextMats : nextMats[0];
  });

  // Resolve emitter / glow anchor positions in car.body local coordinates.
  const anchors = {};
  const resolveAnchor = (childName, metaKey, fallbackLocal) => {
    const child = findAnchor(node, childName);
    if (child) {
      child.updateMatrixWorld(true);
      const w = child.getWorldPosition(new THREE.Vector3());
      if (bodyNode) {
        bodyNode.updateMatrixWorld(true);
        bodyNode.worldToLocal(w);
      }
      return w;
    }
    const localCoords = meta?.anchors?.[metaKey];
    if (Array.isArray(localCoords) && localCoords.length === 3) {
      return toBodySpace(new THREE.Vector3(...localCoords), node, bodyNode);
    }
    return toBodySpace(fallbackLocal, node, bodyNode);
  };

  // Fallback bounding box in unit-local space for third-party uploaded parts without anchors
  const unitBox = new THREE.Box3();
  const tmpPt = new THREE.Vector3();
  node.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    o.geometry.computeBoundingBox();
    const bb = o.geometry.boundingBox;
    if (bb) {
      tmpPt.copy(bb.min).applyMatrix4(o.matrixWorld);
      unitBox.expandByPoint(node.worldToLocal(tmpPt.clone()));
      tmpPt.copy(bb.max).applyMatrix4(o.matrixWorld);
      unitBox.expandByPoint(node.worldToLocal(tmpPt.clone()));
    }
  });
  const ctr = unitBox.isEmpty() ? new THREE.Vector3() : unitBox.getCenter(new THREE.Vector3());

  if (unit === 'headlamp') {
    anchors.beam = resolveAnchor(
      'anchor_beam',
      'beam',
      new THREE.Vector3(ctr.x, ctr.y, (unitBox.isEmpty() ? -0.35 : unitBox.min.z - 0.35))
    );
  } else {
    const rearZ = unitBox.isEmpty() ? 0.25 : unitBox.max.z + 0.04;
    const xSign = side === 'left' ? -1 : 1;
    anchors.glow_indicator = resolveAnchor(
      'anchor_glow_indicator',
      'glow_indicator',
      new THREE.Vector3(ctr.x + xSign * 0.1, ctr.y, rearZ)
    );
    anchors.glow_tail = resolveAnchor('anchor_glow_tail', 'glow_tail', new THREE.Vector3(ctr.x, ctr.y, rearZ));
    anchors.glow_reverse = resolveAnchor(
      'anchor_glow_reverse',
      'glow_reverse',
      new THREE.Vector3(ctr.x - xSign * 0.1, ctr.y, rearZ)
    );
  }

  return {
    unit,
    side,
    segments,
    anchors,
    beamColor: Array.isArray(meta?.beamColor) ? new THREE.Color(...meta.beamColor) : null,
  };
}

/** Collects lamp materials and anchors across all currently mounted light units. */
export function collectCarLighting(partsMap, modelRoot, bodyNode = null) {
  const lights = {
    indicator: { left: [], right: [] },
    rearIndicator: { left: [], right: [] },
    tail: { left: [], right: [] },
    brake: { left: [], right: [] },
    reverse: { left: [], right: [] },
    drl: [],
    headlamp: [],
  };

  const headlamps = [new THREE.Vector3(), new THREE.Vector3()];
  const beamColors = [null, null];
  const rearLamps = {
    indicator: [new THREE.Vector3(), new THREE.Vector3()],
    tail: [new THREE.Vector3(), new THREE.Vector3()],
    reverse: [new THREE.Vector3(), new THREE.Vector3()],
  };

  ['L', 'R'].forEach((tag, i) => {
    const side = SIDES[tag];
    const head = partsMap[`headlamp_${tag}`] || find(modelRoot, `headlamp_${tag}`);
    const hw = readLightUnitWiring(head, `headlamp_${tag}`, bodyNode);
    lights.indicator[side].push(...hw.segments.indicator);
    lights.drl.push(...hw.segments.drl);
    lights.headlamp.push(...hw.segments.headlamp);
    if (hw.anchors.beam) headlamps[i].copy(hw.anchors.beam);
    beamColors[i] = hw.beamColor;

    const tail = partsMap[`taillamp_${tag}`] || find(modelRoot, `taillamp_${tag}`);
    const tw = readLightUnitWiring(tail, `taillamp_${tag}`, bodyNode);
    lights.rearIndicator[side].push(...tw.segments.rearIndicator);
    lights.tail[side].push(...tw.segments.tail);
    lights.brake[side].push(...tw.segments.brake);
    lights.reverse[side].push(...tw.segments.reverse);
    if (tw.anchors.glow_indicator) rearLamps.indicator[i].copy(tw.anchors.glow_indicator);
    if (tw.anchors.glow_tail) rearLamps.tail[i].copy(tw.anchors.glow_tail);
    if (tw.anchors.glow_reverse) rearLamps.reverse[i].copy(tw.anchors.glow_reverse);
  });

  const rearNode = find(modelRoot, 'anchor_rear_light');
  let rear;
  if (rearNode) {
    rearNode.updateMatrixWorld(true);
    rear = rearNode.getWorldPosition(new THREE.Vector3());
    if (bodyNode) {
      bodyNode.updateMatrixWorld(true);
      bodyNode.worldToLocal(rear);
    }
  } else {
    rear = rearLamps.tail[0].clone().add(rearLamps.tail[1]).multiplyScalar(0.5);
    rear.z += 0.4;
  }

  return {
    lights,
    anchors: { headlamps, beamColors, rear, rearLamps },
  };
}

/**
 * @param model     the normalised gltf.scene (rig/body still at identity)
 * @param bodyNode  optional car.body group (transforms anchors into car.body space)
 */
export function readCarParts(model, bodyNode = null) {
  model.updateMatrixWorld(true);
  const parts = {};
  for (const name of CAR_PART_NAMES) {
    const node = find(model, name);
    if (node) parts[name] = node;
  }

  const doors = Object.entries(SIDES)
    .map(([tag, side]) => ({ side, hinge: parts[`door_${tag}`] ?? null }))
    .filter((d) => d.hinge)
    // Swinging out: the rear edge moves away from the car.
    .map((d) => ({ ...d, openAngle: (d.side === 'left' ? -1 : 1) * DOOR_OPEN_ANGLE }));

  const panels = [
    parts.bonnet ? { id: 'bonnet', hinge: parts.bonnet, axis: 'x', openAngle: BONNET_OPEN_ANGLE } : null,
    parts.rear_hatch ? { id: 'rearHatch', hinge: parts.rear_hatch, axis: 'x', openAngle: HATCH_OPEN_ANGLE } : null,
  ].filter(Boolean);

  const { lights, anchors } = collectCarLighting(parts, model, bodyNode);

  return {
    parts,
    lights,
    doors,
    panels,
    anchors,
  };
}
