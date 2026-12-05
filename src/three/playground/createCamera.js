import * as THREE from 'three';

/* ─────────────────────────────────────────────────────────────
   Creates the garage's perspective camera at its starting
   position.
   ───────────────────────────────────────────────────────────── */
export function createCamera() {
  const camera = new THREE.PerspectiveCamera(
    50,
    window.innerWidth / window.innerHeight,
    0.1,
    550
  );
  camera.position.set(6, 2.8, 7);
  camera.userData.baseFov = 50;
  return camera;
}

/* Keeps aspect/fov in sync with the viewport on resize. */
export function resizeCamera(camera, width, height) {
  camera.aspect = width / height;
  const baseFov = width < 768 ? 60 : 50;
  camera.userData.baseFov = baseFov;
  camera.fov = baseFov;
  camera.updateProjectionMatrix();
}
