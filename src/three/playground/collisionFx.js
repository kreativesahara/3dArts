import * as THREE from 'three';

/* ─────────────────────────────────────────────────────────────
   Collision FX (sparks, dust cloud, and HDR impact flash).

   • Sparks  one THREE.Points draw call using HDR additive colors
             so UnrealBloom turns metal-on-rail/wall hits into
             glowing showers that bounce off the floor.
   • Dust    one THREE.Points draw call for impact debris/smoke.
   • Flash   additive shockwave sprite at the point of impact.
   ───────────────────────────────────────────────────────────── */

const SPARK_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aHeat;
  uniform float uScale;
  varying float vHeat;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / max(-mv.z, 0.1);
    gl_Position = projectionMatrix * mv;
    vHeat = aHeat;
  }
`;

const SPARK_FRAGMENT = /* glsl */ `
  varying float vHeat;
  void main() {
    if (vHeat <= 0.005) discard;
    vec2 p = gl_PointCoord - 0.5;
    float d2 = dot(p, p);
    if (d2 > 0.25) discard;
    float core = exp(-d2 * 18.0);
    // Hot white-yellow core cooling to deep orange ember.
    vec3 col = mix(vec3(3.8, 1.1, 0.15), vec3(6.5, 4.8, 2.2), vHeat);
    gl_FragColor = vec4(col * core * vHeat, core * vHeat);
  }
`;

const DUST_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  uniform float uScale;
  varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / max(-mv.z, 0.1);
    gl_Position = projectionMatrix * mv;
    vAlpha = aAlpha;
  }
`;

const DUST_FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  varying float vAlpha;
  void main() {
    float a = texture2D(uMap, gl_PointCoord).a * vAlpha;
    if (a < 0.004) discard;
    gl_FragColor = vec4(0.32, 0.34, 0.38, a);
  }
`;

function createSoftCircleTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.4, 'rgba(255,220,170,0.45)');
  grad.addColorStop(1, 'rgba(255,140,60,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCollisionFx(
  scene,
  { renderer, camera, floorY = -0.5, maxSparks = 140, maxDust = 48, random = Math.random }
) {
  const lerp = THREE.MathUtils.lerp;

  // ── Sparks ──
  const sparkPos = new Float32Array(maxSparks * 3);
  const sparkSize = new Float32Array(maxSparks);
  const sparkHeat = new Float32Array(maxSparks);
  const sparkVel = new Float32Array(maxSparks * 3);
  const sparkAge = new Float32Array(maxSparks);
  const sparkLife = new Float32Array(maxSparks);
  let sparkCursor = 0;

  const sparkGeo = new THREE.BufferGeometry();
  const sPosAttr = new THREE.BufferAttribute(sparkPos, 3).setUsage(THREE.DynamicDrawUsage);
  const sSizeAttr = new THREE.BufferAttribute(sparkSize, 1).setUsage(THREE.DynamicDrawUsage);
  const sHeatAttr = new THREE.BufferAttribute(sparkHeat, 1).setUsage(THREE.DynamicDrawUsage);
  sparkGeo.setAttribute('position', sPosAttr);
  sparkGeo.setAttribute('aSize', sSizeAttr);
  sparkGeo.setAttribute('aHeat', sHeatAttr);

  const sparkMat = new THREE.ShaderMaterial({
    vertexShader: SPARK_VERTEX,
    fragmentShader: SPARK_FRAGMENT,
    uniforms: { uScale: { value: 500 } },
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const sparks = new THREE.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  sparks.renderOrder = 12;
  scene.add(sparks);
  renderer.compile(sparks, camera, scene);
  sparks.visible = false;

  // ── Dust cloud ──
  const dustPos = new Float32Array(maxDust * 3);
  const dustSize = new Float32Array(maxDust);
  const dustAlpha = new Float32Array(maxDust);
  const dustVel = new Float32Array(maxDust * 3);
  const dustAge = new Float32Array(maxDust);
  const dustLife = new Float32Array(maxDust);
  const dustEnd = new Float32Array(maxDust);
  let dustCursor = 0;

  const dustGeo = new THREE.BufferGeometry();
  const dPosAttr = new THREE.BufferAttribute(dustPos, 3).setUsage(THREE.DynamicDrawUsage);
  const dSizeAttr = new THREE.BufferAttribute(dustSize, 1).setUsage(THREE.DynamicDrawUsage);
  const dAlphaAttr = new THREE.BufferAttribute(dustAlpha, 1).setUsage(THREE.DynamicDrawUsage);
  dustGeo.setAttribute('position', dPosAttr);
  dustGeo.setAttribute('aSize', dSizeAttr);
  dustGeo.setAttribute('aAlpha', dAlphaAttr);

  const circleTex = createSoftCircleTexture();
  const dustMat = new THREE.ShaderMaterial({
    vertexShader: DUST_VERTEX,
    fragmentShader: DUST_FRAGMENT,
    uniforms: {
      uMap: { value: circleTex },
      uScale: { value: 500 },
    },
    transparent: true,
    depthWrite: false,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  dust.renderOrder = 9;
  scene.add(dust);
  renderer.compile(dust, camera, scene);
  dust.visible = false;

  // ── Impact flash sprite ──
  const flashMat = new THREE.SpriteMaterial({
    map: circleTex,
    color: new THREE.Color(5.5, 3.0, 1.1),
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const flash = new THREE.Sprite(flashMat);
  flash.visible = false;
  flash.renderOrder = 13;
  scene.add(flash);
  let flashEnergy = 0;
  let scrapeDebt = 0;
  let lastImpactAt = -1;
  const bufferSize = new THREE.Vector2();

  function spawnSpark(x, y, z, nx, nz, strength) {
    const i = sparkCursor;
    sparkCursor = (sparkCursor + 1) % maxSparks;
    const j = i * 3;
    sparkPos[j] = x + (random() - 0.5) * 0.25;
    sparkPos[j + 1] = y + (random() - 0.5) * 0.22;
    sparkPos[j + 2] = z + (random() - 0.5) * 0.25;

    // Reflect off wall normal + wide tangent spray
    const tx = -nz;
    const tz = nx;
    const speed = (4.5 + random() * 11) * (0.45 + strength * 0.75);
    const tangent = (random() - 0.5) * 2.2;
    const outward = 0.25 + random() * 0.9;
    sparkVel[j] = (nx * outward + tx * tangent) * speed * 0.5;
    sparkVel[j + 1] = (0.35 + random() * 0.95) * speed * 0.45;
    sparkVel[j + 2] = (nz * outward + tz * tangent) * speed * 0.5;

    sparkAge[i] = 0;
    sparkLife[i] = 0.22 + random() * (0.38 + strength * 0.28);
    sparkSize[i] = 0.08 + random() * 0.14;
    sparkHeat[i] = 1;
  }

  function spawnDust(x, y, z, nx, nz, strength) {
    const i = dustCursor;
    dustCursor = (dustCursor + 1) % maxDust;
    const j = i * 3;
    dustPos[j] = x + (random() - 0.5) * 0.45;
    dustPos[j + 1] = Math.max(floorY + 0.15, y - 0.15 + random() * 0.25);
    dustPos[j + 2] = z + (random() - 0.5) * 0.45;

    const spread = 1.6 + strength * 3.2;
    dustVel[j] = nx * (0.8 + random() * 1.8) + (random() - 0.5) * spread;
    dustVel[j + 1] = 0.6 + random() * 1.4;
    dustVel[j + 2] = nz * (0.8 + random() * 1.8) + (random() - 0.5) * spread;

    dustAge[i] = 0;
    dustLife[i] = 0.55 + random() * 0.65;
    dustEnd[i] = 0.9 + random() * (1.2 + strength);
    dustSize[i] = 0.3;
    dustAlpha[i] = 0.35;
  }

  return {
    emitImpact({ x, y, z, nx = 0, nz = 1, impact = 0.5 }) {
      const now = performance.now();
      if (now - lastImpactAt < 90) return;
      lastImpactAt = now;

      const s = THREE.MathUtils.clamp(impact, 0.1, 1);
      const sparkCount = Math.round(12 + s * 30);
      for (let k = 0; k < sparkCount; k++) spawnSpark(x, y, z, nx, nz, s);

      const dustCount = Math.round(4 + s * 9);
      for (let k = 0; k < dustCount; k++) spawnDust(x, y, z, nx, nz, s);

      flash.position.set(x + nx * 0.08, y, z + nz * 0.08);
      flashEnergy = Math.max(flashEnergy, 0.5 + s * 0.9);
      flash.visible = true;
    },

    emitScrape({ x, y, z, nx = 0, nz = 1, scrape = 0.4 }, dt) {
      const s = THREE.MathUtils.clamp(scrape, 0.05, 1);
      scrapeDebt += (18 + s * 65) * dt;
      while (scrapeDebt >= 1) {
        scrapeDebt -= 1;
        spawnSpark(x, y, z, nx, nz, s * 0.65);
      }
      if (random() < s * 10 * dt) spawnDust(x, y, z, nx, nz, s * 0.4);
    },

    update(dt) {
      let liveSparks = 0;
      for (let i = 0; i < maxSparks; i++) {
        if (sparkLife[i] <= 0) continue;
        sparkAge[i] += dt;
        const t = sparkAge[i] / sparkLife[i];
        if (t >= 1) {
          sparkLife[i] = 0;
          sparkHeat[i] = 0;
          sparkSize[i] = 0;
          continue;
        }
        liveSparks++;
        const j = i * 3;
        sparkVel[j] *= 1 - Math.min(0.9, 1.4 * dt);
        sparkVel[j + 2] *= 1 - Math.min(0.9, 1.4 * dt);
        sparkVel[j + 1] -= 15.0 * dt;
        sparkPos[j] += sparkVel[j] * dt;
        sparkPos[j + 1] += sparkVel[j + 1] * dt;
        sparkPos[j + 2] += sparkVel[j + 2] * dt;
        if (sparkPos[j + 1] < floorY + 0.025) {
          sparkPos[j + 1] = floorY + 0.025;
          sparkVel[j + 1] = Math.abs(sparkVel[j + 1]) * 0.45;
          sparkVel[j] *= 0.78;
          sparkVel[j + 2] *= 0.78;
        }
        sparkHeat[i] = (1 - t) ** 1.35;
      }

      let liveDust = 0;
      for (let i = 0; i < maxDust; i++) {
        if (dustLife[i] <= 0) continue;
        dustAge[i] += dt;
        const t = dustAge[i] / dustLife[i];
        if (t >= 1) {
          dustLife[i] = 0;
          dustAlpha[i] = 0;
          dustSize[i] = 0;
          continue;
        }
        liveDust++;
        const j = i * 3;
        const drag = Math.min(0.9, 2.8 * dt);
        dustVel[j] -= dustVel[j] * drag;
        dustVel[j + 1] += 0.35 * dt - dustVel[j + 1] * drag * 0.4;
        dustVel[j + 2] -= dustVel[j + 2] * drag;
        dustPos[j] += dustVel[j] * dt;
        dustPos[j + 1] += dustVel[j + 1] * dt;
        dustPos[j + 2] += dustVel[j + 2] * dt;
        dustSize[i] = lerp(0.32, dustEnd[i], 1 - (1 - t) ** 2);
        dustAlpha[i] = 0.38 * Math.min(1, t / 0.1) * (1 - t) ** 1.6;
      }

      const activePoints = liveSparks > 0 || liveDust > 0;
      if (activePoints) {
        renderer.getDrawingBufferSize(bufferSize);
        const scale = bufferSize.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
        if (liveSparks > 0) {
          sPosAttr.needsUpdate = sSizeAttr.needsUpdate = sHeatAttr.needsUpdate = true;
          sparkMat.uniforms.uScale.value = scale;
        }
        if (liveDust > 0) {
          dPosAttr.needsUpdate = dSizeAttr.needsUpdate = dAlphaAttr.needsUpdate = true;
          dustMat.uniforms.uScale.value = scale;
        }
      }
      sparks.visible = liveSparks > 0;
      dust.visible = liveDust > 0;

      if (flashEnergy > 0.01) {
        flashEnergy = Math.max(0, flashEnergy - dt * 6.5);
        const sc = 0.7 + (1.2 - flashEnergy) * 1.4;
        flash.scale.set(sc, sc, 1);
        flashMat.opacity = Math.min(1, flashEnergy);
        flash.visible = flashEnergy > 0.01;
      } else {
        flash.visible = false;
      }
    },

    dispose() {
      scene.remove(sparks, dust, flash);
      sparkGeo.dispose();
      sparkMat.dispose();
      dustGeo.dispose();
      dustMat.dispose();
      flashMat.dispose();
      circleTex.dispose();
    },
  };
}
