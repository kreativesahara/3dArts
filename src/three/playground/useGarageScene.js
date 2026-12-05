import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import buildGarage from './buildGarage';
import buildLighting from './buildLighting';
import { createLightingDirector } from './lightingModes';
import loadPorscheModel from './loadPorscheModel';
import { createCamera, resizeCamera } from './createCamera';
import { createCameraRig } from './cameraRig';
import { createCarController, createKeyboardInput, NO_INPUT } from './carController';
import { createPostProcessing } from './postprocessing';
import { disposeObject } from './disposeObject';
import { easeInOutSine, isMobileViewport, prefersReducedMotion } from './math';

/* ─────────────────────────────────────────────────────────────
   React glue for the garage scene. Builds the world, runs the
   frame loop and exposes an imperative API to the UI.

   Options (callbacks may change between renders; the latest is
   always used and they never restart the scene):
     onLoadState({ phase, loaded, total })   phase: downloading|compiling|ready
     onError({ kind: 'webgl' | 'load', message })
     onCameraModeChange(mode)
     reloadKey   change to tear down and rebuild (e.g. Retry)
   ───────────────────────────────────────────────────────────── */

const REVEAL_SECONDS = 4.2;
const SPEED_EMIT_INTERVAL = 1 / 30;

const idleApi = () => ({
  setCarColor: () => {},
  setCameraView: () => {},
  focusFeature: () => {},
  toggleTurntable: () => {},
  setLightingMode: () => {},
  takeScreenshot: () => {},
  subscribeSpeed: () => () => {},
  cameraMode: 'intro',
});

export default function useGarageScene(options = {}) {
  const canvasRef = useRef(null);
  const apiRef = useRef(idleApi());
  const optionsRef = useRef(options);
  const { reloadKey = 0 } = options;

  useEffect(() => {
    optionsRef.current = options;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const emit = (name, ...args) => optionsRef.current[name]?.(...args);
    const signal = { aborted: false };
    const reducedMotion = prefersReducedMotion();
    const isMobile = isMobileViewport();

    // ── Renderer ──────────────────────────────────────────────
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false, // MSAA happens in the post-processing target
        powerPreference: 'high-performance',
      });
    } catch {
      emit('onError', { kind: 'webgl', message: 'WebGL is unavailable in this browser.' });
      return undefined;
    }
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Shadows only re-render when the car actually moves.
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;

    // ── Scene, camera, environment ────────────────────────────
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0a0a12, 0.022);
    const camera = createCamera();

    // Image-based lighting for the *car only*: paint, chrome and glass
    // get something to reflect (without it metals read as flat grey),
    // while the garage keeps its dark, moody direct-light look.
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const envTarget = pmrem.fromScene(room, 0.04);
    room.dispose?.();
    pmrem.dispose();

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.minPolarAngle = 0.2;
    controls.target.set(0, 0.4, 0);

    const garage = buildGarage(scene);
    const lights = buildLighting(scene);
    const post = createPostProcessing(renderer, scene, camera, { msaa: isMobile ? 0 : 4 });
    const lighting = createLightingDirector({ lights, scene, bloomPass: post.bloom, garage });
    lighting.setMode('neon', { instant: true });

    const cameraRig = createCameraRig({
      camera,
      controls,
      bounds: garage.bounds,
      reducedMotion,
      onModeChange: (mode) => {
        apiRef.current.cameraMode = mode;
        emit('onCameraModeChange', mode);
      },
    });
    const input = createKeyboardInput();

    // ── Sizing (with a simple adaptive-resolution governor) ───
    let pixelRatio = Math.min(window.devicePixelRatio, isMobile ? 1.5 : 2);
    const resize = () => {
      const w = canvas.clientWidth || window.innerWidth;
      const h = canvas.clientHeight || window.innerHeight;
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(w, h, false);
      post.setSize(w, h, pixelRatio);
      resizeCamera(camera, w, h);
      cameraRig.setBaseMaxDistance(w < 768 ? 16 : 14);
    };
    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);

    // ── Car state ─────────────────────────────────────────────
    let car = null;
    let controller = null;
    const reveal = { t: 0, done: false };
    const paint = { from: new THREE.Color(), to: new THREE.Color(), now: new THREE.Color(), t: 1 };
    const speedListeners = new Set();
    let lastSpeedEmit = 0;
    let lastSpeedValue = -1;

    // ── API for the UI ────────────────────────────────────────
    Object.assign(apiRef.current, {
      setCarColor(hex) {
        if (!car || car.paintMaterials.length === 0) return;
        paint.from.copy(car.paintMaterials[0].color);
        paint.to.setHex(hex);
        paint.t = reducedMotion ? 1 : 0;
        if (reducedMotion) car.paintMaterials.forEach((m) => m.color.copy(paint.to));
      },
      getCarColor() {
        return car?.paintMaterials[0]?.color.getHex() ?? null;
      },
      setCameraView(name) {
        cameraRig.setView(name, car);
      },
      focusFeature(camPos, lookAt) {
        cameraRig.focus(camPos, lookAt, car);
      },
      toggleTurntable() {
        cameraRig.toggleTurntable(car);
      },
      setLightingMode(name) {
        lighting.setMode(name, { instant: reducedMotion });
      },
      takeScreenshot() {
        post.render(0); // draw synchronously so the buffer is still valid
        canvas.toBlob((blob) => {
          if (!blob) return;
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `porsche-gt4-garage-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }, 'image/png');
      },
      subscribeSpeed(fn) {
        speedListeners.add(fn);
        return () => speedListeners.delete(fn);
      },
    });

    // ── Load the car ──────────────────────────────────────────
    emit('onLoadState', { phase: 'downloading', loaded: 0, total: 0 });
    loadPorscheModel({
      renderer,
      scene,
      camera,
      floorY: garage.bounds.floorY,
      envMap: envTarget.texture,
      isMobile,
      signal,
      onProgress: ({ loaded, total }) => {
        if (signal.aborted) return;
        const done = total > 0 && loaded >= total;
        emit('onLoadState', { phase: done ? 'compiling' : 'downloading', loaded, total });
      },
    })
      .then((loaded) => {
        if (!loaded || signal.aborted) return;
        car = loaded;
        controller = createCarController(car, { bounds: garage.bounds, obstacles: garage.obstacles });
        scene.add(car.rig);
        lighting.setEnvTargets([...car.cleanMaterials, ...car.holoMaterials]);
        lights.followTarget(car.rig.position);
        renderer.shadowMap.needsUpdate = true;
        if (reducedMotion) reveal.t = 1;
        emit('onLoadState', { phase: 'ready', loaded: 1, total: 1 });
      })
      .catch((err) => {
        if (signal.aborted) return;
        console.error('[garage] failed to load the car model', err);
        emit('onError', { kind: 'load', message: err?.message || 'The 3D model failed to load.' });
      });

    // ── Frame loop ────────────────────────────────────────────
    const clock = new THREE.Clock();
    let slowTime = 0;

    function updateReveal(dt, elapsed) {
      if (reveal.done) return;
      reveal.t = Math.min(1, reveal.t + dt / REVEAL_SECONDS);
      const e = easeInOutSine(reveal.t);
      const { from, to } = car.revealRange;
      car.hologram.uniforms.uTime.value = elapsed;
      car.hologram.uniforms.uRevealY.value = from + (to - from) * e;
      // The contact shadow "lands" as the car materialises.
      garage.shadowPlane.material.opacity = garage.shadowOpacity * e;

      if (reveal.t >= 1) {
        reveal.done = true;
        car.finishReveal();
        lighting.setEnvTargets(car.cleanMaterials);
        garage.shadowPlane.material.opacity = garage.shadowOpacity;
        if (cameraRig.mode === 'intro') cameraRig.setView('front', car);
      }
    }

    function emitSpeed(ratio, elapsed) {
      if (speedListeners.size === 0) return;
      const changed = Math.abs(ratio - lastSpeedValue) > 0.002 || (ratio === 0 && lastSpeedValue !== 0);
      if (!changed || elapsed - lastSpeedEmit < SPEED_EMIT_INTERVAL) return;
      lastSpeedEmit = elapsed;
      lastSpeedValue = ratio;
      speedListeners.forEach((fn) => fn(ratio));
    }

    function frame() {
      const dt = Math.min(clock.getDelta(), 1 / 20); // avoid jumps after tab switches
      const elapsed = clock.elapsedTime;

      lighting.update(dt, elapsed);

      if (car) {
        updateReveal(dt, elapsed);

        if (paint.t < 1) {
          paint.t = Math.min(1, paint.t + dt / 0.6);
          paint.now.lerpColors(paint.from, paint.to, easeInOutSine(paint.t));
          car.paintMaterials.forEach((m) => m.color.copy(paint.now));
        }

        const driving = cameraRig.isDriving && reveal.done;
        if (driving && cameraRig.mode === 'driveIdle' && input.active) cameraRig.startChase();
        const result = controller.update(dt, driving ? input.state : NO_INPUT);
        if (result.impact > 0.05) cameraRig.addTrauma(0.25 + result.impact * 0.6);
        if (result.moving) {
          lights.followTarget(car.rig.position);
          renderer.shadowMap.needsUpdate = true;
        }
        emitSpeed(result.speedRatio, elapsed);
      }

      cameraRig.update(dt, car);

      cameraRig.applyShake(dt);
      post.render(dt);
      cameraRig.removeShake();

      // Adaptive resolution: if we're consistently under ~40 fps,
      // step the pixel ratio down (never below 1).
      slowTime = dt > 1 / 40 ? slowTime + dt : Math.max(0, slowTime - dt * 0.5);
      if (slowTime > 2 && pixelRatio > 1) {
        pixelRatio = Math.max(1, pixelRatio - 0.25);
        slowTime = 0;
        resize();
      }
    }
    renderer.setAnimationLoop(frame);

    // ── Teardown ──────────────────────────────────────────────
    return () => {
      signal.aborted = true;
      renderer.setAnimationLoop(null);
      resizeObserver.disconnect();
      input.dispose();
      cameraRig.dispose();
      controls.dispose();
      speedListeners.clear();
      apiRef.current = idleApi();

      if (car) {
        scene.remove(car.rig);
        car.dispose();
      }
      garage.dispose();
      disposeObject(scene);
      envTarget.dispose();
      post.dispose();
      renderer.dispose();
    };
  }, [reloadKey]);

  return { canvasRef, api: apiRef };
}

