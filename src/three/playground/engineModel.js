import { clamp, damp } from './math';

/* ─────────────────────────────────────────────────────────────
   Engine simulation: a 4.0 flat-six paired with a 7-speed PDK
   automatic transmission. No audio or three.js here; the sound
   synth, exhaust FX, chassis pitch/rock, acceleration torque
   curve and tachometer all read the same state.

   Inputs per frame (all optional booleans except speed):
     speed     signed speed ratio, −1..1 (from the car controller)
     throttle  W / ↑ held
     brake     S / ↓ held (reverse throttle once stopped)
     rev       Space / Rev button: blip the throttle

   Automatic shift logic
     cranking  starter turns the engine over, then it catches with
               a flare and settles to a slightly hunting idle
     neutral   stationary: free-revs with flywheel inertia and
               bounces off the limiter
     drive     7-speed automatic (D1..D7) with load-sensitive shift
               points: shifts early when cruising or lifting off,
               holds to redline under full throttle, kickdowns on
               hard throttle, and prevents gear hunting via cooldown
               and hysteresis
     overrun   lifting off at high rpm makes the exhaust crackle

   Events (cleared every update) drive one-shot sounds and FX:
     { type: 'catch' } | { type: 'shift', dir: ±1 }
     { type: 'jetLag', gear: 5|6, strength } | { type: 'jetKick', gear: 5|6, strength }
     { type: 'limiter' } | { type: 'pop', strength: 0..1 }
   ───────────────────────────────────────────────────────────── */

export const ENGINE = {
  idle: 900,
  limiter: 8000,
  redline: 7500,      // where the tach turns red
  gearsMph: [40, 68, 98, 132, 166, 198, 238], // 7-speed PDK road speed at limiter
  gearTorque: [1.0, 0.74, 0.52, 0.2, 0.155, 0.132, 0.122], // tough high-gear climb from D4 upward
  reverseMph: 55,
  maxMph: 196,        // Porsche GT4 RS top speed (315 km/h) at controller maxSpeed
  upshiftMin: 3600,   // light-throttle / coast upshift rpm
  upshiftMax: 7650,   // must wind closer to redline for high-gear shifts
  downshiftMin: 1950, // coasting downshift rpm
  downshiftMax: 4450, // full-throttle kickdown rpm
  shiftCut: 0.18,     // s of torque cut on D1..D4 upshifts
  highShiftCut: { 5: 0.42, 6: 0.56, 7: 0.65 }, // heavy shift pause into 5, 6, 7
  highShiftLag: { 5: 1.25, 6: 1.55, 7: 1.65 }, // pronounced jet-lag spool & recovery (s)
  jetGears: [5, 6],   // gears that trigger the turbo/jet lag -> afterburner surge effect
  shiftCooldown: 0.48,// s minimum after an upshift (prevents hunting)
  downshiftCooldown: 0.16, // PDK rapid sequential downshifts under braking
  blipTime: 0.12,     // s of rev-match throttle flare on downshift
  limiterCut: 0.07,   // s of fuel cut per limiter bounce
  crankTime: 0.45,
  freeRevRise: 13000, // rpm/s at full pedal, no load
  freeRevFall: 4200,  // rpm/s of flywheel decay near the limiter
};

const N = 0;
const R = -1;

export function createEngineModel({ random = Math.random } = {}) {
  const st = {
    phase: 'off',   // off | cranking | running | stopping
    rpm: 0,
    gear: N,
    pedal: 0,       // smoothed driver pedal 0..1
    load: 0,        // effective load after cuts 0..1 (what the sound uses)
    shiftTimer: 0,
    shiftLagTimer: 0,
    shiftLagTotal: 0,
    jetKickPending: false,
    jetSurgeTimer: 0,
    jetGear: 0,
    shiftCooldown: 0,
    blipTimer: 0,
    cutTimer: 0,
    phaseTime: 0,
    rawPedal: 0,
    crackleTime: 0, // seconds of overrun crackle left
    crackleNext: 0,
    rock: 0,        // smoothed rpm acceleration, −1..1 (body torque reaction)
    prevRpm: 0,
  };
  const events = [];
  const pop = (strength) => events.push({ type: 'pop', strength: clamp(strength, 0.05, 1) });

  const gearTop = (g) => (g === R ? ENGINE.reverseMph : ENGINE.gearsMph[g - 1]);
  const rpmInGear = (mph, g) => (mph / gearTop(g)) * ENGINE.limiter;

  function start() {
    if (st.phase === 'running' || st.phase === 'cranking') return;
    st.phase = 'cranking';
    st.phaseTime = 0;
    st.gear = N;
  }

  function stop() {
    if (st.phase === 'off' || st.phase === 'stopping') return;
    st.phase = 'stopping';
    st.phaseTime = 0;
    st.crackleTime = 0;
  }

  function updateCrackle(dt) {
    if (st.crackleTime <= 0) return;
    st.crackleTime -= dt;
    st.crackleNext -= dt;
    if (st.crackleNext <= 0) {
      // Irregular gaps sound organic; strength fades as the burst dies.
      st.crackleNext = 0.025 + random() * 0.09;
      pop((0.25 + random() * 0.75) * clamp(st.crackleTime / 0.5 + 0.3, 0, 1));
    }
  }

  function update(dt, { speed = 0, throttle = false, brake = false, rev = false } = {}) {
    events.length = 0;
    st.phaseTime += dt;
    const mph = Math.abs(speed) * ENGINE.maxMph;

    // ── Off / starting / stopping ─────────────────────────────
    if (st.phase === 'off') {
      st.rpm = 0;
      st.load = 0;
      st.gear = N;
      return snapshot();
    }
    if (st.phase === 'stopping') {
      st.load = 0;
      st.rpm = Math.max(0, st.rpm - (900 + st.rpm * 1.6) * dt);
      if (st.rpm < 40) {
        st.rpm = 0;
        st.phase = 'off';
      }
      return snapshot();
    }
    if (st.phase === 'cranking') {
      // Starter: ~250 rpm with a lurch on every compression stroke.
      st.rpm = 230 + 70 * Math.sin(st.phaseTime * Math.PI * 2 * 9);
      st.load = 0;
      if (st.phaseTime >= ENGINE.crankTime) {
        st.phase = 'running';
        st.phaseTime = 0;
        st.rpm = 1100;
        events.push({ type: 'catch' });
      }
      return snapshot();
    }

    // ── Driver pedal ──────────────────────────────────────────
    const movingBack = speed < -0.004;
    const movingFwd = speed > 0.004;
    const forwardDrive = throttle && !movingBack;
    const reverseDrive = brake && !movingFwd;
    let rawPedal = forwardDrive || reverseDrive || rev ? 1 : 0;
    // The catch flare: a burst of fuel right after it fires.
    if (st.phaseTime < 0.22) rawPedal = Math.max(rawPedal, 0.8);

    // Lifting off at high rpm → overrun crackle.
    if (st.rawPedal > 0.5 && rawPedal < 0.5 && st.rpm > 4200) {
      st.crackleTime = 0.25 + (st.rpm / ENGINE.limiter) * 0.45;
      st.crackleNext = 0.04 + random() * 0.05;
    }
    st.rawPedal = rawPedal;
    st.pedal = damp(st.pedal, rawPedal, rawPedal > st.pedal ? 18 : 10, dt);

    // ── Automatic gear selection (7-speed PDK) ────────────────
    const stationary = mph < 1.2;
    const prevGear = st.gear;
    st.shiftCooldown = Math.max(0, st.shiftCooldown - dt);
    st.blipTimer = Math.max(0, st.blipTimer - dt);

    if (stationary && !forwardDrive && !reverseDrive) {
      st.gear = N;
    } else if (movingBack || (stationary && reverseDrive)) {
      st.gear = R;
    } else {
      if (st.gear <= 0) st.gear = 1;
      const top = ENGINE.gearsMph.length;
      const curRpm = rpmInGear(mph, st.gear);
      const upshiftRpm = ENGINE.upshiftMin + (ENGINE.upshiftMax - ENGINE.upshiftMin) * st.pedal;
      const downshiftRpm = ENGINE.downshiftMin + (ENGINE.downshiftMax - ENGINE.downshiftMin) * st.pedal;

      if (st.shiftCooldown <= 0 && st.shiftTimer <= 0) {
        if (st.gear < top && curRpm > upshiftRpm) {
          const nextRpm = rpmInGear(mph, st.gear + 1);
          // Only upshift if the next gear won't immediately lug or trigger a downshift.
          if (nextRpm >= Math.max(ENGINE.idle + 350, downshiftRpm + 450)) {
            st.gear += 1;
            const cutDur = ENGINE.highShiftCut[st.gear] ?? ENGINE.shiftCut;
            const lagDur = ENGINE.highShiftLag[st.gear] ?? 0;
            const isJet = ENGINE.jetGears.includes(st.gear);
            st.shiftTimer = cutDur;
            st.shiftLagTimer = lagDur;
            st.shiftLagTotal = lagDur;
            st.jetKickPending = isJet;
            st.jetGear = isJet ? st.gear : 0;
            st.jetSurgeTimer = 0;
            st.shiftCooldown = Math.max(ENGINE.shiftCooldown, cutDur + 0.45);
            events.push({ type: 'shift', dir: 1 });
            if (isJet) {
              events.push({ type: 'jetLag', gear: st.gear, strength: st.gear === 6 ? 1 : 0.8 });
            }
            if (st.pedal > 0.6) pop(0.55 + random() * 0.35);
          }
          } else if (st.gear > 1 && curRpm < downshiftRpm) {
          const prevLowerRpm = rpmInGear(mph, st.gear - 1);
          // Kickdown / downshift only when lower gear has safe headroom below redline.
          if (prevLowerRpm < ENGINE.redline - 350) {
            st.gear -= 1;
            st.shiftCooldown = ENGINE.downshiftCooldown;
            st.blipTimer = ENGINE.blipTime;
            events.push({ type: 'shift', dir: -1 });
            if (st.pedal < 0.35 || st.pedal > 0.7) pop(0.25 + random() * 0.3);
          }
        }
      }
    }
    if (prevGear !== st.gear && (prevGear === N || st.gear === N || st.gear === R || prevGear === R)) {
      st.shiftTimer = 0; // engaging from/to neutral isn't a power-cut shift
      st.shiftLagTimer = 0;
      st.shiftLagTotal = 0;
      st.jetKickPending = false;
      st.jetGear = 0;
      st.jetSurgeTimer = 0;
      st.shiftCooldown = 0.2;
    }
    st.shiftTimer = Math.max(0, st.shiftTimer - dt);
    if (st.shiftTimer <= 0 && st.shiftLagTimer > 0) {
      st.shiftLagTimer = Math.max(0, st.shiftLagTimer - dt);
      if (st.jetKickPending && st.shiftLagTotal > 0) {
        const progress = 1 - st.shiftLagTimer / st.shiftLagTotal;
        if (progress >= 0.56 && st.pedal > 0.5) {
          st.jetKickPending = false;
          st.jetSurgeTimer = 0.72;
          const strength = st.jetGear === 6 ? 1 : 0.82;
          events.push({ type: 'jetKick', gear: st.jetGear, strength });
          pop(strength);
        }
      }
    }
    st.jetSurgeTimer = Math.max(0, st.jetSurgeTimer - dt);
    st.cutTimer = Math.max(0, st.cutTimer - dt);

    // ── RPM ───────────────────────────────────────────────────
    const cut = st.cutTimer > 0 || st.shiftTimer > 0;
    const effPedal = cut ? 0 : st.pedal;
    st.prevRpm = st.rpm;

    if (st.gear === N) {
      // Free rev: torque fights flywheel inertia and friction.
      const n = st.rpm / ENGINE.limiter;
      if (effPedal > 0.02) {
        st.rpm += ENGINE.freeRevRise * effPedal * (1 - 0.45 * n) * dt;
      }
      // Idle governor with a little hunt so it never sounds looped.
      const idle = ENGINE.idle + 25 * Math.sin(st.phaseTime * 1.7) + 15 * Math.sin(st.phaseTime * 4.3);
      if (st.rpm > idle) {
        const fall = ENGINE.freeRevFall * (0.3 + 0.7 * n) * (1 - effPedal);
        // Settle with a slight dip below idle, like a real governor catching it.
        st.rpm = Math.max(idle - 40, st.rpm - fall * dt);
      }
      if (st.rpm < idle) st.rpm = damp(st.rpm, idle, 6, dt);
    } else {
      // Coupled to the wheels, with clutch slip off the line.
      const gearRpm = rpmInGear(mph, st.gear);
      const launchRpm = ENGINE.idle + 2600 * st.pedal;
      const slip = clamp(1 - mph / 30, 0, 1) * Math.max(0, launchRpm - gearRpm);
      let target = Math.max(gearRpm + slip, ENGINE.idle);
      if (st.blipTimer > 0) target = Math.min(ENGINE.redline, target + 700 * (st.blipTimer / ENGINE.blipTime));
      if (st.shiftTimer > 0) target = gearRpm; // the drop into the next gear
      st.rpm = cut ? damp(st.rpm, Math.max(target, ENGINE.idle), 24, dt) : damp(st.rpm, target, 14, dt);
    }

    // Rev limiter: hard fuel cut, rpm sags, fuel back on.
    if (st.rpm >= ENGINE.limiter) {
      st.rpm = ENGINE.limiter;
      if (effPedal > 0.3) {
        st.cutTimer = ENGINE.limiterCut;
        events.push({ type: 'limiter' });
        if (random() < 0.35) pop(0.3 + random() * 0.4);
      }
    }
    if (st.cutTimer > 0) st.rpm -= 6500 * dt;

    // Load: what the cylinders are actually doing. Drops to zero
    // during cuts and lags into tall gears (5/6/7) before climbing back.
    const lagProgress = st.shiftLagTotal > 0 ? 1 - st.shiftLagTimer / st.shiftLagTotal : 1;
    const lagLoad = st.shiftLagTimer > 0 ? 0.35 + 0.65 * lagProgress : 1;
    st.load = damp(st.load, cut ? 0 : st.pedal * lagLoad, cut ? 40 : 12, dt);

    updateCrackle(dt);

    // Torque reaction for body rock (only meaningful when free-revving).
    const accel = dt > 0 ? (st.rpm - st.prevRpm) / dt : 0;
    const rockTarget = st.gear === N ? clamp(accel / 9000, -1, 1) : 0;
    st.rock = damp(st.rock, rockTarget, 10, dt);

    return snapshot();
  }

  function gearLabel() {
    if (st.phase === 'off' || st.phase === 'stopping') return '–';
    if (st.gear === N) return 'N';
    if (st.gear === R) return 'R';
    return `D${st.gear}`;
  }

  function driveFactor() {
    if (st.phase === 'cranking') return 0; // crank starter briefly before engaging launch clutch
    if (st.phase !== 'running' || st.gear <= 0) return st.gear === R ? 0.75 : 0.4;
    if (st.shiftTimer > 0) return st.gear >= 5 ? 0.02 : 0.14; // deep torque hole shifting into 5/6/7
    const ratio = ENGINE.gearTorque[st.gear - 1] ?? 0.32;
    const band = clamp((st.rpm - ENGINE.idle) / (ENGINE.redline - ENGINE.idle), 0, 1);
    const curve = 0.62 + 0.38 * Math.sin(band * Math.PI * 0.85);
    let lagMult = 1;
    if (st.shiftLagTimer > 0 && st.shiftLagTotal > 0) {
      const p = clamp(1 - st.shiftLagTimer / st.shiftLagTotal, 0, 1);
      // Deep hesitation at start of lag, then fast exponential jet-spool ramp
      lagMult = ENGINE.jetGears.includes(st.gear)
        ? 0.14 + 0.86 * (p ** 2.15)
        : 0.18 + 0.82 * (p * p * 0.55 + p * 0.45);
    }
    const surgeMult = st.jetSurgeTimer > 0 ? 1 + 0.28 * (st.jetSurgeTimer / 0.72) : 1;
    return ratio * curve * lagMult * surgeMult;
  }

  function snapshot() {
    const jetLagging =
      ENGINE.jetGears.includes(st.gear) &&
      (st.shiftTimer > 0 || (st.shiftLagTimer > 0 && st.jetKickPending));
    const jetSpool =
      ENGINE.jetGears.includes(st.gear) && st.shiftLagTotal > 0 && st.shiftLagTimer > 0
        ? clamp(1 - st.shiftLagTimer / st.shiftLagTotal, 0, 1)
        : 0;
    return {
      phase: st.phase,
      rpm: st.rpm,
      rpmNorm: clamp(st.rpm / ENGINE.limiter, 0, 1),
      gear: gearLabel(),
      gearNum: st.gear,
      shifting: st.shiftTimer > 0,
      jetLagging,
      jetSpool,
      jetSurging: st.jetSurgeTimer > 0,
      driveFactor: driveFactor(),
      load: st.load,
      rock: st.rock,
      cranking: st.phase === 'cranking',
      events,
    };
  }

  return {
    start,
    stop,
    update,
    get phase() {
      return st.phase;
    },
    get running() {
      return st.phase === 'running' || st.phase === 'cranking';
    },
  };
}
