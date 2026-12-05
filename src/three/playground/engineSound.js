import { clamp } from './math';

/* ─────────────────────────────────────────────────────────────
   Procedural flat-six engine sound (Web Audio). No samples:
   nothing to download, no licensing, and it follows the engine
   model exactly, gear shifts and limiter bounces included.

   How it's built
     The fundamental is the engine *cycle* (rpm / 120 Hz, one
     cycle = two crank turns). Every other sound is a harmonic
     of it, so the whole engine pitches as one instrument:
       • exhaust  custom periodic wave: strong 6th harmonic (a
                  flat-six fires 6× per cycle), a 3rd-harmonic
                  howl, and small random harmonics for burble,
                  through a soft-clip and a load-driven lowpass
       • intake   the same harmonics shaped around an induction
                  resonance; opens up with throttle
       • combustion noise, amplitude-modulated at the firing rate
       • idle lump: the whole engine pulses at the cycle rate when
                  the revs are low, fading out as they rise
       • gearbox whine, louder in reverse (straight-cut gears)
       • starter motor while cranking
       • overrun crackles / shift pops: short noise + thump bursts
       • electrics: flasher relay tick-tock, switch clicks, door
                  unlatch and the shut "thunk" (playSfx)

   Bus:  voices → distance → stereo pan → master → compressor
   ───────────────────────────────────────────────────────────── */

const HARMONICS = 40;
const SMOOTH = 0.02; // s — time constant for parameter changes

function seeded(seed) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function makeWave(ctx, amplitude, seed) {
  const rnd = seeded(seed);
  const real = new Float32Array(HARMONICS + 1);
  const imag = new Float32Array(HARMONICS + 1);
  for (let h = 1; h <= HARMONICS; h++) {
    const a = amplitude(h, rnd);
    const phase = rnd() * Math.PI * 2;
    real[h] = a * Math.cos(phase);
    imag[h] = a * Math.sin(phase);
  }
  return ctx.createPeriodicWave(real, imag);
}

const exhaustHarmonics = (h, rnd) => {
  if (h % 6 === 0) return 1 / Math.pow(h / 6, 0.9); // firing frequency + overtones
  if (h % 3 === 0) return 0.5 / (h / 3);            // bank-to-bank "howl"
  return (0.05 + rnd() * 0.09) / Math.sqrt(h);      // cycle-to-cycle irregularity
};

const intakeHarmonics = (h, rnd) => {
  const resonance = Math.exp(-((h - 18) ** 2) / 110);
  if (h % 6 === 0) return 0.25 + 0.9 * resonance;
  if (h % 3 === 0) return 0.1 + 0.4 * resonance;
  return 0.03 * rnd();
};

function softClipCurve(k = 2.4, n = 1024) {
  const curve = new Float32Array(n);
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(k * x) / norm;
  }
  return curve;
}

function noiseBuffer(ctx, seconds = 2) {
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buf.getChannelData(0);
  const rnd = seeded(7);
  for (let i = 0; i < data.length; i++) data[i] = rnd() * 2 - 1;
  return buf;
}

export function createEngineSound(ctx, { volume = 0.6, random = Math.random } = {}) {
  const nodes = [];
  const sources = [];
  const node = (n) => (nodes.push(n), n);
  const gain = (value = 1) => {
    const g = node(ctx.createGain());
    g.gain.value = value;
    return g;
  };
  const filter = (type, frequency, Q = 0.7) => {
    const f = node(ctx.createBiquadFilter());
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = Q;
    return f;
  };
  const osc = (type, frequency) => {
    const o = node(ctx.createOscillator());
    if (type) o.type = type;
    o.frequency.value = frequency;
    sources.push(o);
    return o;
  };
  const set = (param, value, tc = SMOOTH) => param.setTargetAtTime(value, ctx.currentTime, tc);

  const noise = noiseBuffer(ctx);

  // ── Output bus ──────────────────────────────────────────────
  const compressor = node(ctx.createDynamicsCompressor());
  compressor.threshold.value = -16;
  compressor.knee.value = 10;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.18;
  compressor.connect(ctx.destination);

  const master = gain(0);
  master.connect(compressor);
  const distance = gain(1);
  const panner = ctx.createStereoPanner ? node(ctx.createStereoPanner()) : null;
  if (panner) {
    distance.connect(panner);
    panner.connect(master);
  } else {
    distance.connect(master);
  }

  // ── Engine voices ───────────────────────────────────────────
  const engineLevel = gain(0);
  const lump = gain(1);
  engineLevel.connect(lump);
  lump.connect(distance);

  // Exhaust
  const exhaustOsc = osc(null, 10);
  exhaustOsc.setPeriodicWave(makeWave(ctx, exhaustHarmonics, 1234));
  const exhaustDrive = gain(0.5);
  const shaper = node(ctx.createWaveShaper());
  shaper.curve = softClipCurve();
  shaper.oversample = '2x';
  const exhaustTone = filter('lowpass', 300, 0.9);
  const exhaustOut = gain(0.55);
  exhaustOsc.connect(exhaustDrive).connect(shaper).connect(exhaustTone).connect(exhaustOut).connect(engineLevel);

  // Intake howl
  const intakeOsc = osc(null, 10);
  intakeOsc.setPeriodicWave(makeWave(ctx, intakeHarmonics, 4321));
  const intakeHp = filter('highpass', 220, 0.6);
  const intakeOut = gain(0);
  intakeOsc.connect(intakeHp).connect(intakeOut).connect(engineLevel);

  // Combustion noise, pulsing at the firing rate
  const noiseSrc = node(ctx.createBufferSource());
  noiseSrc.buffer = noise;
  noiseSrc.loop = true;
  sources.push(noiseSrc);
  const noiseBand = filter('bandpass', 900, 0.8);
  const noiseAm = gain(0);
  const noiseOut = gain(1);
  noiseSrc.connect(noiseBand).connect(noiseAm).connect(noiseOut).connect(engineLevel);
  const firingOsc = osc('sine', 45);
  const firingDepth = gain(0);
  firingOsc.connect(firingDepth).connect(noiseAm.gain);

  // Idle lump: amplitude pulse at the cycle rate
  const cycleOsc = osc('sine', 7.5);
  const lumpDepth = gain(0);
  cycleOsc.connect(lumpDepth).connect(lump.gain);

  // ── Drivetrain / starter / pops ─────────────────────────────
  const whineOsc = osc('sine', 300);
  const whineOut = gain(0);
  whineOsc.connect(whineOut).connect(distance);

  const starterOsc = osc('sawtooth', 150);
  const starterAm = gain(0.5);
  const starterLfo = osc('sine', 9);
  const starterLfoDepth = gain(0.45);
  starterLfo.connect(starterLfoDepth).connect(starterAm.gain);
  const starterTone = filter('lowpass', 900, 0.7);
  const starterOut = gain(0);
  starterOsc.connect(starterAm).connect(starterTone).connect(starterOut).connect(distance);

  const popHp = filter('highpass', 180, 0.7);
  const popBus = gain(0.9);
  popBus.connect(popHp).connect(distance);

  // Continuous guardrail / wall scrape noise (0 gain unless brushing a surface)
  const scrapeSrc = node(ctx.createBufferSource());
  scrapeSrc.buffer = noise;
  scrapeSrc.loop = true;
  sources.push(scrapeSrc);
  const scrapeBp = filter('bandpass', 1400, 1.8);
  const scrapeGain = gain(0);
  scrapeSrc.connect(scrapeBp).connect(scrapeGain).connect(distance);

  // Continuous tire-slip squeal when tires break traction in corners
  const tireSrc = node(ctx.createBufferSource());
  tireSrc.buffer = noise;
  tireSrc.loop = true;
  sources.push(tireSrc);
  const tireBp = filter('bandpass', 1350, 4.2);
  const tireGain = gain(0);
  tireSrc.connect(tireBp).connect(tireGain).connect(distance);

  // Jet turbine spool whistle (only active during gear 5 / 6 jet-lag ramp)
  const jetOsc = osc('sine', 950);
  const jetGain = gain(0);
  jetOsc.connect(jetGain).connect(distance);

  sources.forEach((s) => s.start());
  let lastCrashAt = -1;

  function playJetLag(strength = 0.85) {
    if (muted || ctx.state === 'closed') return;
    const t = ctx.currentTime + 0.002;
    const s = clamp(strength, 0.3, 1);
    // Blowoff / intake pressure drop whoosh when shifting into 5/6
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2100, t);
    bp.frequency.exponentialRampToValueAtTime(520, t + 0.42);
    bp.Q.value = 1.6;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.32 * s, t + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0005, t + 0.48);
    src.connect(bp).connect(env).connect(distance);
    src.start(t, random(), 0.55);
    src.onended = () => [src, bp, env].forEach((n) => n.disconnect());
  }

  function playJetSurge(strength = 0.9) {
    if (muted || ctx.state === 'closed') return;
    const t = ctx.currentTime + 0.002;
    const s = clamp(strength, 0.3, 1);

    // Afterburner ignition sub punch
    const punch = ctx.createOscillator();
    punch.type = 'sine';
    punch.frequency.setValueAtTime(72, t);
    punch.frequency.exponentialRampToValueAtTime(28, t + 0.35);
    const pEnv = ctx.createGain();
    pEnv.gain.setValueAtTime(0, t);
    pEnv.gain.linearRampToValueAtTime(0.65 * s, t + 0.01);
    pEnv.gain.exponentialRampToValueAtTime(0.0005, t + 0.42);
    punch.connect(pEnv).connect(distance);
    punch.start(t);
    punch.stop(t + 0.46);

    // Wide turbine/afterburner air roar sweeping upward
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(360, t);
    bp.frequency.exponentialRampToValueAtTime(1650, t + 0.38);
    bp.Q.value = 0.85;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.5 * s, t + 0.025);
    env.gain.exponentialRampToValueAtTime(0.0005, t + 0.58);
    src.connect(bp).connect(env).connect(distance);
    src.start(t, random(), 0.65);

    punch.onended = () => [punch, pEnv, src, bp, env].forEach((n) => n.disconnect());
  }

  function playCollision(strength = 0.5, surface = 'guardrail') {
    if (muted || ctx.state === 'closed') return;
    const t = ctx.currentTime + 0.002;
    if (t - lastCrashAt < 0.14) return;
    lastCrashAt = t;
    awakeUntil = Math.max(awakeUntil, performance.now() + 1800);
    syncContext();

    const s = clamp(strength, 0.08, 1);
    const dur = 0.2 + 0.25 * s;

    // 1. Sub chassis thump
    const thud = ctx.createOscillator();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(82 + s * 28, t);
    thud.frequency.exponentialRampToValueAtTime(26, t + 0.22);
    const thudEnv = ctx.createGain();
    thudEnv.gain.setValueAtTime(0, t);
    thudEnv.gain.linearRampToValueAtTime(0.85 * (0.45 + 0.55 * s), t + 0.004);
    thudEnv.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    thud.connect(thudEnv).connect(distance);
    thud.start(t);
    thud.stop(t + dur + 0.04);

    // 2. Crunch / impact burst
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const crunch = ctx.createBiquadFilter();
    crunch.type = 'bandpass';
    crunch.frequency.setValueAtTime(1600 + s * 900, t);
    crunch.frequency.exponentialRampToValueAtTime(340, t + dur * 0.85);
    crunch.Q.value = 1.05;
    const crunchEnv = ctx.createGain();
    crunchEnv.gain.setValueAtTime(0, t);
    crunchEnv.gain.linearRampToValueAtTime(0.95 * (0.35 + 0.65 * s), t + 0.003);
    crunchEnv.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    src.connect(crunch).connect(crunchEnv).connect(distance);
    src.start(t, random() * 1.2, dur + 0.05);

    // 3. Metallic rail / body panel ring
    const freqs = surface === 'guardrail' ? [230, 385] : [165, 290];
    const ringNodes = [];
    for (const f of freqs) {
      const r = ctx.createOscillator();
      r.type = 'sine';
      r.frequency.setValueAtTime(f + random() * 25, t);
      r.frequency.exponentialRampToValueAtTime(f * 0.82, t + 0.16);
      const rEnv = ctx.createGain();
      rEnv.gain.setValueAtTime(0, t);
      rEnv.gain.linearRampToValueAtTime(0.22 * s, t + 0.003);
      rEnv.gain.exponentialRampToValueAtTime(0.0004, t + 0.16);
      r.connect(rEnv).connect(distance);
      r.start(t);
      r.stop(t + 0.19);
      ringNodes.push(r, rEnv);
    }

    thud.onended = () => {
      [thud, thudEnv, src, crunch, crunchEnv, ...ringNodes].forEach((n) => n.disconnect());
    };
  }

  function playPop(strength) {
    const t = ctx.currentTime + 0.003;
    const decay = 0.025 + 0.07 * strength;

    // Crack: band-limited noise burst
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 500 + random() * 1800;
    band.Q.value = 0.9;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.9 * strength, t + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0005, t + decay);
    src.connect(band).connect(env).connect(popBus);
    src.start(t, random() * 1.5, decay + 0.05);

    // Thump: the pressure wave in the pipe
    const thump = ctx.createOscillator();
    thump.frequency.setValueAtTime(90 + random() * 50, t);
    thump.frequency.exponentialRampToValueAtTime(45, t + 0.07);
    const thumpEnv = ctx.createGain();
    thumpEnv.gain.setValueAtTime(0, t);
    thumpEnv.gain.linearRampToValueAtTime(0.7 * strength, t + 0.003);
    thumpEnv.gain.exponentialRampToValueAtTime(0.0005, t + 0.09);
    thump.connect(thumpEnv).connect(popBus);
    thump.start(t);
    thump.stop(t + 0.12);

    thump.onended = () => {
      [src, band, env, thump, thumpEnv].forEach((n) => n.disconnect());
    };
  }

  // One-shot "electrics" sounds: a click is a few ms of filtered
  // noise plus a short resonant ping; the door thunk is a low,
  // heavily damped thump with a muffled noise body.
  function click(t, { freq = 1800, level = 0.2, decay = 0.012, grit = 0.6 } = {}) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = freq;
    hp.Q.value = 2.5;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level * grit, t + 0.0008);
    env.gain.exponentialRampToValueAtTime(0.0003, t + decay);
    src.connect(hp).connect(env).connect(distance);
    src.start(t, random(), decay + 0.02);

    const ping = ctx.createOscillator();
    ping.frequency.value = freq * 0.55;
    const pingEnv = ctx.createGain();
    pingEnv.gain.setValueAtTime(level * 0.5, t);
    pingEnv.gain.exponentialRampToValueAtTime(0.0003, t + decay * 1.6);
    ping.connect(pingEnv).connect(distance);
    ping.start(t);
    ping.stop(t + decay * 2);
    ping.onended = () => [src, hp, env, ping, pingEnv].forEach((n) => n.disconnect());
  }

  function thunk(t) {
    const body = ctx.createOscillator();
    body.frequency.setValueAtTime(95, t);
    body.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const bodyEnv = ctx.createGain();
    bodyEnv.gain.setValueAtTime(0, t);
    bodyEnv.gain.linearRampToValueAtTime(0.9, t + 0.004);
    bodyEnv.gain.exponentialRampToValueAtTime(0.0005, t + 0.22);
    body.connect(bodyEnv).connect(distance);
    body.start(t);
    body.stop(t + 0.25);

    const src = ctx.createBufferSource();
    src.buffer = noise;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.7, t + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0005, t + 0.11);
    src.connect(lp).connect(env).connect(distance);
    src.start(t, random(), 0.15);
    body.onended = () => [body, bodyEnv, src, lp, env].forEach((n) => n.disconnect());
    click(t + 0.01, { freq: 2600, level: 0.12, decay: 0.02 }); // the latch catching
  }

  const SFX = {
    tick: (t) => click(t, { freq: 2100, level: 0.22 }),
    tock: (t) => click(t, { freq: 1500, level: 0.16 }),
    switch: (t) => click(t, { freq: 3000, level: 0.14, decay: 0.008 }),
    unlatch: (t) => {
      click(t, { freq: 2400, level: 0.2, decay: 0.02 });
      click(t + 0.045, { freq: 900, level: 0.25, decay: 0.05, grit: 1 });
    },
    thunk,
  };

  // ── Activity / visibility ───────────────────────────────────
  let muted = false;
  let active = false;
  let awakeUntil = 0; // one-shot sounds keep the context up briefly
  let suspendTimer = 0;

  const wantRunning = () => (active || performance.now() < awakeUntil) && !muted && !document.hidden;
  function syncContext() {
    clearTimeout(suspendTimer);
    if (ctx.state === 'closed') return;
    if (wantRunning()) {
      if (ctx.state !== 'running') ctx.resume().catch(() => { });
      if (!active) suspendTimer = setTimeout(syncContext, Math.max(50, awakeUntil - performance.now() + 50));
    } else {
      // Let the fade finish, then stop burning CPU.
      suspendTimer = setTimeout(() => {
        if (!wantRunning() && ctx.state === 'running') ctx.suspend().catch(() => { });
      }, 400);
    }
  }
  const onVisibility = () => syncContext();
  document.addEventListener('visibilitychange', onVisibility);

  return {
    context: ctx,

    /** Call from a user gesture at least once so the browser allows audio. */
    unlock() {
      if (ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => { });
    },

    /** One-shot: tick | tock | switch | unlatch | thunk */
    playSfx(name) {
      const fn = SFX[name];
      if (!fn || muted || ctx.state === 'closed') return;
      awakeUntil = Math.max(awakeUntil, performance.now() + 1500);
      syncContext();
      fn(ctx.currentTime + 0.005);
    },

    /** Impact crash sound scaled 0..1 by collision strength. */
    playCollision,

    setMuted(m) {
      muted = m;
      set(master.gain, muted ? 0 : volume, 0.06);
      syncContext();
    },

    /** Engine running (or spinning down)? When false the context sleeps. */
    setActive(a) {
      if (a === active) return;
      active = a;
      syncContext();
    },

    /**
     * @param s  engine snapshot from engineModel.update()
     * @param o  { speedRatio, distance (camera→car), pan (−1..1), scrape (0..1), slip (0..1) }
     */
    update(s, { speedRatio = 0, distance: dist = 8, pan = 0, scrape = 0, slip = 0 } = {}) {
      if (ctx.state !== 'running') return;

      const rpm = Math.max(s.rpm, 1);
      const fc = rpm / 120;
      const n = s.rpmNorm;
      const L = s.load;

      set(exhaustOsc.frequency, fc, 0.012);
      set(intakeOsc.frequency, fc, 0.012);
      set(cycleOsc.frequency, fc, 0.012);
      set(firingOsc.frequency, fc * 6, 0.012);

      let level = 1;
      if (s.phase === 'cranking') level = 0.35;
      else if (s.phase === 'stopping') level = clamp(s.rpm / 700, 0, 1);
      else if (s.phase === 'off') level = 0;
      set(engineLevel.gain, level, 0.04);

      // Exhaust: more drive and a brighter tone with load and revs.
      set(exhaustDrive.gain, 0.45 + 0.65 * L);
      set(exhaustTone.frequency, 140 + 650 * n + 2600 * L * (0.3 + 0.7 * n));
      set(exhaustOut.gain, 0.5 + 0.2 * n);

      // Intake opens up with the throttle.
      set(intakeOut.gain, (0.03 + 0.42 * L) * (0.2 + 0.8 * n));

      // Combustion noise.
      const noiseLevel = (0.02 + 0.1 * L) * (0.3 + 0.7 * n);
      set(noiseAm.gain, noiseLevel * 0.55);
      set(firingDepth.gain, noiseLevel * 0.45);
      set(noiseBand.frequency, 400 + 2600 * n);

      // Idle lump fades out as revs rise.
      const lumpAmt = 0.32 * (1 - n) ** 2;
      set(lump.gain, 1 - lumpAmt);
      set(lumpDepth.gain, lumpAmt);

      // Gearbox whine (pronounced straight-cut whine in Reverse only;
      // forward helical gears stay quiet in high-speed cruise/max speed).
      const sp = Math.abs(speedRatio);
      const reverse = s.gear === 'R';
      const fwdFade = Math.max(0, 1 - Math.max(0, (s.gearNum || 0) - 2) * 0.25);
      set(whineOsc.frequency, reverse ? 220 + sp * 2400 : 150 + sp * 380);
      set(
        whineOut.gain,
        reverse ? 0.048 * Math.min(1, sp * 5) : 0.0022 * sp * L * fwdFade,
        0.08
      );

      // Starter motor.
      set(starterOut.gain, s.phase === 'cranking' ? 0.2 : 0, s.phase === 'cranking' ? 0.02 : 0.05);

      // Guardrail / wall scrape noise.
      const scr = clamp(scrape, 0, 1);
      set(scrapeBp.frequency, 850 + clamp(Math.abs(speedRatio), 0, 1) * 2300, 0.03);
      set(scrapeGain.gain, scr > 0.02 ? scr * 0.42 : 0, scr > 0.02 ? 0.02 : 0.05);

      // Tire slip squeal in hard corners.
      const sl = clamp(slip, 0, 1);
      set(tireBp.frequency, 1150 + clamp(sp, 0, 1) * 750, 0.04);
      set(tireGain.gain, sl > 0.12 ? (sl - 0.12) * 0.2 : 0, 0.04);

      // Jet turbine spool whistle during gear 5 / 6 lag & surge.
      const spool = s.jetSpool || 0;
      const jetActive = spool > 0.02 || s.jetSurging;
      set(jetOsc.frequency, 880 + spool * 1650 + (s.jetSurging ? 450 : 0), 0.04);
      set(jetGain.gain, jetActive ? (0.015 + spool * 0.032) * (0.4 + 0.6 * L) : 0, 0.05);

      // Space: quieter with distance, panned to where the car is on screen.
      set(distance.gain, clamp(1 / (1 + Math.max(0, dist - 7) * 0.07), 0.4, 1), 0.08);
      if (panner) set(panner.pan, clamp(pan, -0.75, 0.75), 0.08);

      for (const e of s.events) {
        if (e.type === 'pop') playPop(e.strength);
        else if (e.type === 'catch') playPop(0.45);
        else if (e.type === 'jetLag') playJetLag(e.strength);
        else if (e.type === 'jetKick') playJetSurge(e.strength);
      }
    },

    dispose() {
      clearTimeout(suspendTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      sources.forEach((s) => {
        try {
          s.stop();
        } catch {
          /* already stopped */
        }
      });
      nodes.forEach((n) => n.disconnect());
      if (ctx.state !== 'closed') ctx.close().catch(() => { });
    },
  };
}

/** Creates an AudioContext, or null where Web Audio is unavailable. */
export function createAudioContext() {
  const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!AC) return null;
  try {
    return new AC({ latencyHint: 'interactive' });
  } catch {
    return null;
  }
}
