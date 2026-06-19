import * as THREE from 'three';

/* ─────────────────────────────────────────────────────────────
   Builds the dramatic garage lighting rig.
   ───────────────────────────────────────────────────────────── */
export default function buildLighting(scene) {
  const lights = [];

  // Ambient — very dim base
  const ambient = new THREE.AmbientLight(0x1a1a2e, 0.4);
  scene.add(ambient);
  lights.push(ambient);

  // Hemisphere — cool sky / warm ground
  const hemi = new THREE.HemisphereLight(0x3344aa, 0x221100, 0.35);
  scene.add(hemi);
  lights.push(hemi);

  // Key light — DirectionalLight for crisp, even car shadows
  const keyLight = new THREE.DirectionalLight(0xffeedd, 1.8);
  keyLight.position.set(2, 8, 4);
  keyLight.target.position.set(0, 0, 0);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 25;
  keyLight.shadow.camera.left = -8;
  keyLight.shadow.camera.right = 8;
  keyLight.shadow.camera.top = 8;
  keyLight.shadow.camera.bottom = -8;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.02;
  keyLight.shadow.radius = 3;  // soft shadow edge (PCFSoftShadowMap)
  scene.add(keyLight);
  scene.add(keyLight.target);
  lights.push(keyLight);

  // Fill light — cool, from the left
  const fillLight = new THREE.SpotLight(0x6688ff, 25, 25, Math.PI / 4, 0.7, 1.8);
  fillLight.position.set(-7, 4, 3);
  fillLight.target.position.set(0, 0, 0);
  scene.add(fillLight);
  scene.add(fillLight.target);
  lights.push(fillLight);

  // Rim / back light — accent purple from behind
  const rimLight = new THREE.SpotLight(0x6c63ff, 35, 25, Math.PI / 5, 0.5, 1.5);
  rimLight.position.set(3, 5, -8);
  rimLight.target.position.set(0, 0.5, 0);
  scene.add(rimLight);
  scene.add(rimLight.target);
  lights.push(rimLight);

  // Accent point light — warm orange, low right (under-car glow feel)
  const accentPt = new THREE.PointLight(0xff6b35, 8, 12, 2);
  accentPt.position.set(5, 0.2, 1);
  scene.add(accentPt);
  lights.push(accentPt);

  // Cyan accent from left low
  const cyanPt = new THREE.PointLight(0x00d4ff, 6, 10, 2);
  cyanPt.position.set(-5, 0.3, -2);
  scene.add(cyanPt);
  lights.push(cyanPt);

  // Overhead tube lights (point light approximation)
  [
    { x: -3, z: -4 },
    { x:  3, z: -4 },
    { x: -3, z:  3 },
    { x:  3, z:  3 },
  ].forEach(({ x, z }) => {
    const tubePt = new THREE.PointLight(0xddeeff, 15, 14, 2);
    tubePt.position.set(x, 5.8, z);
    scene.add(tubePt);
    lights.push(tubePt);
  });

  // ── Ceiling Spotlights (top-down dramatic lighting) ─────────
  const spotPositions = [
    { x:  0,   z:  0   },  // center — direct on car
    { x: -3.5, z: -2   },  // front-left
    { x:  3.5, z: -2   },  // front-right
    { x:  0,   z:  4   },  // rear center
  ];

  spotPositions.forEach(({ x, z }, i) => {
    const spot = new THREE.SpotLight(
      i === 0 ? 0xffffff : 0xeeeeff,  // center is pure white, others cool-white
      i === 0 ? 80 : 50,              // center brighter
      20,                              // distance
      Math.PI / 6,                     // angle (30° cone)
      0.5,                             // penumbra (soft edge)
      1.5                              // decay
    );
    spot.position.set(x, 6.4, z);
    spot.target.position.set(x * 0.3, 0, z * 0.3); // converge toward center
    spot.castShadow = true;
    spot.shadow.mapSize.set(1024, 1024);
    spot.shadow.bias = -0.0003;
    spot.shadow.normalBias = 0.02;
    spot.shadow.radius = 2;
    scene.add(spot);
    scene.add(spot.target);
    lights.push(spot);

    // Visible spotlight housing (small cone hanging from ceiling)
    const housingGeo = new THREE.ConeGeometry(0.15, 0.25, 8);
    const housingMat = new THREE.MeshStandardMaterial({
      color: 0x333344,
      roughness: 0.5,
      metalness: 0.4,
    });
    const housing = new THREE.Mesh(housingGeo, housingMat);
    housing.position.set(x, 6.3, z);
    housing.rotation.x = Math.PI; // point downward
    scene.add(housing);
  });

  return lights;
}
