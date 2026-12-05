import * as THREE from 'three';
import { damp, dampFactor, stepSpring } from './math';

/* ─────────────────────────────────────────────────────────────
   The car's electrical system: lamps and door actuators.

   State (what the driver has switched on)
     indicator   off | left | right  — self-cancels after the turn
     hazard      both sides flash, overrides the indicator stalk
     lights      off | parking (DRL + tail) | low | high
     doors       left / right open?

   Derived each frame
     brake       S held (braking or reversing), or W while rolling back
     reverse     engine in R → white reverse lamps
     blinkOn     the flasher relay's current phase (1.4 Hz)

   Lamps light the car's own emissive segments (bloom makes them
   glow), additive glow cards on the rear lenses (the rear LED
   strips are flat, so nearly invisible from behind) and real
   light sources: two headlamp spots that throw
   beams across the floor and a rear lamp that washes the floor
   red when braking, white when reversing.

   Real lights change the shader light count, which recompiles
   every material; so they're created with the scene (intensity
   0) by createElectricLights() and only re-parented to the car.
   ───────────────────────────────────────────────────────────── */

export const LIGHT_MODES = ['off', 'parking', 'low', 'high'];

const AMBER = new THREE.Color(1, 0.42, 0.02);
const RED = new THREE.Color(1, 0.02, 0.01);
const WHITE = new THREE.Color(1, 1, 1);
const LAMP_WHITE = new THREE.Color(1, 0.94, 0.82);
const BEAM_COLOR = new THREE.Color(0xfff1dc);
const REAR_RED = new THREE.Color(0xff1a0d);
const REAR_WHITE = new THREE.Color(0xf4f2ff);

const LEVEL = {
  indicator: 9,
  // Bloom keys off luminance (red contributes only 21%), so brake
  // needs ~5+ to halo; much higher and ACES bleaches it pink-white.
  tail: 1.4,
  brake: 5.5,
  reverse: 5,
  drl: 6.2,
  lensLow: 0.9,  // just under the bloom threshold: lit, not hazy
  lensHigh: 1.25,
  beamLow: 55,
  beamHigh: 95,
  rearTail: 2,
  rearBrake: 22,
  rearReverse: 16,
};

const BLINK_PERIOD = 0.72; // s — a real flasher relay runs ~1.4 Hz
const DOOR_AUTOCLOSE_SPEED = 0.04; // speed ratio (~7 mph)
const DOOR_SPRING_OPEN = { stiffness: 20, damping: 6.5 };
const DOOR_SPRING_CLOSE = { stiffness: 42, damping: 9 };

/** Real light sources, created up-front so their count never changes. */
export function createElectricLights(scene) {
  const beam = () => {
    const s = new THREE.SpotLight(BEAM_COLOR, 0, 54, 0.45, 0.65, 1.15);
    s.castShadow = false;
    scene.add(s, s.target);
    return s;
  };
  const beams = [beam(), beam()];
  const rear = new THREE.PointLight(REAR_RED, 0, 9, 1.6);
  scene.add(rear);
  return {
    beams,
    rear,
    dispose() {
      for (const l of [...beams, rear]) {
        l.removeFromParent();
        l.target?.removeFromParent();
        l.dispose();
      }
    },
  };
}

function glowTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.2, 'rgba(255,255,255,0.7)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.15)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** One emissive lamp segment with eased brightness. */
function lamp(material) {
  return { material, level: material.emissiveIntensity ?? 0, color: new THREE.Color() };
}

export function createCarElectrics(car, sources, { reducedMotion = false, onSound, onChange } = {}) {
  const { body, doors: rigDoors, panels: rigPanels = [] } = car;
  const sides = ['left', 'right'];

  // ── Lamp segments & dynamically wired anchors ───────────────
  let front;
  let rearInd;
  let tail;
  let brakeSeg;
  let reverseSeg;
  let drl;
  let lens;

  const glowTex = glowTexture();
  const GLOW_GAIN = 0.32; // card brightness per unit of lamp level
  const scale = car.size.length / 7.5;
  const makeCard = (size) => {
    const material = new THREE.SpriteMaterial({
      map: glowTex,
      color: new THREE.Color(0, 0, 0),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.scale.setScalar(size * scale);
    sprite.visible = false;
    sprite.renderOrder = 12;
    body.add(sprite);
    return { sprite, material, level: 0 };
  };
  const cards = Object.fromEntries(
    sides.map((side) => [
      side,
      { indicator: makeCard(0.45), tail: makeCard(0.5), reverse: makeCard(0.45) },
    ])
  );

  // Mount real light sources to car.body; positions are updated by rewire().
  sources.beams.forEach((beam) => {
    body.add(beam);
    body.add(beam.target);
  });
  body.add(sources.rear);

  const aimBeams = (high) => {
    const anchors = car.lampAnchors;
    sources.beams.forEach((beam, i) => {
      const p = anchors.headlamps[i];
      // Low beam dips onto the floor; high beam reaches further.
      beam.target.position.set(p.x * 1.4, high ? 0.6 * scale : -1.4 * scale, p.z - (high ? 16 : 9) * scale);
    });
  };

  function rewire(isHigh = false) {
    const { lamps, lampAnchors } = car;
    const seg = (group) => Object.fromEntries(sides.map((s) => [s, (lamps[group]?.[s] ?? []).map(lamp)]));
    front = seg('indicator');
    rearInd = seg('rearIndicator');
    tail = seg('tail');
    brakeSeg = seg('brake');
    reverseSeg = seg('reverse');
    drl = (lamps.drl ?? []).map(lamp);
    lens = (lamps.headlamp ?? []).map(lamp);
    [...drl, ...lens].forEach((l) => l.color.copy(l.material.emissive));
    for (const l of lens) {
      if (l.color.r + l.color.g + l.color.b < 0.05) l.color.copy(LAMP_WHITE);
      l.material.emissive.copy(l.color);
    }

    sources.beams.forEach((beam, i) => {
      const p = lampAnchors.headlamps[i];
      if (p) beam.position.copy(p);
      beam.color.copy(lampAnchors.beamColors?.[i] || BEAM_COLOR);
    });
    if (lampAnchors.rear) sources.rear.position.copy(lampAnchors.rear);
    aimBeams(isHigh);

    const rl = lampAnchors.rearLamps;
    sides.forEach((side, i) => {
      if (rl?.indicator?.[i]) cards[side].indicator.sprite.position.copy(rl.indicator[i]);
      if (rl?.tail?.[i]) cards[side].tail.sprite.position.copy(rl.tail[i]);
      if (rl?.reverse?.[i]) cards[side].reverse.sprite.position.copy(rl.reverse[i]);
    });
  }

  rewire(false);

  const driveCard = (c, color, level, f) => {
    c.level += (level - c.level) * f;
    c.material.color.copy(color).multiplyScalar(c.level * GLOW_GAIN);
    c.sprite.visible = c.level > 0.02;
  };

  // ── Doors & Hinged Body Panels (bonnet / rear hatch) ───────
  const doors = Object.fromEntries(
    rigDoors.map((d) => [d.side, { ...d, axis: 'y', open: false, spring: { x: 0, v: 0 }, closing: false }])
  );
  const panels = Object.fromEntries(
    rigPanels.map((p) => [p.id, { ...p, open: false, spring: { x: 0, v: 0 }, closing: false }])
  );

  // ── State ───────────────────────────────────────────────────
  const st = {
    indicator: 'off',
    hazard: false,
    lights: 'parking',
    brake: false,
    reverse: false,
    blinkOn: false,
  };
  let blinkT = 0;
  let armedTurn = false; // steered the way we're indicating
  let straightFor = 0;
  let lastKey = '';

  const flashing = () => st.hazard || st.indicator !== 'off';
  const restartFlasher = () => {
    blinkT = 0;
    st.blinkOn = false; // the next update turns it on with a tick
  };

  function snapshot() {
    return {
      indicator: st.indicator,
      hazard: st.hazard,
      lights: st.lights,
      doors: { left: !!doors.left?.open, right: !!doors.right?.open },
      hasDoors: { left: !!doors.left, right: !!doors.right },
      panels: { bonnet: !!panels.bonnet?.open, rearHatch: !!panels.rearHatch?.open },
      hasPanels: { bonnet: !!panels.bonnet, rearHatch: !!panels.rearHatch },
      brake: st.brake,
      reverse: st.reverse,
      blinkOn: st.blinkOn,
    };
  }
  function notify() {
    const snap = snapshot();
    const key = JSON.stringify(snap);
    if (key === lastKey) return;
    lastKey = key;
    onChange?.(snap);
  }

  // ── Controls ────────────────────────────────────────────────
  const controls = {
    toggleIndicator(side) {
      st.indicator = st.indicator === side ? 'off' : side;
      armedTurn = false;
      straightFor = 0;
      onSound?.('switch');
      if (flashing()) restartFlasher();
      notify();
    },
    toggleHazard() {
      st.hazard = !st.hazard;
      onSound?.('switch');
      if (flashing()) restartFlasher();
      notify();
    },
    setLights(mode) {
      if (!LIGHT_MODES.includes(mode) || mode === st.lights) return;
      st.lights = mode;
      aimBeams(mode === 'high');
      onSound?.('switch');
      notify();
    },
    cycleLights() {
      controls.setLights(LIGHT_MODES[(LIGHT_MODES.indexOf(st.lights) + 1) % LIGHT_MODES.length]);
    },
    /** @returns false when the door can't open (car moving / no door). */
    toggleDoor(side, speedRatio = 0) {
      const d = doors[side];
      if (!d) return false;
      return controls.setDoor(side, !d.open, speedRatio);
    },
    setDoor(side, open, speedRatio = 0) {
      const d = doors[side];
      if (!d) return false;
      const want = !!open;
      if (d.open === want) return true;
      if (want && Math.abs(speedRatio) > DOOR_AUTOCLOSE_SPEED) return false;
      d.open = want;
      d.closing = !want;
      if (d.open) onSound?.('unlatch');
      if (reducedMotion) {
        d.spring.x = d.open ? d.openAngle : 0;
        d.spring.v = 0;
        d.hinge.rotation[d.axis || 'y'] = d.spring.x;
        if (!d.open) onSound?.('thunk');
      }
      notify();
      return true;
    },
    /** @returns false when bonnet/rearHatch can't open (moving / missing). */
    togglePanel(id, speedRatio = 0) {
      const p = panels[id];
      if (!p) return false;
      return controls.setPanel(id, !p.open, speedRatio);
    },
    setPanel(id, open, speedRatio = 0) {
      const p = panels[id];
      if (!p) return false;
      const want = !!open;
      if (p.open === want) return true;
      if (want && Math.abs(speedRatio) > DOOR_AUTOCLOSE_SPEED) return false;
      p.open = want;
      p.closing = !want;
      if (p.open) onSound?.('unlatch');
      if (reducedMotion) {
        p.spring.x = p.open ? p.openAngle : 0;
        p.spring.v = 0;
        p.hinge.rotation[p.axis || 'x'] = p.spring.x;
        if (!p.open) onSound?.('thunk');
      }
      notify();
      return true;
    },
  };

  // ── Per-frame ───────────────────────────────────────────────
  /**
   * @param dt
   * @param o  { driving, keys, speedRatio (signed), gear }
   * @returns { moving } — true while a door is swinging (shadows)
   */
  function update(dt, { driving = false, keys = {}, speedRatio = 0, gear = 'N' } = {}) {
    // Driver inputs → brake / reverse.
    const brake = driving && (keys.back || (keys.forward && speedRatio < -0.02));
    const reverse = gear === 'R';
    if (brake !== st.brake || reverse !== st.reverse) {
      st.brake = brake;
      st.reverse = reverse;
    }

    // Indicator self-cancel: once the wheel has turned the indicated
    // way and come back to centre, the stalk drops (like a real car).
    if (st.indicator !== 'off' && driving) {
      const steering = keys.left ? 'left' : keys.right ? 'right' : null;
      if (steering === st.indicator && Math.abs(speedRatio) > 0.01) armedTurn = true;
      if (armedTurn && !steering) {
        straightFor += dt;
        if (straightFor > 0.35) {
          st.indicator = 'off';
          armedTurn = false;
          onSound?.('switch');
        }
      } else {
        straightFor = 0;
      }
    }

    // Flasher relay.
    if (flashing()) {
      const wasOn = st.blinkOn;
      blinkT = (blinkT + dt) % BLINK_PERIOD;
      st.blinkOn = blinkT < BLINK_PERIOD * 0.5;
      if (st.blinkOn !== wasOn) onSound?.(st.blinkOn ? 'tick' : 'tock');
    } else {
      st.blinkOn = false;
    }

    // ── Lamps ──
    const k = dampFactor(reducedMotion ? 60 : 30, dt); // LEDs: near-instant
    const kHalogen = dampFactor(reducedMotion ? 60 : 12, dt);
    const lightsOn = st.lights !== 'off';
    const tailLevel = lightsOn ? LEVEL.tail : 0;
    const flashSide = (side) => st.blinkOn && (st.hazard || st.indicator === side);

    const drive = (l, color, level, f = k) => {
      l.level += (level - l.level) * f;
      l.material.emissive.copy(color);
      l.material.emissiveIntensity = l.level;
    };

    for (const side of sides) {
      const flash = flashSide(side);
      front[side].forEach((l) => drive(l, AMBER, flash ? LEVEL.indicator : 0));
      rearInd[side].forEach((l) =>
        flash ? drive(l, AMBER, LEVEL.indicator) : drive(l, RED, st.brake ? LEVEL.brake : tailLevel)
      );
      tail[side].forEach((l) => drive(l, RED, st.brake ? LEVEL.brake : tailLevel));
      brakeSeg[side].forEach((l) => drive(l, RED, st.brake ? LEVEL.brake : 0));
      reverseSeg[side].forEach((l) =>
        st.reverse ? drive(l, WHITE, LEVEL.reverse) : drive(l, RED, st.brake ? LEVEL.brake : tailLevel)
      );
      const c = cards[side];
      driveCard(c.indicator, AMBER, flash ? LEVEL.indicator : 0, k);
      driveCard(c.tail, RED, st.brake ? LEVEL.brake : tailLevel, k);
      driveCard(c.reverse, WHITE, st.reverse ? LEVEL.reverse : 0, k);
    }
    drl.forEach((l) => drive(l, l.color, lightsOn ? LEVEL.drl : 0));
    const lensLevel = st.lights === 'high' ? LEVEL.lensHigh : st.lights === 'low' ? LEVEL.lensLow : 0;
    lens.forEach((l) => drive(l, l.color, lensLevel, kHalogen));

    const beamTarget = st.lights === 'high' ? LEVEL.beamHigh : st.lights === 'low' ? LEVEL.beamLow : 0;
    for (const beam of sources.beams) {
      beam.intensity = damp(beam.intensity, beamTarget, reducedMotion ? 60 : 12, dt);
      beam.angle = damp(beam.angle, st.lights === 'high' ? 0.5 : 0.4, 8, dt);
    }
    const rearTarget = st.reverse ? LEVEL.rearReverse : st.brake ? LEVEL.rearBrake : lightsOn ? LEVEL.rearTail : 0;
    sources.rear.intensity = damp(sources.rear.intensity, rearTarget, 25, dt);
    sources.rear.color.lerp(st.reverse ? REAR_WHITE : REAR_RED, k);

    // ── Doors & Panels ──
    let moving = false;
    for (const d of [...Object.values(doors), ...Object.values(panels)]) {
      if (d.open && Math.abs(speedRatio) > DOOR_AUTOCLOSE_SPEED) {
        d.open = false;
        d.closing = true;
      }
      if (reducedMotion) continue;
      const target = d.open ? d.openAngle : 0;
      const { stiffness, damping } = d.open ? DOOR_SPRING_OPEN : DOOR_SPRING_CLOSE;
      stepSpring(d.spring, target, stiffness, damping, dt);
      // Progress 0 (shut) … 1 (open); the body and the check strap are hard stops.
      const progress = d.spring.x / d.openAngle;
      if (progress < 0) {
        d.spring.x = 0;
        if (d.closing) onSound?.('thunk');
        d.closing = false;
        d.spring.v = 0;
      } else if (progress > 1.04) {
        d.spring.x = d.openAngle * 1.04;
        d.spring.v = -d.spring.v * 0.3; // bounce off the strap
      }
      if (d.closing && !d.open && progress < 0.004) {
        // Settled shut without crossing zero (slow close).
        d.spring.x = 0;
        d.spring.v = 0;
        d.closing = false;
        onSound?.('thunk');
      }
      d.hinge.rotation[d.axis || 'y'] = d.spring.x;
      if (Math.abs(d.spring.v) > 1e-4 || Math.abs(d.spring.x - target) > 1e-4) moving = true;
    }

    notify();
    return { moving };
  }

  notify();
  return {
    ...controls,
    update,
    rewire: () => rewire(st.lights === 'high'),
    get state() {
      return snapshot();
    },
  };
}
