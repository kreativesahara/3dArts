import * as THREE from 'three';

/* ─────────────────────────────────────────────────────────────
   Small, frame-rate independent animation helpers.
   Everything here takes `dt` in seconds so motion looks the
   same at 30, 60 or 144 Hz.
   ───────────────────────────────────────────────────────────── */

/** Exponential smoothing factor for `lambda` (1/s) over `dt` seconds. */
export const dampFactor = (lambda, dt) => 1 - Math.exp(-lambda * dt);

export const damp = (current, target, lambda, dt) =>
  current + (target - current) * dampFactor(lambda, dt);

/** Damp an angle along the shortest arc. */
export function dampAngle(current, target, lambda, dt) {
  const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + delta * dampFactor(lambda, dt);
}

export function dampVector3(current, target, lambda, dt) {
  return current.lerp(target, dampFactor(lambda, dt));
}

export const easeInOutCubic = (t) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

export const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;

/** Shortest signed difference b − a between two angles. */
export const angleDelta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/**
 * Damped spring (semi-implicit Euler). `state` = { x, v }.
 * stiffness ≈ how snappy, damping ≈ how quickly it settles.
 * Under-damped values give a small, natural overshoot.
 */
export function stepSpring(state, target, stiffness, damping, dt) {
  // Sub-step so large frames (tab switch, slow devices) stay stable.
  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    const a = -stiffness * (state.x - target) - damping * state.v;
    state.v += a * h;
    state.x += state.v * h;
  }
  return state.x;
}

export const clamp = THREE.MathUtils.clamp;

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

export const isMobileViewport = () =>
  typeof window !== 'undefined' && window.innerWidth < 768;
