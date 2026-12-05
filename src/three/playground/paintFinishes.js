import * as THREE from 'three';

/* ─────────────────────────────────────────────────────────────
   Procedural automotive paint finishes & full-body wraps:
     - gloss, matte, metallic (flake normal/roughness),
       satin, carbon (2x2 twill weave), wrap (stripes / camo /
       chameleon / forged carbon).

   Every modified MeshStandardMaterial remembers its pristine
   original maps/onBeforeCompile so switching back cleanly
   restores stock PBR properties without shader/texture leaks.
   ───────────────────────────────────────────────────────────── */

export const PAINT_FINISHES = [
  { id: 'gloss', label: 'Gloss', metalness: 0.12, roughness: 0.12, clearcoat: 1.0, clearcoatRoughness: 0.04 },
  { id: 'matte', label: 'Matte', metalness: 0.06, roughness: 0.78, clearcoat: 0.0, clearcoatRoughness: 1.0 },
  { id: 'metallic', label: 'Metallic Flake', metalness: 0.78, roughness: 0.24, clearcoat: 1.0, clearcoatRoughness: 0.08 },
  { id: 'satin', label: 'Satin', metalness: 0.42, roughness: 0.42, clearcoat: 0.24, clearcoatRoughness: 0.36 },
  { id: 'carbon', label: 'Carbon', metalness: 0.26, roughness: 0.28, clearcoat: 0.96, clearcoatRoughness: 0.07 },
  { id: 'wrap', label: 'Body Wrap', metalness: 0.24, roughness: 0.26, clearcoat: 0.78, clearcoatRoughness: 0.14 },
];

export const BODY_WRAP_STYLES = [
  { id: 'stripes', label: 'Racing Stripes' },
  { id: 'chameleon', label: 'Chameleon' },
  { id: 'camo', label: 'Stealth Camo' },
  { id: 'forged', label: 'Forged Carbon' },
];

export const FINISH_MAP = Object.fromEntries(PAINT_FINISHES.map((f) => [f.id, f]));

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createPaintSystem() {
  const sharedCarInvWorld = { value: new THREE.Matrix4() };
  const sharedCarHalfWidth = { value: 1.45 };
  const textureCache = new Map();
  const origStateMap = new WeakMap();

  function makeCanvas(size = 256) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    return { canvas, ctx: canvas.getContext('2d') };
  }

  function wrapTex(canvas, { repeat = 10, srgb = true } = {}) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  function getFlakeMaps() {
    if (textureCache.has('flake')) return textureCache.get('flake');
    const size = 256;
    const nCan = makeCanvas(size);
    const rCan = makeCanvas(size);
    const rand = mulberry32(1337);

    // Flat blue neutral normal background + micro metallic crystal facets
    nCan.ctx.fillStyle = 'rgb(128,128,255)';
    nCan.ctx.fillRect(0, 0, size, size);
    rCan.ctx.fillStyle = 'rgb(70,70,70)';
    rCan.ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 4200; i++) {
      const x = Math.floor(rand() * size);
      const y = Math.floor(rand() * size);
      const nx = Math.floor(110 + rand() * 36);
      const ny = Math.floor(110 + rand() * 36);
      nCan.ctx.fillStyle = `rgb(${nx},${ny},255)`;
      nCan.ctx.fillRect(x, y, 2, 2);

      const g = Math.floor(38 + rand() * 68);
      rCan.ctx.fillStyle = `rgb(${g},${g},${g})`;
      rCan.ctx.fillRect(x, y, 2, 2);
    }

    const pair = {
      normalMap: wrapTex(nCan.canvas, { repeat: 24, srgb: false }),
      roughnessMap: wrapTex(rCan.canvas, { repeat: 24, srgb: false }),
    };
    textureCache.set('flake', pair);
    return pair;
  }

  function getCarbonMaps() {
    if (textureCache.has('carbon')) return textureCache.get('carbon');
    const size = 256;
    const aCan = makeCanvas(size);
    const rCan = makeCanvas(size);
    const cell = 16;

    for (let y = 0; y < size; y += cell) {
      for (let x = 0; x < size; x += cell) {
        const ix = (x / cell) | 0;
        const iy = (y / cell) | 0;
        const phase = (ix + iy) % 4;
        const warp = phase < 2;

        // 2x2 diagonal twill weave shading (neutral greys so paint color tints cleanly)
        const g1 = warp ? '#b8bec7' : '#565d68';
        const g2 = warp ? '#8f96a2' : '#3a404a';
        const grad = aCan.ctx.createLinearGradient(x, y, x + cell, y + cell);
        grad.addColorStop(0, g1);
        grad.addColorStop(0.5, g2);
        grad.addColorStop(1, g1);
        aCan.ctx.fillStyle = grad;
        aCan.ctx.fillRect(x, y, cell, cell);

        const rg = warp ? 72 : 128;
        rCan.ctx.fillStyle = `rgb(${rg},${rg},${rg})`;
        rCan.ctx.fillRect(x, y, cell, cell);
      }
    }

    const res = {
      map: wrapTex(aCan.canvas, { repeat: 28, srgb: true }),
      roughnessMap: wrapTex(rCan.canvas, { repeat: 28, srgb: false }),
    };
    textureCache.set('carbon', res);
    return res;
  }

  function getCamoMap() {
    if (textureCache.has('camo')) return textureCache.get('camo');
    const size = 512;
    const { ctx, canvas } = makeCanvas(size);
    const rand = mulberry32(9091);

    ctx.fillStyle = '#c8ced8';
    ctx.fillRect(0, 0, size, size);
    const tones = ['#949ca8', '#68717e', '#3c424c', '#e6ebf2'];
    for (let i = 0; i < 65; i++) {
      ctx.fillStyle = tones[Math.floor(rand() * tones.length)];
      const cx = rand() * size;
      const cy = rand() * size;
      const sides = 3 + Math.floor(rand() * 3);
      const rad = 28 + rand() * 88;
      // Draw wrapped tiles across seam edges for seamless tiling
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          ctx.beginPath();
          for (let s = 0; s < sides; s++) {
            const a = (s / sides) * Math.PI * 2 + (rand() - 0.5) * 0.4;
            const r = rad * (0.65 + rand() * 0.55);
            const px = cx + ox + Math.cos(a) * r;
            const py = cy + oy + Math.sin(a) * r;
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    const map = wrapTex(canvas, { repeat: 4, srgb: true });
    textureCache.set('camo', map);
    return map;
  }

  function getForgedCarbonMaps() {
    if (textureCache.has('forged')) return textureCache.get('forged');
    const size = 256;
    const aCan = makeCanvas(size);
    const rCan = makeCanvas(size);
    const rand = mulberry32(4242);

    aCan.ctx.fillStyle = '#4c525c';
    aCan.ctx.fillRect(0, 0, size, size);
    rCan.ctx.fillStyle = 'rgb(95,95,95)';
    rCan.ctx.fillRect(0, 0, size, size);

    const shades = ['#282c34', '#6d7482', '#9ea6b4', '#383e47', '#b5bcc7'];
    for (let i = 0; i < 380; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const w = 10 + rand() * 26;
      const h = 6 + rand() * 16;
      const ang = rand() * Math.PI;
      const toneIdx = Math.floor(rand() * shades.length);
      const rough = 40 + toneIdx * 28;
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          aCan.ctx.save();
          aCan.ctx.translate(x + ox, y + oy);
          aCan.ctx.rotate(ang);
          aCan.ctx.fillStyle = shades[toneIdx];
          aCan.ctx.fillRect(-w / 2, -h / 2, w, h);
          aCan.ctx.restore();

          rCan.ctx.save();
          rCan.ctx.translate(x + ox, y + oy);
          rCan.ctx.rotate(ang);
          rCan.ctx.fillStyle = `rgb(${rough},${rough},${rough})`;
          rCan.ctx.fillRect(-w / 2, -h / 2, w, h);
          rCan.ctx.restore();
        }
      }
    }
    const res = {
      map: wrapTex(aCan.canvas, { repeat: 12, srgb: true }),
      roughnessMap: wrapTex(rCan.canvas, { repeat: 12, srgb: false }),
    };
    textureCache.set('forged', res);
    return res;
  }

  function snapshotOriginals(m) {
    if (origStateMap.has(m)) return origStateMap.get(m);
    const orig = {
      map: m.map ?? null,
      normalMap: m.normalMap ?? null,
      roughnessMap: m.roughnessMap ?? null,
      bumpMap: m.bumpMap ?? null,
      bumpScale: m.bumpScale ?? 1,
      normalScaleX: m.normalScale?.x ?? 1,
      normalScaleY: m.normalScale?.y ?? 1,
      onBeforeCompile: m.onBeforeCompile,
      customProgramCacheKey: m.customProgramCacheKey,
      shaderKey: 'stock',
    };
    origStateMap.set(m, orig);
    return orig;
  }

  function installShaderWrap(m, modeKey, orig) {
    if (orig.shaderKey === modeKey) return;
    orig.shaderKey = modeKey;

    if (modeKey === 'stock') {
      m.onBeforeCompile = orig.onBeforeCompile;
      m.customProgramCacheKey = orig.customProgramCacheKey;
      m.needsUpdate = true;
      return;
    }

    m.customProgramCacheKey = () => `car-paint-${modeKey}`;
    if (modeKey === 'stripes') {
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uCarInvWorld = sharedCarInvWorld;
        shader.uniforms.uCarHalfWidth = sharedCarHalfWidth;
        shader.vertexShader =
          'uniform mat4 uCarInvWorld;\nvarying vec3 vCarWrapPos;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nvCarWrapPos = (uCarInvWorld * modelMatrix * vec4(transformed, 1.0)).xyz;'
          );
        shader.fragmentShader =
          'uniform float uCarHalfWidth;\nvarying vec3 vCarWrapPos;\n' +
          shader.fragmentShader.replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            float ax = abs(vCarWrapPos.x) / max(uCarHalfWidth, 0.5);
            float mainStripe = step(0.032, ax) * (1.0 - step(0.145, ax));
            float pinStripe = step(0.165, ax) * (1.0 - step(0.185, ax));
            float stripeMask = max(mainStripe, pinStripe);
            vec3 lum = vec3(0.299, 0.587, 0.114);
            float baseBright = dot(diffuseColor.rgb, lum);
            vec3 stripeCol = baseBright > 0.45 ? vec3(0.05, 0.06, 0.08) : vec3(0.92, 0.94, 0.98);
            diffuseColor.rgb = mix(diffuseColor.rgb, stripeCol, stripeMask * 0.92);`
          );
      };
    } else if (modeKey === 'chameleon') {
      m.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float nDotV = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0);
          float shift = pow(1.0 - nDotV, 1.4);
          vec3 shiftA = vec3(0.08, 0.72, 0.95);
          vec3 shiftB = vec3(0.58, 0.20, 0.95);
          vec3 shiftC = vec3(0.95, 0.62, 0.18);
          vec3 irid = mix(shiftA, shiftB, smoothstep(0.15, 0.55, shift));
          irid = mix(irid, shiftC, smoothstep(0.55, 0.95, shift));
          diffuseColor.rgb = mix(diffuseColor.rgb, irid, 0.52 * shift + 0.12);`
        );
      };
    }
    m.needsUpdate = true;
  }

  function applyFinish(materials, finishId = 'gloss', wrapStyleId = 'stripes', car = null) {
    const cfg = FINISH_MAP[finishId] || FINISH_FINISH_DEFAULT;
    if (car?.size?.width) sharedCarHalfWidth.value = car.size.width * 0.5;
    if (car?.rig) {
      car.rig.updateMatrixWorld(true);
      sharedCarInvWorld.value.copy(car.rig.matrixWorld).invert();
    }

    for (const m of materials) {
      if (!m || !m.isMeshStandardMaterial) continue;
      const orig = snapshotOriginals(m);

      // Reset texture slots before applying finish-specific maps
      m.map = orig.map;
      m.normalMap = orig.normalMap;
      m.roughnessMap = orig.roughnessMap;
      m.bumpMap = orig.bumpMap;
      if (m.normalScale) m.normalScale.set(orig.normalScaleX, orig.normalScaleY);

      m.metalness = cfg.metalness;
      m.roughness = cfg.roughness;
      if ('clearcoat' in m) m.clearcoat = cfg.clearcoat;
      if ('clearcoatRoughness' in m) m.clearcoatRoughness = cfg.clearcoatRoughness;

      let desiredShaderKey = 'stock';

      if (finishId === 'metallic') {
        const flake = getFlakeMaps();
        m.normalMap = flake.normalMap;
        m.roughnessMap = flake.roughnessMap;
        if (m.normalScale) m.normalScale.set(0.28, 0.28);
      } else if (finishId === 'carbon') {
        const carbon = getCarbonMaps();
        m.map = carbon.map;
        m.roughnessMap = carbon.roughnessMap;
      } else if (finishId === 'wrap') {
        if (wrapStyleId === 'camo') {
          m.map = getCamoMap();
          m.roughness = 0.45;
          if ('clearcoat' in m) m.clearcoat = 0.2;
        } else if (wrapStyleId === 'forged') {
          const forged = getForgedCarbonMaps();
          m.map = forged.map;
          m.roughnessMap = forged.roughnessMap;
          m.roughness = 0.24;
          if ('clearcoat' in m) m.clearcoat = 0.92;
        } else if (wrapStyleId === 'chameleon') {
          desiredShaderKey = 'chameleon';
          m.metalness = 0.72;
          m.roughness = 0.16;
          if ('clearcoat' in m) m.clearcoat = 1.0;
        } else {
          desiredShaderKey = 'stripes';
          m.metalness = 0.22;
          m.roughness = 0.16;
          if ('clearcoat' in m) m.clearcoat = 0.92;
        }
      }

      installShaderWrap(m, desiredShaderKey, orig);
      m.needsUpdate = true;
    }
  }

  function updateCarMatrix(car) {
    if (car?.rig) sharedCarInvWorld.value.copy(car.rig.matrixWorld).invert();
  }

  function dispose() {
    for (const entry of textureCache.values()) {
      if (entry?.isTexture) entry.dispose();
      else if (entry && typeof entry === 'object') {
        Object.values(entry).forEach((t) => t?.dispose?.());
      }
    }
    textureCache.clear();
  }

  return { applyFinish, updateCarMatrix, dispose };
}

const FINISH_FINISH_DEFAULT = PAINT_FINISHES[0];
