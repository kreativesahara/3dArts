import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';

/* ─────────────────────────────────────────────────────────────
   Loads, scales, centers and shadow-enables the Porsche 911
   model, then adds it to the given scene.
   ───────────────────────────────────────────────────────────── */
export default function loadPorscheModel(scene) {
  const loader = new GLTFLoader();

  loader.load(
    '/models/porche_911.glb',
    (gltf) => {
      const model = gltf.scene;

      // Normalize scale & center
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z);
      const isMobile = window.innerWidth < 768;
      const targetSize = isMobile ? 5.5 : 7.5;
      const scale = targetSize / maxDim;
      model.scale.set(scale, scale, scale);

      // Sit the car on the floor
      const scaledBox = new THREE.Box3().setFromObject(model);
      const center = scaledBox.getCenter(new THREE.Vector3());
      model.position.x = -center.x;
      model.position.y = -scaledBox.min.y - 0.5; // floor at -0.5
      model.position.z = -center.z;
      model.rotation.set(0, 0, 0);

      // Enable shadows on car parts
      model.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });

      scene.add(model);
    },
    undefined,
    (error) => {
      console.error('Error loading model:', error);
    }
  );
}
