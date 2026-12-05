import { clamp, damp, stepSpring } from './math';

/* ─────────────────────────────────────────────────────────────
   Keyboard input. WASD + arrows, Space to rev, plus one-shot
   switches for the electrics (see ACTION_KEYS).
   - Ignores keys while typing in form fields.
   - Space is only taken while `captureSpace()` says so (driving),
     so it still scrolls the page / presses buttons otherwise.
   - Releases everything on window blur / tab hide, so the car
     can't get stuck driving when keyup never arrives.
   ───────────────────────────────────────────────────────────── */
const KEY_MAP = {
  w: 'forward', arrowup: 'forward',
  s: 'back', arrowdown: 'back',
  a: 'left', arrowleft: 'left',
  d: 'right', arrowright: 'right',
};

/** One-shot switches: fire once per press, auto-repeat ignored. */
export const ACTION_KEYS = {
  q: 'indicatorLeft',
  e: 'indicatorRight',
  h: 'hazard',
  l: 'lights',
  z: 'doorLeft',
  c: 'doorRight',
};

export const NO_INPUT = Object.freeze({ forward: false, back: false, left: false, right: false, rev: false });

export function createKeyboardInput({ captureSpace = () => false, onAction } = {}) {
  const state = { forward: false, back: false, left: false, right: false, rev: false };

  const isTyping = (e) => {
    const el = e.target;
    return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  };

  const handle = (down) => (e) => {
    if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Space' || e.key === ' ') {
      if (!captureSpace()) {
        state.rev = false;
        return;
      }
      // Don't scroll, and don't "click" whichever button has focus.
      e.preventDefault();
      if (down && document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
      state.rev = down;
      return;
    }
    const key = e.key.toLowerCase();
    if (down && ACTION_KEYS[key]) {
      if (!e.repeat) onAction?.(ACTION_KEYS[key]);
      return;
    }
    const action = KEY_MAP[key];
    if (!action) return;
    state[action] = down;
    if (e.key.startsWith('Arrow')) e.preventDefault(); // don't scroll the page
  };

  const reset = () => {
    state.forward = state.back = state.left = state.right = state.rev = false;
  };
  const onDown = handle(true);
  const onUp = handle(false);
  const onVisibility = () => document.hidden && reset();

  window.addEventListener('keydown', onDown);
  window.addEventListener('keyup', onUp);
  window.addEventListener('blur', reset);
  document.addEventListener('visibilitychange', onVisibility);

  return {
    state,
    /** Any driving key held (Space/rev doesn't move the car). */
    get active() {
      return state.forward || state.back || state.left || state.right;
    },
    dispose() {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', reset);
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}

/* ─────────────────────────────────────────────────────────────
   Car physics + secondary animation. All rates are per second.

   - Bicycle steering model: yaw rate = v·tan(steer)/wheelbase,
     so the car turns around a believable radius instead of
     spinning on the spot, and can't turn while stationary.
   - Speed-sensitive steering: less lock at high speed.
   - Suspension: body pitch (squat/dive) and roll (lean out of
     corners) driven by real accelerations through under-damped
     springs, so the body settles with a small overshoot.
   - Engine torque reaction: free-revving rocks the body sideways
     (the crank spins one way, the chassis leans the other).
   - Wheels spin by distance/radius; front wheels steer.
   - Collision: oriented car footprint vs. walls and prop boxes,
     with a bounce, a suspension jolt and an impact value the
     camera turns into shake.
   ───────────────────────────────────────────────────────────── */
const CONFIG = {
  maxSpeed: 12,      // units/s  (≈ 188 mph on the HUD)
  maxReverse: 5,
  accel: 9,          // units/s²
  reverseAccel: 6,
  brake: 26,
  drag: 4.5,         // coasting deceleration
  maxSteer: 0.6,     // rad of wheel lock at standstill
  highSpeedSteer: 0.45, // fraction of lock removed at top speed
  pitchGain: 0.0016, // rad per unit/s²
  rollGain: 0.0022,
  maxPitch: 0.04,
  maxRoll: 0.05,
  spring: { stiffness: 70, damping: 9 },
  rockGain: 0.018,   // rad of body roll at full rev acceleration
  bounce: 0.35,      // fraction of speed kept (reversed) on impact
  wallMargin: 0.15,
};

export function createCarController(car, { bounds, obstacles = [] }) {
  const { rig, body, wheels } = car;
  const wheelbase = car.wheelbase || car.size.length * 0.6;
  const halfL = car.size.length / 2;
  const halfW = car.size.width / 2;

  const st = {
    speed: 0,
    prevSpeed: 0,
    steer: 0,
    yawRate: 0,
    pitch: { x: 0, v: 0 },
    roll: { x: 0, v: 0 },
  };

  function footprint() {
    const yaw = rig.rotation.y;
    const c = Math.abs(Math.cos(yaw));
    const s = Math.abs(Math.sin(yaw));
    return { ex: c * halfW + s * halfL, ez: s * halfW + c * halfL };
  }

  /** Push the car out of walls/props; returns impact strength 0..1. */
  function resolveCollisions() {
    const { ex, ez } = footprint();
    const p = rig.position;
    let hit = false;

    const limX = bounds.halfW - ex - CONFIG.wallMargin;
    const limZ = bounds.halfD - ez - CONFIG.wallMargin;
    if (p.x > limX) { p.x = limX; hit = true; }
    if (p.x < -limX) { p.x = -limX; hit = true; }
    if (p.z > limZ) { p.z = limZ; hit = true; }
    if (p.z < -limZ) { p.z = -limZ; hit = true; }

    for (const o of obstacles) {
      const dx1 = p.x + ex - o.minX; // penetration from the left
      const dx2 = o.maxX - (p.x - ex); // from the right
      const dz1 = p.z + ez - o.minZ;
      const dz2 = o.maxZ - (p.z - ez);
      if (dx1 <= 0 || dx2 <= 0 || dz1 <= 0 || dz2 <= 0) continue;
      const m = Math.min(dx1, dx2, dz1, dz2);
      if (m === dx1) p.x -= dx1;
      else if (m === dx2) p.x += dx2;
      else if (m === dz1) p.z -= dz1;
      else p.z += dz2;
      hit = true;
    }

    if (!hit || Math.abs(st.speed) < 0.05) return 0;
    const impact = Math.min(1, Math.abs(st.speed) / CONFIG.maxSpeed);
    st.speed = -st.speed * CONFIG.bounce;
    st.pitch.v -= Math.sign(st.prevSpeed || 1) * impact * 0.9; // nose dips into the hit
    return impact;
  }

  /** engine.rock: −1..1 rpm acceleration while free-revving. */
  function update(dt, input, engine = null) {
    // ── Throttle / brake / drag ───────────────────────────────
    const throttle = (input.forward ? 1 : 0) - (input.back ? 1 : 0);
    if (throttle > 0) st.speed += (st.speed < 0 ? CONFIG.brake : CONFIG.accel) * dt;
    else if (throttle < 0) st.speed -= (st.speed > 0 ? CONFIG.brake : CONFIG.reverseAccel) * dt;
    else {
      const d = CONFIG.drag * dt;
      st.speed = Math.abs(st.speed) <= d ? 0 : st.speed - Math.sign(st.speed) * d;
    }
    st.speed = clamp(st.speed, -CONFIG.maxReverse, CONFIG.maxSpeed);

    // ── Steering ──────────────────────────────────────────────
    const speedRatio = Math.abs(st.speed) / CONFIG.maxSpeed;
    const lock = CONFIG.maxSteer * (1 - CONFIG.highSpeedSteer * speedRatio);
    const steerInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    st.steer = damp(st.steer, steerInput * lock, steerInput ? 6 : 9, dt);

    // ── Integrate ─────────────────────────────────────────────
    st.yawRate = (st.speed * Math.tan(st.steer)) / wheelbase;
    rig.rotation.y += st.yawRate * dt;
    const yaw = rig.rotation.y;
    // Rig-local forward is −Z → world forward = (−sin yaw, 0, −cos yaw)
    rig.position.x -= Math.sin(yaw) * st.speed * dt;
    rig.position.z -= Math.cos(yaw) * st.speed * dt;

    const impact = resolveCollisions();

    // ── Suspension (secondary motion) ─────────────────────────
    const safeDt = Math.max(dt, 1e-4);
    const aLong = clamp((st.speed - st.prevSpeed) / safeDt, -60, 60);
    const aLat = st.speed * st.yawRate;
    st.prevSpeed = st.speed;

    // +pitch lifts the nose (squat under throttle, dive under braking).
    const pitchTarget = clamp(aLong * CONFIG.pitchGain, -CONFIG.maxPitch, CONFIG.maxPitch);
    // Body leans away from the turn: left turn → right side drops (−roll).
    const rock = (engine?.rock ?? 0) * CONFIG.rockGain;
    const rollTarget = clamp(-aLat * CONFIG.rollGain + rock, -CONFIG.maxRoll, CONFIG.maxRoll);
    const { stiffness, damping } = CONFIG.spring;
    body.rotation.x = stepSpring(st.pitch, pitchTarget, stiffness, damping, dt);
    body.rotation.z = stepSpring(st.roll, rollTarget, stiffness, damping, dt);

    // ── Wheels ────────────────────────────────────────────────
    const travel = st.speed * dt;
    for (const w of wheels) {
      w.spin.rotation.x -= travel / w.radius;
      if (w.front) w.steer.rotation.y = st.steer;
    }

    const settling =
      Math.abs(st.pitch.v) + Math.abs(st.roll.v) > 1e-3 ||
      Math.abs(st.pitch.x) + Math.abs(st.roll.x) > 1e-4 ||
      Math.abs(st.steer) > 1e-4;

    return {
      impact,
      speedRatio,
      moving: st.speed !== 0 || settling,
    };
  }

  return {
    update,
    get speed() {
      return st.speed;
    },
    config: CONFIG,
  };
}
