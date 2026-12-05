import * as THREE from 'three';
import { angleDelta, clamp, damp, dampAngle, dampFactor, easeInOutCubic } from './math';

/* ─────────────────────────────────────────────────────────────
   Camera director — a small state machine on top of OrbitControls.

   Modes
     intro      slow establishing orbit while the car materialises
     free       user orbits freely (after any fly-to)
     turntable  auto-orbit that eases in/out and pauses while dragging
     driveIdle  wide establishing shot, waiting for the first keypress
     chase      lazy chase cam that swings in behind the car

   Fly-to moves arc around the subject (spherical interpolation
   with a slight dolly-out mid-move) instead of travelling in a
   straight line, so going from Front to Rear swings around the
   car rather than cutting through it.

   Preset positions are authored in the car's showroom frame and
   transformed by the car's current pose, so "Front" always means
   the car's front, wherever it has been driven.
   ───────────────────────────────────────────────────────────── */

const UP = new THREE.Vector3(0, 1, 0);

// Showroom frame: car at origin facing +Z.
export const VIEW_PRESETS = {
  front: { pos: [0, 1.2, 7.5], look: [0, 0.5, 0] },
  side: { pos: [7.5, 1.2, 0], look: [0, 0.5, 0] },
  rear: { pos: [0, 1.8, -7.5], look: [0, 0.5, 0] },
  // Slightly off-vertical: OrbitControls clamps the polar angle,
  // and a perfect top-down would be snapped mid-move.
  top: { pos: [0, 9, 1.9], look: [0, 0, 0] },
  // Establishing shot behind the car looking straight out the hangar bay onto the runway.
  drive: { pos: [-2.8, 3.4, -9.5], look: [0, 0.7, 10], world: true },
  // Left-wall parts storage bay & rotating inspection pedestal.
  storage: { pos: [-2.2, 2.25, 3.8], look: [-7.7, 1.0, -0.3], fixedRoom: true },
};

// Automatic part framing presets authored in the same showroom frame as VIEW_PRESETS.
export const SLOT_VIEW_PRESETS = {
  front_bumper: { pos: [-1.45, 0.72, 5.45], look: [0, 0.16, 2.4] },
  plate_front: { pos: [0.65, 0.55, 4.95], look: [0, 0.12, 2.7] },
  bonnet: { pos: [-1.75, 1.85, 4.25], look: [0, 0.92, 1.1] },
  headlamp_L: { pos: [2.25, 0.85, 4.45], look: [1.05, 0.44, 2.1] },
  headlamp_R: { pos: [-2.25, 0.85, 4.45], look: [-1.05, 0.44, 2.1] },
  wing: { pos: [1.65, 1.48, -5.6], look: [0, 0.76, -3.1] },
  rear_hatch: { pos: [1.8, 1.92, -4.5], look: [0, 1.0, -1.6] },
  rear_bumper: { pos: [-1.55, 0.78, -5.5], look: [0, 0.28, -2.6] },
  diffuser: { pos: [1.35, 0.52, -5.45], look: [0, 0.14, -2.9] },
  plate_rear: { pos: [-0.65, 0.7, -4.95], look: [0, 0.22, -2.7] },
  taillamp_L: { pos: [2.35, 0.92, -4.65], look: [1.05, 0.48, -2.5] },
  taillamp_R: { pos: [-2.35, 0.92, -4.65], look: [-1.05, 0.48, -2.5] },
  side_intake_L: { pos: [4.2, 0.78, 0.25], look: [1.35, 0.36, -1.1] },
  side_intake_R: { pos: [-4.2, 0.78, 0.25], look: [-1.35, 0.36, -1.1] },
  mirror_L: { pos: [3.65, 1.18, 2.45], look: [1.28, 0.74, 0.82] },
  mirror_R: { pos: [-3.65, 1.18, 2.45], look: [-1.28, 0.74, 0.82] },
  door_L: { pos: [4.85, 1.12, 1.2], look: [1.18, 0.45, 0.2] },
  door_R: { pos: [-4.85, 1.12, 1.2], look: [-1.18, 0.45, 0.2] },
  wheel_FL: { pos: [3.95, 0.58, 2.9], look: [1.25, 0.16, 1.85] },
  wheel_FR: { pos: [-3.95, 0.58, 2.9], look: [-1.25, 0.16, 1.85] },
  wheel_RL: { pos: [3.95, 0.58, -0.8], look: [1.25, 0.16, -1.85] },
  wheel_RR: { pos: [-3.95, 0.58, -0.8], look: [-1.25, 0.16, -1.85] },
  caliper_FL: { pos: [3.65, 0.52, 2.75], look: [1.25, 0.16, 1.85] },
  caliper_FR: { pos: [-3.65, 0.52, 2.75], look: [-1.25, 0.16, 1.85] },
  caliper_RL: { pos: [3.65, 0.52, -0.95], look: [1.25, 0.16, -1.85] },
  caliper_RR: { pos: [-3.65, 0.52, -0.95], look: [-1.25, 0.16, -1.85] },
  shell: { pos: [5.4, 1.85, 5.2], look: [0, 0.5, 0] },
  glass: { pos: [4.2, 2.05, 3.6], look: [0, 0.75, 0] },
};

const CHASE = { radius: 9.8, phi: 1.15, lookAhead: 2.2, lookHeight: 0.5, holdAfterInput: 1.4 };
const TURNTABLE = { radius: 8, height: 2, speed: 0.35 };

export function createCameraRig({ camera, controls, bounds, worldBounds = null, reducedMotion = false, onModeChange }) {
  let mode = 'intro';
  let now = 0;
  let dragging = false;
  let lastUserInput = -Infinity;
  let turntableOmega = 0;
  let trauma = 0; // screen-shake energy, 0..1
  let baseMaxDistance = controls.maxDistance;
  let fovOffset = 0;
  let fovTarget = 0;
  let radiusOffset = 0;
  let radiusTarget = 0;

  const tween = {
    active: false,
    t: 0,
    duration: 1,
    next: 'free',
    fromPos: new THREE.Vector3(),
    fromLook: new THREE.Vector3(),
    toPos: new THREE.Vector3(),
    toLook: new THREE.Vector3(),
    fromSph: new THREE.Spherical(),
    toSph: new THREE.Spherical(),
  };

  const tmp = new THREE.Vector3();
  const tmp2 = new THREE.Vector3();
  const offset = new THREE.Vector3();
  const sph = new THREE.Spherical();
  const shakeOffset = new THREE.Vector3();

  const setMode = (m) => {
    if (m === mode) return;
    mode = m;
    const driving = m === 'chase' || m === 'driveIdle';
    controls.enablePan = !driving;
    controls.maxDistance = driving ? Math.max(16, baseMaxDistance) : baseMaxDistance;
    onModeChange?.(m);
  };

  const onStart = () => {
    dragging = true;
    lastUserInput = now;
    if (tween.active) {
      // The user grabbed the camera mid-move: stop flying, keep the
      // destination mode (e.g. turntable still turns once released).
      tween.active = false;
      setMode(tween.next);
    } else if (mode === 'intro') {
      setMode('free');
    }
  };
  const onEnd = () => {
    dragging = false;
    lastUserInput = now;
  };
  controls.addEventListener('start', onStart);
  controls.addEventListener('end', onEnd);

  function clampToRoom(v, car = null) {
    const outsideGarage =
      !!worldBounds &&
      (v.z > bounds.halfD - 1.5 ||
        Math.abs(v.x) > bounds.halfW ||
        (car && (car.rig.position.z > bounds.halfD - 4.5 || Math.abs(car.rig.position.x) > bounds.halfW)));
    if (outsideGarage) {
      v.x = clamp(v.x, worldBounds.minX, worldBounds.maxX);
      v.z = clamp(v.z, worldBounds.minZ, worldBounds.maxZ);
      v.y = clamp(v.y, bounds.floorY + 0.25, worldBounds.maxY);
      return v;
    }
    v.x = clamp(v.x, -bounds.halfW + 0.4, bounds.halfW - 0.4);
    v.z = clamp(v.z, -bounds.halfD + 0.4, bounds.halfD - 0.4);
    v.y = clamp(v.y, bounds.floorY + 0.15, bounds.ceilingY - 0.3);
    return v;
  }

  /** Showroom-frame point → world, following the car's pose (and lift elevation). */
  function fromCarFrame(out, p, car) {
    out.set(p[0] ?? p.x, p[1] ?? p.y, p[2] ?? p.z);
    if (car) {
      out.applyAxisAngle(UP, car.rig.rotation.y - car.showroomYaw);
      out.x += car.rig.position.x;
      out.y += car.rig.position.y - bounds.floorY;
      out.z += car.rig.position.z;
    }
    return out;
  }

  function carCenter(out, car) {
    if (!car) return out.set(0, 0.4, 0);
    return out.set(car.rig.position.x, car.rig.position.y + car.size.height * 0.45, car.rig.position.z);
  }

  function flyTo(pos, look, next, car = null) {
    tween.fromPos.copy(camera.position);
    tween.fromLook.copy(controls.target);
    tween.toPos.copy(clampToRoom(pos, car));
    tween.toLook.copy(look);
    tween.fromSph.setFromVector3(tmp.subVectors(tween.fromPos, tween.fromLook));
    tween.toSph.setFromVector3(tmp.subVectors(tween.toPos, tween.toLook));
    const travel =
      tween.fromSph.radius * Math.abs(angleDelta(tween.fromSph.theta, tween.toSph.theta)) +
      tween.fromPos.distanceTo(tween.toPos) * 0.5;
    tween.duration = reducedMotion ? 0.35 : clamp(0.7 + travel * 0.07, 0.9, 2.0);
    tween.t = 0;
    tween.next = next;
    tween.active = true;
    setMode(next === 'turntable' ? 'free' : next);
  }

  function stepTween(dt) {
    tween.t = Math.min(1, tween.t + dt / tween.duration);
    const e = easeInOutCubic(tween.t);
    const look = tmp2.lerpVectors(tween.fromLook, tween.toLook, e);
    const a = tween.fromSph;
    const b = tween.toSph;
    // Dolly out a little mid-move for a more cinematic arc.
    const lift = reducedMotion ? 0 : Math.sin(Math.PI * e) * 0.12 * (a.radius + b.radius) * 0.5;
    sph.set(
      THREE.MathUtils.lerp(a.radius, b.radius, e) + lift,
      THREE.MathUtils.lerp(a.phi, b.phi, e),
      a.theta + angleDelta(a.theta, b.theta) * e
    );
    camera.position.copy(look).add(offset.setFromSpherical(sph));
    controls.target.copy(look);
    if (tween.t >= 1) {
      tween.active = false;
      setMode(tween.next);
      if (tween.next === 'turntable') turntableOmega = 0;
    }
  }

  // ── Public API ─────────────────────────────────────────────────
  return {
    get mode() {
      return mode;
    },
    /** Zoom-out limit for showroom modes (larger on small screens). */
    setBaseMaxDistance(d) {
      baseMaxDistance = d;
      if (!(mode === 'chase' || mode === 'driveIdle')) controls.maxDistance = d;
    },

    get isDriving() {
      return mode === 'chase' || mode === 'driveIdle';
    },
    get userEngaged() {
      return dragging || now - lastUserInput < 0.5;
    },

    setView(name, car) {
      const preset = VIEW_PRESETS[name] || SLOT_VIEW_PRESETS[name];
      if (!preset) return;
      const isOutside = car && (car.rig.position.z > bounds.halfD - 2 || Math.abs(car.rig.position.x) > bounds.halfW);
      const pos =
        name === 'drive' && isOutside
          ? fromCarFrame(new THREE.Vector3(), [-6.5, 4.2, -9.5], car)
          : preset.fixedRoom
            ? new THREE.Vector3(...preset.pos)
            : preset.world
              ? tmp.set(...preset.pos).add(car ? car.rig.position : tmp2.set(0, 0, 0)).clone()
              : fromCarFrame(new THREE.Vector3(), preset.pos, car);
      const look = preset.fixedRoom ? new THREE.Vector3(...preset.look) : fromCarFrame(new THREE.Vector3(), preset.look, car);
      flyTo(pos, look, name === 'drive' ? 'driveIdle' : 'free', car);
    },

    setSlotView(slotId, car) {
      const preset = SLOT_VIEW_PRESETS[slotId];
      if (preset) {
        this.setView(slotId, car);
        return true;
      }
      return false;
    },

    focus(camPos, lookAt, car) {
      flyTo(fromCarFrame(new THREE.Vector3(), camPos, car), fromCarFrame(new THREE.Vector3(), lookAt, car), 'free', car);
    },

    toggleTurntable(car) {
      if (mode === 'turntable' || (tween.active && tween.next === 'turntable')) {
        tween.active = false;
        setMode('free');
        return;
      }
      const center = carCenter(new THREE.Vector3(), car);
      offset.subVectors(camera.position, center);
      const theta = Math.atan2(offset.x, offset.z);
      const pos = new THREE.Vector3(
        center.x + Math.sin(theta) * TURNTABLE.radius,
        bounds.floorY + TURNTABLE.height + 0.5,
        center.z + Math.cos(theta) * TURNTABLE.radius
      );
      flyTo(pos, center, 'turntable', car);
    },

    startChase() {
      tween.active = false;
      lastUserInput = -Infinity;
      setMode('chase');
    },

    /** Add screen-shake energy (0..1). */
    addTrauma(amount) {
      if (!reducedMotion) trauma = Math.min(1, trauma + amount);
    },

    /** Chase camera elastic lag & G-force FOV punch for gear 5/6 jet shifts. */
    setJetEffect({ lagging = false, surging = false, strength = 0.85 } = {}) {
      if (reducedMotion || mode !== 'chase') {
        fovTarget = 0;
        radiusTarget = 0;
        return;
      }
      if (surging) {
        fovTarget = 6.2 * strength;
        radiusTarget = 1.25 * strength;
      } else if (lagging) {
        fovTarget = -2.4 * strength;
        radiusTarget = -0.65 * strength;
      } else {
        fovTarget = 0;
        radiusTarget = 0;
      }
    },

    update(dt, car) {
      now += dt;

      if (tween.active) {
        stepTween(dt);
      } else if (mode === 'intro' || mode === 'turntable') {
        // Orbit around the car; intro is a slow drift, turntable eases up
        // to speed and pauses while the user drags.
        const targetOmega = mode === 'intro' ? (reducedMotion ? 0 : 0.12) : dragging ? 0 : TURNTABLE.speed;
        turntableOmega = damp(turntableOmega, targetOmega, 2.5, dt);
        const center = carCenter(tmp2, car);
        offset.subVectors(camera.position, controls.target);
        offset.applyAxisAngle(UP, turntableOmega * dt);
        controls.target.lerp(center, dampFactor(4, dt));
        camera.position.copy(controls.target).add(offset);
      } else if (mode === 'driveIdle') {
        controls.target.lerp(carCenter(tmp2, car), dampFactor(3, dt));
      } else if (mode === 'chase' && car) {
        // Look target rides just ahead of the car.
        const yaw = car.rig.rotation.y;
        const look = tmp2.set(
          car.rig.position.x - Math.sin(yaw) * CHASE.lookAhead,
          bounds.floorY + CHASE.lookHeight + 0.5,
          car.rig.position.z - Math.cos(yaw) * CHASE.lookAhead
        );
        offset.subVectors(camera.position, controls.target);
        controls.target.lerp(look, dampFactor(12, dt));

        // Lazily swing in behind the car unless the user is framing it.
        if (!dragging && now - lastUserInput > CHASE.holdAfterInput) {
          sph.setFromVector3(offset);
          sph.theta = dampAngle(sph.theta, yaw, 2.2, dt); // behind the car ≡ azimuth = yaw
          sph.phi = damp(sph.phi, CHASE.phi, 1.5, dt);
          radiusOffset = damp(radiusOffset, radiusTarget, radiusTarget < 0 ? 5.5 : 4.2, dt);
          sph.radius = damp(sph.radius, CHASE.radius + radiusOffset, 2.4, dt);
          offset.setFromSpherical(sph);
        }
        camera.position.copy(controls.target).add(offset);
      }
      // mode === 'free': OrbitControls owns the camera.

      const baseFov = camera.userData.baseFov || 50;
      const desiredFov = mode === 'chase' ? fovTarget : 0;
      fovOffset = damp(fovOffset, desiredFov, desiredFov > fovOffset ? 7.5 : 3.2, dt);
      if (Math.abs(camera.fov - (baseFov + fovOffset)) > 0.02) {
        camera.fov = baseFov + fovOffset;
        camera.updateProjectionMatrix();
      }

      controls.update();
      clampToRoom(camera.position, car);
    },

    /** Call right before rendering; undo with removeShake() after. */
    applyShake(dt) {
      if (trauma <= 0) return;
      trauma = Math.max(0, trauma - dt * 1.6);
      const s = trauma * trauma * 0.35; // quadratic falloff feels punchier
      const t = now * 38;
      shakeOffset.set(
        (Math.sin(t * 1.3) + Math.sin(t * 2.9 + 1.7)) * 0.5 * s,
        (Math.sin(t * 1.7 + 0.5) + Math.sin(t * 3.1 + 2.3)) * 0.5 * s,
        (Math.sin(t * 1.1 + 2.1) + Math.sin(t * 2.3 + 0.9)) * 0.5 * s
      );
      camera.position.add(shakeOffset);
    },
    removeShake() {
      camera.position.sub(shakeOffset);
      shakeOffset.set(0, 0, 0);
    },

    dispose() {
      controls.removeEventListener('start', onStart);
      controls.removeEventListener('end', onEnd);
    },
  };
}
