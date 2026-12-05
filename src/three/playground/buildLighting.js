import * as THREE from 'three';

/* ─────────────────────────────────────────────────────────────
   Builds the garage lighting rig and returns the lights by name
   (no magic indices). Intensities here are placeholders — the
   lighting director applies the active mode every frame.

   Performance notes:
   - Only the key light casts shadows. The car is ~2.8M triangles,
     and each shadow-casting light re-renders it into a depth map.
   - The key light follows the car (see followTarget) so a tight
     shadow frustum keeps the contact shadow crisp anywhere in
     the garage.
   ───────────────────────────────────────────────────────────── */

const KEY_OFFSET = new THREE.Vector3(2, 8, 4);

export default function buildLighting(scene) {
  // Ambient — very dim base
  const ambient = new THREE.AmbientLight(0x1a1a2e, 0.4);
  scene.add(ambient);

  // Hemisphere — cool sky / warm ground
  const hemi = new THREE.HemisphereLight(0x3344aa, 0x221100, 0.35);
  scene.add(hemi);

  // Key light — the single shadow caster
  const key = new THREE.DirectionalLight(0xffeedd, 1.8);
  key.position.copy(KEY_OFFSET);
  key.target.position.set(0, 0, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 20;
  key.shadow.camera.left = -6;
  key.shadow.camera.right = 6;
  key.shadow.camera.top = 6;
  key.shadow.camera.bottom = -6;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 3;
  scene.add(key);
  scene.add(key.target);

  // Fill — cool, from the left
  const fill = new THREE.SpotLight(0x6688ff, 25, 25, Math.PI / 4, 0.7, 1.8);
  fill.position.set(-7, 4, 3);
  fill.target.position.set(0, 0, 0);
  scene.add(fill);
  scene.add(fill.target);

  // Rim — accent purple from behind
  const rim = new THREE.SpotLight(0x6c63ff, 35, 25, Math.PI / 5, 0.5, 1.5);
  rim.position.set(3, 5, -8);
  rim.target.position.set(0, 0.5, 0);
  scene.add(rim);
  scene.add(rim.target);

  // Warm accent — low right, under-car glow feel
  const accent = new THREE.PointLight(0xff6b35, 8, 12, 2);
  accent.position.set(5, 0.2, 1);
  scene.add(accent);

  // Cyan accent — low left
  const cyan = new THREE.PointLight(0x00d4ff, 6, 10, 2);
  cyan.position.set(-5, 0.3, -2);
  scene.add(cyan);

  // Overhead tube lights (point-light approximation)
  const tubes = [
    { x: -3, z: -4 },
    { x: 3, z: -4 },
    { x: -3, z: 3 },
    { x: 3, z: 3 },
  ].map(({ x, z }) => {
    const l = new THREE.PointLight(0xddeeff, 15, 14, 2);
    l.position.set(x, 5.8, z);
    scene.add(l);
    return l;
  });

  // Ceiling spotlights — top-down drama, no shadows (see notes above)
  const housingGeo = new THREE.ConeGeometry(0.15, 0.25, 8);
  const housingMat = new THREE.MeshStandardMaterial({ color: 0x333344, roughness: 0.5, metalness: 0.4 });
  const spots = [
    { x: 0, z: 0 },     // centre — direct on car
    { x: -3.5, z: -2 }, // front-left
    { x: 3.5, z: -2 },  // front-right
    { x: 0, z: 4 },     // rear centre
  ].map(({ x, z }, i) => {
    const spot = new THREE.SpotLight(i === 0 ? 0xffffff : 0xeeeeff, i === 0 ? 80 : 50, 20, Math.PI / 6, 0.5, 1.5);
    spot.position.set(x, 6.4, z);
    spot.target.position.set(x * 0.3, 0, z * 0.3);
    scene.add(spot);
    scene.add(spot.target);

    const housing = new THREE.Mesh(housingGeo, housingMat);
    housing.position.set(x, 6.3, z);
    housing.rotation.x = Math.PI;
    scene.add(housing);
    return spot;
  });

  /** Keep the shadow frustum centred on the car. */
  function followTarget(position) {
    key.target.position.set(position.x, 0, position.z);
    key.position.set(position.x + KEY_OFFSET.x, KEY_OFFSET.y, position.z + KEY_OFFSET.z);
  }

  return { ambient, hemi, key, fill, rim, accent, cyan, tubes, spots, followTarget };
}
