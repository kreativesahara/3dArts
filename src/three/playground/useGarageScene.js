import { useRef, useEffect } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls';
import buildGarage from './buildGarage';
import buildLighting from './buildLighting';
import loadPorscheModel from './loadPorscheModel';
import { createCamera, resizeCamera } from './createCamera';
import { pulseAccentLights } from './lightingEffects';

/* ─────────────────────────────────────────────────────────────
   Sets up, animates and tears down the garage scene on a
   canvas. Returns the ref to attach to a <canvas>.
   ───────────────────────────────────────────────────────────── */
export default function useGarageScene(onProgress) {
  const canvasRef = useRef(null);
  const apiRef = useRef({
    setCarColor: () => {},
    setCameraView: () => {},
    cameraMode: 'follow', // 'follow' or 'fixed'
  });

  useEffect(() => {
    // ── Core Setup ────────────────────────────────────────────
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0a0a12, 0.022);

    const camera = createCamera();

    const renderer = new THREE.WebGLRenderer({
      canvas: canvasRef.current,
      antialias: true,
      alpha: false,
    });
    renderer.setClearColor(0x0a0a0f, 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    // ── Controls ──────────────────────────────────────────────
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = true;
    controls.minDistance = 3;
    controls.maxDistance = 14;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.minPolarAngle = 0.2;
    controls.target.set(0, 0.4, 0);

    // Pan limits (Disabled tight limits so user can drive around, added soft boundaries in animate)
    controls.addEventListener('change', () => {
      // Just clamp Y to keep it above ground
      controls.target.y = THREE.MathUtils.clamp(controls.target.y, -0.3, 2.5);
    });

    // ── Responsive Sizing ─────────────────────────────────────
    const updateSize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      renderer.setSize(w, h);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      resizeCamera(camera, w, h);
      controls.minDistance = w < 768 ? 5 : 3;
      controls.maxDistance = w < 768 ? 16 : 14;
    };
    updateSize();

    // ── Build Environment ─────────────────────────────────────
    const garageAssets = buildGarage(scene);
    const lightsArr = buildLighting(scene);

    // ── Vehicle Physics State ─────────────────────────────────
    const keys = { w: false, a: false, s: false, d: false, up: false, down: false, left: false, right: false };
    let speed = 0;
    const maxSpeed = 0.3;
    const acceleration = 0.005;
    const friction = 0.002;
    let steering = 0;
    
    let carModel = null;
    let carWheels = [];
    let carBodyMaterial = null;

    // ── Camera Transition State ───────────────────────────────
    const targetCamPos = new THREE.Vector3();
    const targetCamLook = new THREE.Vector3();
    let isTransitioning = false;

    const onKeyDown = (e) => {
      const key = e.key.toLowerCase();
      if (keys.hasOwnProperty(key) || key.startsWith('arrow')) {
        if (key === 'w' || key === 'arrowup') keys.w = true;
        if (key === 's' || key === 'arrowdown') keys.s = true;
        if (key === 'a' || key === 'arrowleft') keys.a = true;
        if (key === 'd' || key === 'arrowright') keys.d = true;
      }
    };

    const onKeyUp = (e) => {
      const key = e.key.toLowerCase();
      if (keys.hasOwnProperty(key) || key.startsWith('arrow')) {
        if (key === 'w' || key === 'arrowup') keys.w = false;
        if (key === 's' || key === 'arrowdown') keys.s = false;
        if (key === 'a' || key === 'arrowleft') keys.a = false;
        if (key === 'd' || key === 'arrowright') keys.d = false;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    // ── Load Porsche 911 ──────────────────────────────────────
    loadPorscheModel(scene, onProgress).then(({ model, wheels, bodyMaterial }) => {
      carModel = model;
      carWheels = wheels;
      carBodyMaterial = bodyMaterial;
      if (onProgress) onProgress(100);

      // Define API methods once model is loaded
      apiRef.current.setCarColor = (hex) => {
        if (carBodyMaterial) {
          carBodyMaterial.color.setHex(hex);
        }
      };

      apiRef.current.setCameraView = (viewName) => {
        if (!carModel) return;
        apiRef.current.cameraMode = 'fixed';
        isTransitioning = true;
        
        // Base positions relative to car
        const carPos = carModel.position;
        
        switch (viewName) {
          case 'front':
            targetCamPos.set(carPos.x, carPos.y + 1.2, carPos.z + 7.5);
            targetCamLook.set(carPos.x, carPos.y + 0.5, carPos.z);
            break;
          case 'side':
            targetCamPos.set(carPos.x + 7.5, carPos.y + 1.2, carPos.z);
            targetCamLook.set(carPos.x, carPos.y + 0.5, carPos.z);
            break;
          case 'rear':
            targetCamPos.set(carPos.x, carPos.y + 1.8, carPos.z - 7.5);
            targetCamLook.set(carPos.x, carPos.y + 0.5, carPos.z);
            break;
          case 'top':
            targetCamPos.set(carPos.x, carPos.y + 9, carPos.z);
            targetCamLook.set(carPos.x, carPos.y, carPos.z);
            break;
          case 'drive':
          default:
            apiRef.current.cameraMode = 'follow';
            isTransitioning = false;
            break;
        }
      };

      // focusFeature: fly camera to an exact world position and look-at point
      apiRef.current.focusFeature = (camPos, lookAtPos) => {
        apiRef.current.cameraMode = 'fixed';
        isTransitioning = true;
        targetCamPos.set(camPos.x, camPos.y, camPos.z);
        targetCamLook.set(lookAtPos.x, lookAtPos.y, lookAtPos.z);
      };

    }).catch(err => console.error(err));

    controls.update();

    // ── Animation Loop ────────────────────────────────────────
    let frameId;
    const clock = new THREE.Clock();

    function animate() {
      frameId = requestAnimationFrame(animate);
      pulseAccentLights(lightsArr, clock.getElapsedTime());

      // ── Hologram Reveal Animation ─────────────────────────────
      if (carModel && carModel.userData.hologramUniforms) {
        const uniforms = carModel.userData.hologramUniforms;
        uniforms.uTime.value = clock.getElapsedTime();
        
        // Smoothly build the car from bottom up (-1.0 to 3.0)
        if (uniforms.uRevealY.value < 3.0) {
          uniforms.uRevealY.value += 0.02; // Speed of the reveal
        }
      }

      // ── Driving Physics ─────────────────────────────────────
      if (carModel) {
        // Accelerate / Brake
        if (keys.w) speed += acceleration;
        else if (keys.s) speed -= acceleration;
        else {
          // Friction
          if (speed > 0) {
            speed -= friction;
            if (speed < 0) speed = 0;
          } else if (speed < 0) {
            speed += friction;
            if (speed > 0) speed = 0;
          }
        }
        
        // Clamp speed
        speed = THREE.MathUtils.clamp(speed, -maxSpeed / 2, maxSpeed);

        // Steering
        const turnSpeed = 0.04;
        if (keys.a && speed !== 0) {
          steering += turnSpeed;
        } else if (keys.d && speed !== 0) {
          steering -= turnSpeed;
        } else {
          // auto-center steering loosely
          steering *= 0.8; 
        }
        steering = THREE.MathUtils.clamp(steering, -0.6, 0.6);

        // Apply movement
        // When going backwards, steering is inverted
        const dir = speed > 0 ? 1 : (speed < 0 ? -1 : 0);
        carModel.rotation.y += steering * dir * (Math.abs(speed) / maxSpeed);

        // Calculate velocity vector based on heading
        const velocity = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), carModel.rotation.y);
        carModel.position.add(velocity.multiplyScalar(speed));

        // Animate wheels
        if (carWheels && carWheels.length > 0) {
          const wheelCircumference = 2 * Math.PI * 0.35; // approx radius
          const rotationAngle = (speed / wheelCircumference) * Math.PI * 2;
          
          carWheels.forEach(wheel => {
            // Spin wheels
            wheel.rotateX(rotationAngle);
            // We could also apply steering angle to front wheels if we identified them
          });
        }

        // Camera Follow or Fixed View
        if (apiRef.current.cameraMode === 'follow') {
          const offset = new THREE.Vector3();
          offset.subVectors(camera.position, controls.target);
          controls.target.copy(carModel.position);
          controls.target.y = 0.4; // keep look target slightly above ground
          
          // Move camera with car
          camera.position.copy(controls.target).add(offset);
  
          // Camera Collision with Walls (prevent clipping outside)
          const camLimitX = 8.5;
          const camLimitZ = 10.5;
          if (camera.position.x > camLimitX) camera.position.x = camLimitX;
          if (camera.position.x < -camLimitX) camera.position.x = -camLimitX;
          if (camera.position.z > camLimitZ) camera.position.z = camLimitZ;
          if (camera.position.z < -camLimitZ) camera.position.z = -camLimitZ;
          
          // Collision Detection with Garage Walls
          const limitX = 8.0;
          const limitZ = 10.0;
          let collision = false;
          
          if (carModel.position.x > limitX) { carModel.position.x = limitX; collision = true; }
          if (carModel.position.x < -limitX) { carModel.position.x = -limitX; collision = true; }
          if (carModel.position.z > limitZ) { carModel.position.z = limitZ; collision = true; }
          if (carModel.position.z < -limitZ) { carModel.position.z = -limitZ; collision = true; }
          
          if (collision) {
            // Bounce effect: reverse speed and dampen it heavily
            speed = -speed * 0.4;
            // Small camera bump
            camera.position.y += (Math.random() - 0.5) * 0.3;
            camera.position.x += (Math.random() - 0.5) * 0.3;
          }
          
          // Move camera with car (again after bounce)
          camera.position.copy(controls.target).add(offset);
        } else if (apiRef.current.cameraMode === 'fixed' && isTransitioning) {
          // Lerp camera to target
          camera.position.lerp(targetCamPos, 0.05);
          controls.target.lerp(targetCamLook, 0.05);
          
          // Stop transitioning if close enough
          if (camera.position.distanceTo(targetCamPos) < 0.01) {
            isTransitioning = false;
          }
        }
      }

      controls.update();
      renderer.render(scene, camera);
    }
    animate();

    // ── Resize Listener ───────────────────────────────────────
    const handleResize = () => updateSize();
    window.addEventListener('resize', handleResize);

    // ── Cleanup ───────────────────────────────────────────────
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      cancelAnimationFrame(frameId);
      controls.dispose();
      renderer.dispose();

      garageAssets.forEach((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    };
  }, []);

  return { canvasRef, api: apiRef };
}
