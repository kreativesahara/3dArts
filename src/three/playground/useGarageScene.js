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
export default function useGarageScene() {
  const canvasRef = useRef(null);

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

    // Pan limits
    controls.addEventListener('change', () => {
      const limit = 4;
      controls.target.x = THREE.MathUtils.clamp(controls.target.x, -limit, limit);
      controls.target.z = THREE.MathUtils.clamp(controls.target.z, -limit, limit);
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

    // ── Load Porsche 911 ──────────────────────────────────────
    loadPorscheModel(scene);

    controls.update();

    // ── Animation Loop ────────────────────────────────────────
    let frameId;
    const clock = new THREE.Clock();

    function animate() {
      frameId = requestAnimationFrame(animate);
      pulseAccentLights(lightsArr, clock.getElapsedTime());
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

  return canvasRef;
}
