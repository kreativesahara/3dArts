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
export default function useGarageScene(onProgress, onSpeedChange) {
  const canvasRef = useRef(null);
  const apiRef = useRef({
    setCarColor: () => {},
    setCameraView: () => {},
    focusFeature: () => {},
    toggleTurntable: () => {},
    setLightingMode: () => {},
    takeScreenshot: () => {},
    cameraMode: 'follow', // 'follow' | 'fixed' | 'turntable'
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

    // ── Turntable State ───────────────────────────────────────
    let turntableAngle = 0;
    const turntableRadius = 8;
    const turntableSpeed = 0.004; // radians per frame
    const turntableHeight = 2.0;

    // ── Lighting Mode State ───────────────────────────────────
    // Indices into lightsArr:  0=ambient, 1=hemi, 2=key, 3=fill, 4=rim, 5=accentPt, 6=cyanPt, 7-10=tube pts
    const LIGHT_MODES = {
      neon:      { ambientI: 0.3,  keyI: 0.6,  fillColor: 0x6688ff, fillI: 30, rimColor: 0x6c63ff, rimI: 45, accentI: 10, cyanI: 9,  bgColor: 0x0a0a12 },
      spotlight: { ambientI: 0.05, keyI: 3.5,  fillColor: 0x334466, fillI: 5,  rimColor: 0x222244, rimI: 5,  accentI: 0,  cyanI: 0,  bgColor: 0x060608 },
      workshop:  { ambientI: 0.8,  keyI: 2.2,  fillColor: 0xffffff, fillI: 20, rimColor: 0xeeeeff, rimI: 8,  accentI: 0,  cyanI: 0,  bgColor: 0x141420 },
    };
    let lightingPulseEnabled = true;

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
            // Calculate bonnet target for initial look
            const bonnetOffset = new THREE.Vector3(0, 0, 2.8);
            bonnetOffset.applyQuaternion(carModel.quaternion);
            const bonnetLook = carModel.position.clone().add(bonnetOffset);
            
            // Offset for top right corner of the front garage wall
            targetCamPos.set(carPos.x - 8.5, carPos.y + 6.0, carPos.z - 10.5);
            targetCamLook.set(bonnetLook.x, bonnetLook.y + 0.5, bonnetLook.z);
            apiRef.current.cameraMode = 'drive_transition';
            apiRef.current.hasDriven = false;
            isTransitioning = true;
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

      // toggleTurntable: orbit camera 360° around the car
      apiRef.current.toggleTurntable = () => {
        if (apiRef.current.cameraMode === 'turntable') {
          apiRef.current.cameraMode = 'follow';
        } else {
          apiRef.current.cameraMode = 'turntable';
          // Seed turntable angle from current camera position relative to car
          const carPos = carModel ? carModel.position : new THREE.Vector3();
          const dx = camera.position.x - carPos.x;
          const dz = camera.position.z - carPos.z;
          turntableAngle = Math.atan2(dx, dz);
        }
      };

      // setLightingMode: swap the garage atmosphere
      apiRef.current.setLightingMode = (modeName) => {
        const m = LIGHT_MODES[modeName];
        if (!m) return;
        lightingPulseEnabled = (modeName === 'neon');
        lightsArr[0].intensity = m.ambientI;           // ambient
        lightsArr[2].intensity = m.keyI;               // key
        lightsArr[3].color.setHex(m.fillColor);
        lightsArr[3].intensity = m.fillI;              // fill
        lightsArr[4].color.setHex(m.rimColor);
        lightsArr[4].intensity = m.rimI;               // rim
        lightsArr[5].intensity = m.accentI;            // warm accent
        lightsArr[6].intensity = m.cyanI;              // cyan
        // Tube overhead lights (indices 7-10)
        for (let i = 7; i <= 10; i++) {
          if (lightsArr[i]) lightsArr[i].intensity = modeName === 'workshop' ? 25 : modeName === 'spotlight' ? 0 : 15;
        }
        renderer.setClearColor(m.bgColor, 1);
        scene.fog = new THREE.FogExp2(m.bgColor, modeName === 'spotlight' ? 0.018 : 0.022);
      };

      // takeScreenshot: downloads current frame as PNG
      apiRef.current.takeScreenshot = () => {
        // Render one extra frame to ensure latest state
        renderer.render(scene, camera);
        const dataURL = renderer.domElement.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = dataURL;
        a.download = 'porsche-gt4-garage.png';
        a.click();
      };

      if (onProgress) onProgress(100);
    }).catch(err => console.error(err));

    controls.update();

    // ── Animation Loop ────────────────────────────────────────
    let frameId;
    const clock = new THREE.Clock();
    let hologramFinished = false;

    function animate() {
      frameId = requestAnimationFrame(animate);
      const delta = clock.getDelta();
      const elapsed = clock.getElapsedTime();
      
      if (lightingPulseEnabled) pulseAccentLights(lightsArr, elapsed);

      // ── Hologram Reveal Animation ─────────────────────────────
      if (carModel && carModel.userData.hologramUniforms) {
        const uniforms = carModel.userData.hologramUniforms;
        uniforms.uTime.value = elapsed;
        
        // Smoothly build the car from bottom up (-1.0 to 3.0)
        if (uniforms.uRevealY.value < 3.0) {
          uniforms.uRevealY.value += 0.5 * delta; // Takes exactly 8 seconds to reveal (4.0 units / 0.5)
        } else if (!hologramFinished) {
          hologramFinished = true;
          // Trigger the dramatic camera swing exactly when the car finishes materialising
          apiRef.current.setCameraView('front');
        }
      }

      // ── Driving Physics ─────────────────────────────────────
      if (carModel) {
        // Accelerate / Brake — only when driving
        const isDriveMode = ['follow', 'drive_transition', 'chase_transition'].includes(apiRef.current.cameraMode);
        if (isDriveMode) {
          if (keys.w) speed += acceleration;
          else if (keys.s) speed -= acceleration;
          else {
            // Friction
            if (speed > 0) { speed -= friction; if (speed < 0) speed = 0; }
            else if (speed < 0) { speed += friction; if (speed > 0) speed = 0; }
          }
        } else {
          // Not driving — bleed speed to zero via friction so car coasts to stop
          if (speed > 0) { speed -= friction; if (speed < 0) speed = 0; }
          else if (speed < 0) { speed += friction; if (speed > 0) speed = 0; }
        }

        // Clamp speed
        speed = THREE.MathUtils.clamp(speed, -maxSpeed / 2, maxSpeed);

        // Steering — only when driving
        if (isDriveMode) {
          const turnSpeed = 0.02;
          if (keys.a && speed !== 0) steering += turnSpeed;
          else if (keys.d && speed !== 0) steering -= turnSpeed;
          else steering *= 0.8;
        } else {
          steering *= 0.8; // auto-centre when not driving
        }
        steering = THREE.MathUtils.clamp(steering, -0.3, 0.3);

        // Apply movement
        const dir = speed > 0 ? 1 : (speed < 0 ? -1 : 0);
        carModel.rotation.y += steering * dir * (Math.abs(speed) / maxSpeed);

        const velocity = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), carModel.rotation.y);
        carModel.position.add(velocity.multiplyScalar(speed));

        // Animate wheels
        if (carWheels && carWheels.length > 0) {
          const wheelCircumference = 2 * Math.PI * 0.35;
          const rotationAngle = (speed / wheelCircumference) * Math.PI * 2;
          carWheels.forEach(wheel => wheel.rotateX(rotationAngle));
        }

        // Trigger transition to chase cam if user starts driving from the corner
        if (keys.w || keys.s || keys.a || keys.d) {
           if (apiRef.current.cameraMode === 'drive_transition' || (apiRef.current.cameraMode === 'follow' && !apiRef.current.hasDriven)) {
              apiRef.current.cameraMode = 'chase_transition';
              apiRef.current.hasDriven = true;
              isTransitioning = true;
           }
        }

        // Report speed to React
        if (onSpeedChange) onSpeedChange(Math.abs(speed) / maxSpeed);

        // Camera Follow, Fixed View, or Turntable
        if (apiRef.current.cameraMode === 'turntable') {
          turntableAngle += turntableSpeed;
          const carPos = carModel.position;
          const tx = carPos.x + Math.sin(turntableAngle) * turntableRadius;
          const tz = carPos.z + Math.cos(turntableAngle) * turntableRadius;
          camera.position.lerp(new THREE.Vector3(tx, carPos.y + turntableHeight, tz), 0.04);
          controls.target.lerp(new THREE.Vector3(carPos.x, carPos.y + 0.5, carPos.z), 0.04);
        } else if (apiRef.current.cameraMode === 'follow') {
          // Calculate the bonnet position
          const bonnetOffset = new THREE.Vector3(0, 0, 2.8);
          bonnetOffset.applyQuaternion(carModel.quaternion);
          const bonnetTarget = carModel.position.clone().add(bonnetOffset);
          bonnetTarget.y += 0.5;

          const offset = new THREE.Vector3();
          offset.subVectors(camera.position, controls.target);
          controls.target.copy(bonnetTarget);
          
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
          // The car is scaled to 7.5 units long. Half length is 3.75.
          // Wall boundaries are roughly X=8, Z=10. 
          // We subtract 3.75 so the origin stops before the bumper hits the wall.
          const limitX = 8.0 - 3.75;
          const limitZ = 10.0 - 3.75;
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
        } else if (apiRef.current.cameraMode === 'drive_transition' && isTransitioning) {
          // Dynamically compute the corner target relative to the moving car
          const dynamicTarget = new THREE.Vector3(carModel.position.x - 8.5, carModel.position.y + 6.0, carModel.position.z - 10.5);
          
          const bonnetOffset = new THREE.Vector3(0, 0, 2.8);
          bonnetOffset.applyQuaternion(carModel.quaternion);
          const dynamicLook = carModel.position.clone().add(bonnetOffset);
          dynamicLook.y += 0.5;

          // Lerp camera to the drive mode start position
          camera.position.lerp(dynamicTarget, 0.05);
          controls.target.lerp(dynamicLook, 0.05);
          
          // Once it reaches the corner offset, switch to follow mode
          if (camera.position.distanceTo(dynamicTarget) < 0.1) {
            apiRef.current.cameraMode = 'follow';
            isTransitioning = false;
          }
        } else if (apiRef.current.cameraMode === 'chase_transition' && isTransitioning) {
          // Snap camera to follow behind the car once the user starts driving
          // Lifted up to Y=8.0 and Z=13.0 to give an exact 30-degree elevation angle viewing the bonnet
          const idealOffset = new THREE.Vector3(0, 8.0, 13.0);
          idealOffset.applyQuaternion(carModel.quaternion);
          const dynamicTarget = carModel.position.clone().add(idealOffset);
          
          const bonnetOffset = new THREE.Vector3(0, 0, 2.8);
          bonnetOffset.applyQuaternion(carModel.quaternion);
          const dynamicLook = carModel.position.clone().add(bonnetOffset);
          dynamicLook.y += 0.5;
          
          camera.position.lerp(dynamicTarget, 0.05);
          controls.target.lerp(dynamicLook, 0.05);
          
          if (camera.position.distanceTo(dynamicTarget) < 0.2) {
            apiRef.current.cameraMode = 'follow';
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
