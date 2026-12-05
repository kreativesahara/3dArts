import * as THREE from 'three';
import { damp, dampFactor } from './math';

/* ─────────────────────────────────────────────────────────────
   Exhaust FX, driven by the same engine state as the sound:

   • Smoke   puffs out of the tailpipes with throttle: more,
             faster and denser the harder the engine works, a
             big cloud when it first fires up, a thin wisp at
             idle. Particles live in *world* space, so the car
             drives out of its own smoke; they billow (grow),
             rise, slow down in the air and fade.
             One THREE.Points draw call for the whole pool.
   • Flames  HDR additive sprites at the pipes, flashed by the
             engine's 'pop' events; bloom turns them into glow.

   The model has no named exhaust parts, so the twin centre
   tailpipes are placed proportionally to the car's bounds.
   ───────────────────────────────────────────────────────────── */

function radialTexture(stops, { noise = 0 } = {}) {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  stops.forEach(([at, color]) => grad.addColorStop(at, color));
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  // Lumpy alpha so smoke doesn't read as perfect discs.
  if (noise > 0) {
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = size * (0.22 + Math.random() * 0.25);
      const x = size / 2 + Math.cos(a) * r;
      const y = size / 2 + Math.sin(a) * r;
      const blob = g.createRadialGradient(x, y, 0, x, y, size * 0.16);
      blob.addColorStop(0, `rgba(0,0,0,${noise})`);
      blob.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = blob;
      g.fillRect(0, 0, size, size);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const HOT = new THREE.Color(4.5, 2.2, 0.9);  // orange core, bloom-bright
const BLUE = new THREE.Color(1.2, 1.8, 5.0); // lean blue flash
const JET = new THREE.Color(1.8, 3.8, 7.5);  // intense afterburner blue-white cone

// ── Smoke tuning ────────────────────────────────────────────────
const SMOKE = {
  idleRate: 2.5,   // particles/s per pipe at idle
  loadRate: 38,    // extra particles/s per pipe at full load
  life: [1.3, 2.4],
  startSize: 0.22,
  endSize: [1.1, 2.2],
  exitSpeed: [1.0, 3.6], // m/s out of the pipe, idle → full load
  spread: 0.45,
  drag: 2.2,       // 1/s — smoke stops quickly in still air
  lift: 0.35,      // m/s² of buoyancy
  opacity: [0.1, 0.42], // idle → full load
  color: new THREE.Color(0.22, 0.22, 0.25), // linear; dim, so the garage lights it
};

const smokeVertex = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute float aSpin;
  uniform float uScale;
  varying float vAlpha;
  varying float vSpin;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / max(-mv.z, 0.1);
    gl_Position = projectionMatrix * mv;
    vAlpha = aAlpha;
    vSpin = aSpin;
  }
`;
const smokeFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  varying float vAlpha;
  varying float vSpin;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float c = cos(vSpin), s = sin(vSpin);
    p = mat2(c, -s, s, c) * p + 0.5;
    float a = texture2D(uMap, p).a * vAlpha;
    if (a < 0.003) discard;
    gl_FragColor = vec4(uColor, a);
  }
`;

export function createExhaustFx(car, { scene, renderer, camera, maxParticles = 180, random = Math.random }) {
  const { length, width, height } = car.size;
  const pipes = [-1, 1].map((side) => new THREE.Vector3(side * width * 0.075, height * 0.2, length * 0.5 + 0.08));

  // ── Flames ──────────────────────────────────────────────────
  const flameTex = radialTexture([
    [0, 'rgba(255,255,255,1)'],
    [0.25, 'rgba(255,220,160,0.85)'],
    [0.6, 'rgba(255,120,40,0.3)'],
    [1, 'rgba(255,60,0,0)'],
  ]);
  const flames = pipes.map((pos) => {
    const material = new THREE.SpriteMaterial({
      map: flameTex,
      color: HOT.clone(),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      fog: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.position.copy(pos);
    sprite.visible = false;
    sprite.renderOrder = 11;
    car.body.add(sprite);
    return { sprite, material, energy: 0 };
  });

  // ── Smoke pool ──────────────────────────────────────────────
  const N = maxParticles;
  const position = new Float32Array(N * 3);
  const size = new Float32Array(N);
  const alpha = new Float32Array(N);
  const spin = new Float32Array(N);
  const vel = new Float32Array(N * 3);
  const age = new Float32Array(N);
  const life = new Float32Array(N).fill(0);
  const endSize = new Float32Array(N);
  const peakAlpha = new Float32Array(N);
  const spinRate = new Float32Array(N);
  let cursor = 0;
  let live = 0;

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage);
  const sizeAttr = new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage);
  const alphaAttr = new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage);
  const spinAttr = new THREE.BufferAttribute(spin, 1).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('aSize', sizeAttr);
  geometry.setAttribute('aAlpha', alphaAttr);
  geometry.setAttribute('aSpin', spinAttr);

  const smokeTex = radialTexture(
    [
      [0, 'rgba(255,255,255,0.9)'],
      [0.45, 'rgba(255,255,255,0.45)'],
      [1, 'rgba(255,255,255,0)'],
    ],
    { noise: 0.5 }
  );
  const smokeMaterial = new THREE.ShaderMaterial({
    vertexShader: smokeVertex,
    fragmentShader: smokeFragment,
    uniforms: {
      uMap: { value: smokeTex },
      uColor: { value: SMOKE.color.clone() },
      uScale: { value: 500 },
    },
    transparent: true,
    depthWrite: false,
  });
  const smoke = new THREE.Points(geometry, smokeMaterial);
  smoke.frustumCulled = false; // particles roam; the bounds would go stale
  smoke.renderOrder = 10;
  scene.add(smoke);
  // Compile the shader now, not on the first throttle press (a hitch).
  renderer.compile(smoke, camera, scene);
  smoke.visible = false;

  // Scratch
  const pipeWorld = new THREE.Vector3();
  const rear = new THREE.Vector3();
  const carVel = new THREE.Vector3();
  const lastCarPos = car.rig.position.clone();
  const bufferSize = new THREE.Vector2();
  const emitDebt = [0, 0];
  const lerp = THREE.MathUtils.lerp;

  function emit(pipeIndex, load, { burst = 1 } = {}) {
    const i = cursor;
    cursor = (cursor + 1) % N;
    pipeWorld.copy(pipes[pipeIndex]);
    car.body.localToWorld(pipeWorld);
    position.set([pipeWorld.x, pipeWorld.y, pipeWorld.z], i * 3);

    const exit = lerp(SMOKE.exitSpeed[0], SMOKE.exitSpeed[1], load) * burst;
    const sp = SMOKE.spread * (0.6 + load * 0.6);
    vel[i * 3] = rear.x * exit + (random() - 0.5) * sp + carVel.x * 0.4;
    vel[i * 3 + 1] = 0.15 + random() * 0.3;
    vel[i * 3 + 2] = rear.z * exit + (random() - 0.5) * sp + carVel.z * 0.4;

    age[i] = 0;
    life[i] = lerp(SMOKE.life[0], SMOKE.life[1], random()) * (0.8 + load * 0.4);
    endSize[i] = lerp(SMOKE.endSize[0], SMOKE.endSize[1], random()) * (0.6 + load * 0.6) * Math.min(burst, 1.6);
    peakAlpha[i] = lerp(SMOKE.opacity[0], SMOKE.opacity[1], load) * (0.75 + random() * 0.5);
    spin[i] = random() * Math.PI * 2;
    spinRate[i] = (random() - 0.5) * 1.2;
  }

  function puff(count, load, burst) {
    for (let k = 0; k < count; k++) emit(k % 2, load, { burst });
  }

  return {
    /** strength 0..1 — a backfire: flame flash plus a dark puff. */
    pop(strength) {
      for (const f of flames) {
        // Pipes don't fire in perfect unison.
        if (random() < 0.25) continue;
        f.energy = Math.min(1.4, f.energy + strength * (0.7 + random() * 0.6));
        f.material.color.copy(random() < 0.2 ? BLUE : HOT);
        f.material.rotation = random() * Math.PI * 2;
      }
      if (strength > 0.5) puff(2, 0.8, 1.2);
    },

    /** The engine catching: a cloud from a cold start. */
    startPuff() {
      puff(22, 0.9, 1.5);
    },

    /** Gear 5 / 6 jet afterburner surge burst out of twin tailpipes. */
    jetBurst(strength = 0.9) {
      for (const f of flames) {
        f.energy = Math.min(2.0, Math.max(f.energy, 1.2 + strength * 0.7));
        f.material.color.copy(JET);
        f.material.rotation = random() * Math.PI * 2;
      }
      puff(12, 1.0, 1.65);
    },

    /**
     * @param dt
     * @param engine  engine snapshot ({ phase, load, rpmNorm }) or null when off
     */
    update(dt, engine) {
      // Car pose → exhaust direction + velocity (for inheriting motion).
      const yaw = car.rig.rotation.y;
      rear.set(Math.sin(yaw), 0, Math.cos(yaw)); // rig front is −Z, so +Z is out the back
      if (dt > 0) carVel.subVectors(car.rig.position, lastCarPos).divideScalar(dt);
      lastCarPos.copy(car.rig.position);

      // ── Emit ──
      const running = engine && engine.phase === 'running';
      if (running) {
        const load = engine.load;
        const rate = SMOKE.idleRate + SMOKE.loadRate * load * (0.6 + 0.4 * engine.rpmNorm);
        for (let p = 0; p < 2; p++) {
          emitDebt[p] += rate * dt;
          while (emitDebt[p] >= 1) {
            emitDebt[p] -= 1;
            emit(p, load);
          }
        }
      }

      // ── Simulate ──
      const drag = dampFactor(SMOKE.drag, dt);
      live = 0;
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) continue;
        age[i] += dt;
        const t = age[i] / life[i];
        if (t >= 1) {
          life[i] = 0;
          alpha[i] = 0;
          size[i] = 0;
          continue;
        }
        live++;
        const j = i * 3;
        vel[j] -= vel[j] * drag;
        vel[j + 2] -= vel[j + 2] * drag;
        vel[j + 1] += SMOKE.lift * dt - vel[j + 1] * drag * 0.3;
        position[j] += vel[j] * dt;
        position[j + 1] += vel[j + 1] * dt;
        position[j + 2] += vel[j + 2] * dt;
        // Billow: fast growth that eases out.
        size[i] = lerp(SMOKE.startSize, endSize[i], 1 - (1 - t) ** 2.2);
        // Quick fade-in, long fade-out.
        alpha[i] = peakAlpha[i] * Math.min(1, t / 0.08) * (1 - t) ** 1.5;
        spin[i] += spinRate[i] * dt;
      }
      smoke.visible = live > 0;
      if (live > 0) {
        posAttr.needsUpdate = sizeAttr.needsUpdate = alphaAttr.needsUpdate = spinAttr.needsUpdate = true;
        // Point size is in framebuffer pixels: world size × (px per unit at 1 m).
        renderer.getDrawingBufferSize(bufferSize);
        smokeMaterial.uniforms.uScale.value = bufferSize.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
      }

      // ── Flames ──
      if (engine?.jetSurging) {
        for (const f of flames) {
          f.energy = Math.max(f.energy, 0.72 + random() * 0.35);
          f.material.color.copy(JET);
        }
      }
      for (const f of flames) {
        if (f.energy <= 0.005) {
          f.sprite.visible = false;
          f.energy = 0;
          continue;
        }
        f.energy = damp(f.energy, 0, engine?.jetSurging ? 9 : 22, dt);
        const e = f.energy;
        f.sprite.visible = true;
        f.material.opacity = Math.min(1, e);
        const s = 0.18 + e * 0.48;
        f.sprite.scale.set(s, s * (0.8 + random() * 0.4), 1);
      }
    },

    get liveParticles() {
      return live;
    },

    dispose() {
      for (const f of flames) {
        car.body.remove(f.sprite);
        f.material.dispose();
      }
      flameTex.dispose();
      scene.remove(smoke);
      geometry.dispose();
      smokeMaterial.dispose();
      smokeTex.dispose();
    },
  };
}
