import * as THREE from 'three';

/* ─────────────────────────────────────────────────────────────
   Finds the car's parts by name. The GLB is built offline by
   tools/blender/split_car.py (see tools/blender/README.md), which
   gives every part its own named node with its origin at the
   mounting point and identity rotation:

     door_L / door_R          origin on the hinge; mirror_* ride on them
     wheel_FL … wheel_RR      origin at the hub; spin about local X
     caliper_FL … caliper_RR  same origin; steer with the wheel, don't spin
     headlamp_L/R, taillamp_L/R   lamp units; what lights up is told
                              by material role (lamp_indicator, …)
     anchor_*                 empties: light sources and glow cards

   A part can be swapped for any node with the same name and
   pivot; nothing here depends on this particular model's shape.

   Must run after scale normalisation (anchors are read in model
   space, with the rig still at identity) and BEFORE materials are
   cloned for the hologram, so the per-lamp materials made here
   join both material sets.
   ───────────────────────────────────────────────────────────── */

const SIDES = { L: 'left', R: 'right' };
const DOOR_OPEN_ANGLE = THREE.MathUtils.degToRad(64);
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

// Lamp unit → material role → electrics group.
const LAMP_ROLES = {
  headlamp: { lamp_indicator: 'indicator', lamp_drl: 'drl', lamp_head: 'headlamp' },
  taillamp: { lamp_indicator: 'rearIndicator', lamp_tail: 'tail', lamp_reverse: 'reverse' },
};
const PER_SIDE = new Set(['indicator', 'rearIndicator', 'tail', 'reverse']);

function find(model, name) {
  const node = model.getObjectByName(name);
  if (!node) console.warn(`[car] the model has no "${name}" part`);
  return node ?? null;
}

/**
 * Gives each lamp unit its own copy of its lamp materials, so left
 * and right (and tail / brake / reverse) can be lit independently.
 */
function collectLamps(model) {
  const lights = {
    indicator: { left: [], right: [] },
    rearIndicator: { left: [], right: [] },
    tail: { left: [], right: [] },
    reverse: { left: [], right: [] },
    drl: [],
    headlamp: [],
  };
  for (const [unit, roles] of Object.entries(LAMP_ROLES)) {
    for (const [tag, side] of Object.entries(SIDES)) {
      const node = find(model, `${unit}_${tag}`);
      if (!node) continue;
      const copies = new Map();
      node.traverse((o) => {
        if (!o.isMesh || Array.isArray(o.material)) return;
        const group = roles[o.material.name];
        if (!group) return;
        if (!copies.has(o.material)) {
          const mat = o.material.clone();
          mat.name = `${o.material.name}_${tag}`;
          copies.set(o.material, mat);
          (PER_SIDE.has(group) ? lights[group][side] : lights[group]).push(mat);
        }
        o.material = copies.get(o.material);
      });
    }
  }
  return lights;
}

/**
 * @param model  the normalised gltf.scene (rig/body still at identity)
 */
export function readCarParts(model) {
  model.updateMatrixWorld(true);
  const anchor = (name) => {
    const node = find(model, name);
    return node ? node.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3();
  };
  const pair = (name) => [anchor(`${name}_L`), anchor(`${name}_R`)];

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

  return {
    parts,
    lights: collectLamps(model),
    doors,
    anchors: {
      headlamps: pair('anchor_beam'),
      rear: anchor('anchor_rear_light'),
      rearLamps: {
        indicator: pair('anchor_glow_indicator'),
        tail: pair('anchor_glow_tail'),
        reverse: pair('anchor_glow_reverse'),
      },
    },
  };
}
