import * as THREE from 'three';
import { dampFactor } from './math';

/* ─────────────────────────────────────────────────────────────
   Lighting director: owns the garage "moods" and cross-fades
   between them instead of snapping, like a lighting desk.

   Every numeric value (light intensities, environment strength,
   bloom, fog) and every colour is eased toward the target mode
   each frame. Accent lights breathe on top of that, weighted by
   `pulse` so the breathing fades in/out with the mode too.
   ───────────────────────────────────────────────────────────── */

export const LIGHT_MODES = {
  neon: {
    ambient: 0.4, hemi: 0.35, key: 1.8,
    fill: 25, fillColor: 0x6688ff,
    rim: 35, rimColor: 0x6c63ff,
    accent: 8, cyan: 6, tubes: 15,
    spotCenter: 80, spotOuter: 50,
    env: 0.55, bloom: 0.4, tubeGlow: 1,
    bg: 0x0a0a12, fogDensity: 0.022, pulse: 1,
  },
  spotlight: {
    ambient: 0.05, hemi: 0.08, key: 3.5,
    fill: 5, fillColor: 0x334466,
    rim: 5, rimColor: 0x222244,
    accent: 0, cyan: 0, tubes: 0,
    spotCenter: 140, spotOuter: 0,
    env: 0.3, bloom: 0.3, tubeGlow: 0.08,
    bg: 0x060608, fogDensity: 0.018, pulse: 0,
  },
  workshop: {
    ambient: 0.8, hemi: 0.6, key: 2.2,
    fill: 20, fillColor: 0xffffff,
    rim: 8, rimColor: 0xeeeeff,
    accent: 0, cyan: 0, tubes: 25,
    spotCenter: 80, spotOuter: 50,
    env: 1.1, bloom: 0.15, tubeGlow: 1.3,
    bg: 0x141420, fogDensity: 0.022, pulse: 0,
  },
  studio: {
    ambient: 0.95, hemi: 0.95, key: 1.35,
    fill: 38, fillColor: 0xf4f6f9,
    rim: 34, rimColor: 0xeaf0f8,
    accent: 0, cyan: 0, tubes: 22,
    spotCenter: 65, spotOuter: 55,
    env: 1.35, bloom: 0.08, tubeGlow: 0.9,
    bg: 0x242730, fogDensity: 0.008, pulse: 0,
  },
};

const NUMERIC_KEYS = [
  'ambient', 'hemi', 'key', 'fill', 'rim', 'accent', 'cyan', 'tubes',
  'spotCenter', 'spotOuter', 'env', 'bloom', 'tubeGlow', 'fogDensity', 'pulse',
];
const COLOR_KEYS = ['fillColor', 'rimColor', 'bg'];
const FADE_SPEED = 4.5; // 1/s — roughly a 0.6 s cross-fade
const OUTDOOR_SKY = new THREE.Color(0x090f1d);

export function createLightingDirector({ lights, scene, bloomPass, garage }) {
  const toColors = (mode) =>
    Object.fromEntries(COLOR_KEYS.map((k) => [k, new THREE.Color(mode[k])]));

  let target = LIGHT_MODES.neon;
  let envTargets = []; // car materials with their own envMap
  let targetColors = toColors(target);
  const current = { ...target };
  const currentColors = toColors(target);
  let outdoorTarget = 0;
  let outdoorMix = 0;
  const blendedBg = new THREE.Color();

  if (!scene.fog) scene.fog = new THREE.FogExp2(target.bg, target.fogDensity);
  // Background via scene.background, NOT renderer.setClearColor(): with a
  // post-processing chain, a clear colour set while no render target is
  // bound is stored in sRGB and then encoded a second time by OutputPass,
  // turning near-black into a washed-out lavender.
  scene.background = new THREE.Color(target.bg);

  function apply(elapsed) {
    const c = current;
    const out = outdoorMix;
    lights.ambient.intensity = c.ambient + 0.25 * out;
    lights.hemi.intensity = c.hemi + 0.45 * out;
    lights.key.intensity = c.key + 0.6 * out;
    lights.fill.intensity = c.fill;
    lights.fill.color.copy(currentColors.fillColor);
    lights.rim.intensity = c.rim;
    lights.rim.color.copy(currentColors.rimColor);

    // Breathing accents — weighted so the effect fades with the mode.
    lights.accent.intensity = c.accent * (1 + 0.25 * c.pulse * Math.sin(elapsed * 1.5));
    lights.cyan.intensity = c.cyan * (1 + 0.25 * c.pulse * Math.sin(elapsed * 1.2 + 1));

    lights.tubes.forEach((l) => (l.intensity = c.tubes));
    lights.spots.forEach((l, i) => (l.intensity = i === 0 ? c.spotCenter : c.spotOuter));

    for (const m of envTargets) m.envMapIntensity = c.env + 0.25 * out;
    if (bloomPass) bloomPass.strength = c.bloom;
    if (garage?.tubeMaterial) garage.tubeMaterial.emissiveIntensity = garage.tubeEmissive * c.tubeGlow;

    blendedBg.copy(currentColors.bg).lerp(OUTDOOR_SKY, out * 0.85);
    scene.fog.color.copy(blendedBg);
    scene.fog.density = c.fogDensity * (1 - 0.68 * out);
    scene.background.copy(blendedBg);
  }

  return {
    get mode() {
      return Object.keys(LIGHT_MODES).find((k) => LIGHT_MODES[k] === target);
    },

    /** Materials whose reflection strength follows the mode (the car). */
    setEnvTargets(materials) {
      envTargets = materials.filter((m) => m.envMap);
    },

    setMode(name, { instant = false } = {}) {
      const next = LIGHT_MODES[name];
      if (!next) return;
      target = next;
      targetColors = toColors(next);
      if (instant) {
        Object.assign(current, next);
        COLOR_KEYS.forEach((k) => currentColors[k].copy(targetColors[k]));
      }
    },

    setOutdoorMix(mix, { instant = false } = {}) {
      outdoorTarget = Math.max(0, Math.min(1, mix));
      if (instant) outdoorMix = outdoorTarget;
    },

    update(dt, elapsed) {
      const k = dampFactor(FADE_SPEED, dt);
      for (const key of NUMERIC_KEYS) current[key] += (target[key] - current[key]) * k;
      for (const key of COLOR_KEYS) currentColors[key].lerp(targetColors[key], k);
      outdoorMix += (outdoorTarget - outdoorMix) * dampFactor(2.4, dt);
      apply(elapsed);
    },
  };
}
