import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';

/* ─────────────────────────────────────────────────────────────
   Loads, scales, centers and shadow-enables the Porsche 911
   model, then adds it to the given scene.
   ───────────────────────────────────────────────────────────── */
export default function loadPorscheModel(scene, onProgress) {
  return new Promise((resolve, reject) => {
    const loader = new GLTFLoader();

    loader.load(
      '/models/porche_gt4.glb',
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
        model.rotation.set(0, Math.PI, 0);

        // Identify wheels for animation and body material for color changes
        const wheels = [];
        let bodyMaterial = null;

        // Hologram Transition Uniforms
        const hologramUniforms = {
          uTime: { value: 0 },
          uRevealY: { value: -1.0 } // Start fully hologram (bottom of car)
        };
        model.userData.hologramUniforms = hologramUniforms;

        // Enable shadows and apply shader hooks
        model.traverse((child) => {
          if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
            
            if (child.material) {
              // Clone material so we don't affect other objects if they share it
              child.material = child.material.clone();
              
              child.material.onBeforeCompile = (shader) => {
                shader.uniforms.uTime = hologramUniforms.uTime;
                shader.uniforms.uRevealY = hologramUniforms.uRevealY;

                shader.vertexShader = shader.vertexShader.replace(
                  '#include <common>',
                  `
                  #include <common>
                  varying vec3 vHoloWorldPos;
                  `
                );
                shader.vertexShader = shader.vertexShader.replace(
                  '#include <worldpos_vertex>',
                  `
                  #include <worldpos_vertex>
                  vHoloWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
                  `
                );

                shader.fragmentShader = shader.fragmentShader.replace(
                  '#include <common>',
                  `
                  #include <common>
                  varying vec3 vHoloWorldPos;
                  uniform float uTime;
                  uniform float uRevealY;
                  `
                );

                shader.fragmentShader = shader.fragmentShader.replace(
                  '#include <dithering_fragment>',
                  `
                  #include <dithering_fragment>
                  
                  if (vHoloWorldPos.y > uRevealY) {
                    // Hologram logic
                    float scan = sin(vHoloWorldPos.y * 100.0 - uTime * 15.0);
                    if (scan < 0.8) discard;
                    
                    // Cyan glow
                    gl_FragColor = vec4(0.0, 0.8, 1.0, 1.0);
                  } else {
                    // Solid part: add a bright glowing band at the boundary
                    float dist = uRevealY - vHoloWorldPos.y;
                    if (dist < 0.05) {
                      float intensity = 1.0 - (dist / 0.05);
                      gl_FragColor.rgb += vec3(0.0, 0.8, 1.0) * intensity * 2.0;
                    }
                  }
                  `
                );
              };
            }
          }
          // Identify parts that should rotate when driving and body paint
          if (child.name) {
            const name = child.name.toLowerCase();
            if ((name.includes('wheel') || name.includes('rim') || name.includes('tire') || name.includes('tyre')) && !name.includes('steer') && !name.includes('caliper') && !name.includes('brake')) {
              wheels.push(child);
            }
          }
          
          // Try to identify the body paint material
          if (child.material && child.material.name) {
            const matName = child.material.name.toLowerCase();
            if (matName.includes('paint') || matName.includes('body') || matName.includes('exterior')) {
              bodyMaterial = child.material;
            }
          }
        });

        // If we couldn't find it by name, just guess the largest mesh's material or leave it null.
        
        scene.add(model);
        resolve({ model, wheels, bodyMaterial });
      },
      (xhr) => {
        if (onProgress && xhr.total > 0) {
          const percent = (xhr.loaded / xhr.total) * 100;
          onProgress(percent);
        }
      },
      (error) => {
        console.error('Error loading model:', error);
        reject(error);
      }
    );
  });
}
