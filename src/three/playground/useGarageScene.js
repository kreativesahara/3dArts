import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import buildGarage from './buildGarage';
import buildAerodrome from './buildAerodrome';
import buildLighting from './buildLighting';
import { createLightingDirector } from './lightingModes';
import loadPorscheModel, { loadUploadedCarModel } from './loadPorscheModel';
import { createCamera, resizeCamera } from './createCamera';
import { createCameraRig } from './cameraRig';
import { createCarController, createKeyboardInput, NO_INPUT } from './carController';
import { createPostProcessing } from './postprocessing';
import { createEngineModel } from './engineModel';
import { createAudioContext, createEngineSound } from './engineSound';
import { createExhaustFx } from './exhaustFx';
import { createCollisionFx } from './collisionFx';
import { createCarElectrics, createElectricLights } from './carElectrics';
import { CAR_SLOTS, CUSTOMIZABLE_SLOTS, computeBuildStats, loadSlotVersion, readSavedBuild, writeSavedBuild } from './carSlots';
import { exportObjectToGlbBuffer, triggerBlobDownload } from './exportPart';
import { FULL_CAR_SLOT_ID, listStoredParts, parseCarSignLines, parseUploadedPart } from './partStorage';
import { createPartHighlight } from './partHighlight';
import { BODY_WRAP_STYLES, FINISH_MAP, createPaintSystem } from './paintFinishes';
import { createGarageMechanic } from './garageMechanic';
import { disposeObject } from './disposeObject';
import { clamp, easeInOutSine, isMobileViewport, prefersReducedMotion } from './math';

/* ─────────────────────────────────────────────────────────────
   React glue for the garage scene. Builds the world, runs the
   frame loop and exposes an imperative API to the UI.

   Options (callbacks may change between renders; the latest is
   always used and they never restart the scene):
     onLoadState({ phase, loaded, total })   phase: downloading|compiling|ready
     onError({ kind: 'webgl' | 'load', message })
     onCameraModeChange(mode)
     reloadKey   change to tear down and rebuild (e.g. Retry)

   Engine sound: the AudioContext is created inside the click that
   enters Drive (browsers only allow audio after a user gesture);
   the engine cranks once the car is ready and stops on leaving.
   ───────────────────────────────────────────────────────────── */

const REVEAL_SECONDS = 4.2;
const TELEMETRY_INTERVAL = 1 / 30;
const SOUND_KEY = 'garage-sound';

const readSoundPref = () => {
  try {
    return localStorage.getItem(SOUND_KEY) !== 'off';
  } catch {
    return true;
  }
};
const soundSupported = () =>
  typeof window !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext);

const PICKABLE_SLOTS = new Set([
  ...CUSTOMIZABLE_SLOTS.flatMap((g) => g.slots),
  'door_L',
  'door_R',
  'rear_bumper',
  'rear_hatch',
  'plate_front',
  'plate_rear',
]);

const idleApi = () => ({
  setCarColor: () => { },
  getCarColor: () => null,
  setCarFinish: () => { },
  getCarFinish: () => 'gloss',
  setWrapStyle: () => { },
  getWrapStyle: () => 'stripes',
  setPlatformMode: () => { },
  getPlatformMode: () => 'off',
  setPlateText: () => { },
  getPlateText: () => 'GT4 RS',
  setCameraView: () => { },
  focusFeature: () => { },
  focusSlot: () => { },
  setAutoFrame: () => { },
  getBuildState: () => ({ paintHex: null, finish: 'gloss', wrapStyle: 'stripes', platformMode: 'off', plateText: 'GT4 RS', carId: null, carName: 'Porsche 911 GT4 RS', slots: {} }),
  applyBuildState: async () => false,
  toggleTurntable: () => { },
  setLightingMode: () => { },
  takeScreenshot: () => { },
  subscribeTelemetry: () => () => { },
  setSoundEnabled: () => { },
  getSoundEnabled: () => readSoundPref(),
  setRev: () => { },
  setDriveInput: () => { },
  soundSupported: soundSupported(),
  toggleIndicator: () => { },
  toggleHazard: () => { },
  cycleLights: () => { },
  setLights: () => { },
  toggleDoor: () => { },
  togglePanel: () => false,
  toggleBayDoor: () => true,
  subscribeBayDoor: () => () => { },
  subscribeBuildStats: () => () => { },
  getBuildStats: () => computeBuildStats({}),
  resetCar: () => { },
  getCarParts: () => [],
  swapCarPart: () => false,
  getSlotVersions: () => ({}),
  setSlotVersion: async () => false,
  previewStoragePart: async () => false,
  mountUploadedPart: async () => false,
  mountUploadedCar: async () => false,
  restoreStockCar: async () => false,
  exportSlotPart: async () => null,
  exportFullCar: async () => null,
  exportStoredPart: () => 0,
  refreshStorageRack: async () => { },
  clearStoragePreview: () => { },
  subscribeElectrics: () => () => { },
  getElectrics: () => null,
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
    const aerodrome = buildAerodrome(scene);
    const lights = buildLighting(scene);
    const carLights = createElectricLights(scene); // before any compile: fixed light count
    const post = createPostProcessing(renderer, scene, camera, { msaa: isMobile ? 0 : 2 });
    const lighting = createLightingDirector({ lights, scene, bloomPass: post.bloom, garage });
    lighting.setMode('neon', { instant: true });
    const partHighlight = createPartHighlight(scene);
    const paintSystem = createPaintSystem();
    const mechanic = createGarageMechanic(scene, { floorY: garage.bounds.floorY });

    const cameraRig = createCameraRig({
      camera,
      controls,
      bounds: garage.bounds,
      worldBounds: aerodrome.worldBounds,
      reducedMotion,
      onModeChange: (mode) => {
        apiRef.current.cameraMode = mode;
        // Entering Drive happens inside a click: the moment the
        // browser will let us create / resume audio.
        if (mode === 'driveIdle' || mode === 'chase') ensureAudio();
        emit('onCameraModeChange', mode);
      },
    });
    const input = createKeyboardInput({
      captureSpace: () => cameraRig.isDriving,
      onAction: (name) => runAction(name),
    });

    // ── Engine + sound ────────────────────────────────────────
    const engine = createEngineModel();
    let engineState = null;
    let audio = null;
    let soundEnabled = readSoundPref();
    let uiRev = false;
    const uiDrive = { forward: false, back: false, left: false, right: false };
    const bayDoorListeners = new Set();
    const projected = new THREE.Vector3();

    function ensureAudio() {
      if (!soundEnabled) return;
      if (!audio) {
        const ctx = createAudioContext();
        if (!ctx) return;
        audio = createEngineSound(ctx);
        audio.setMuted(false);
      }
      audio.unlock();
    }

    // ── Sizing (with a simple adaptive-resolution governor) ───
    let pixelRatio = Math.min(window.devicePixelRatio || 1, isMobile ? 1.25 : 1.5);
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
    let autoHeadlightsDone = false;
    const reveal = { t: 0, done: false };
    const paint = { from: new THREE.Color(), to: new THREE.Color(), now: new THREE.Color(), t: 1 };
    let paintFinish = 'gloss';
    let wrapStyle = 'stripes';
    let platformMode = 'off';
    let lastElevation = 0;
    let plateText = 'GT4 RS';
    let customPaintHex = null;
    let mountedCarId = null;
    let mountedCarName = 'Porsche 911 GT4 RS';
    let customPlateTex = null;
    let autoFrame = true;
    let exhaust = null;

    function updateWallCarIdentity(rawName) {
      const parsed = garage.setWallSignName(rawName);
      mountedCarName = parsed.displayName;
      return parsed;
    }

    function persistCurrentBuild() {
      if (!car) return;
      writeSavedBuild({
        paintHex: customPaintHex,
        finish: paintFinish,
        wrapStyle,
        platformMode,
        plateText,
        carId: mountedCarId,
        carName: mountedCarName,
        slots: car.getSlotVersions(),
      });
    }

    function applyPaintFinish(mode = paintFinish, wrap = wrapStyle) {
      if (!car) return;
      paintSystem.applyFinish(car.paintMaterials, mode, wrap, car);
    }

    function applyPlateTexture(text) {
      if (!car) return;
      const clean = (text || 'GT4 RS').toUpperCase().replace(/[^A-Z0-9 -]/g, '').slice(0, 10) || 'GT4 RS';
      plateText = clean;
      const plateMats = [];
      for (const slotName of ['plate_front', 'plate_rear']) {
        const node = car.parts?.[slotName];
        if (!node) continue;
        node.traverse((o) => {
          if (!o.isMesh) return;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => {
            if (m && (m.name === 'plate' || m.name.startsWith('plate')) && !plateMats.includes(m)) {
              plateMats.push(m);
            }
          });
        });
      }
      if (!plateMats.length) return;

      const refMap = plateMats[0].map;
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 128;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#f4f6fb';
      ctx.fillRect(0, 0, 512, 128);
      // Euro left blue band + border
      ctx.fillStyle = '#0f3b8c';
      ctx.fillRect(0, 0, 54, 128);
      ctx.fillStyle = '#facc15';
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('D', 27, 94);
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, 504, 120);
      ctx.fillStyle = '#111827';
      ctx.font = 'bold 64px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(clean, 282, 66);

      const nextTex = new THREE.CanvasTexture(canvas);
      nextTex.colorSpace = THREE.SRGBColorSpace;
      nextTex.anisotropy = 4;
      nextTex.flipY = refMap ? refMap.flipY : false;
      nextTex.needsUpdate = true;
      customPlateTex?.dispose();
      customPlateTex = nextTex;
      plateMats.forEach((m) => {
        m.map = nextTex;
        m.needsUpdate = true;
      });
    }
    let collisionFx = null;
    let electrics = null;
    let electricsState = null;
    const electricsListeners = new Set();
    const buildStatsListeners = new Set();
    let currentBuildStats = computeBuildStats({});
    const speedRatioNow = () => (controller ? controller.speed / controller.config.maxSpeed : 0);

    function syncBuildStats() {
      if (!car) return;
      currentBuildStats = computeBuildStats(car.getSlotVersions(), mountedCarName);
      controller?.setAeroModifiers({
        dragDelta: currentBuildStats.dragDelta,
        gripDelta: currentBuildStats.gripDelta,
      });
      buildStatsListeners.forEach((fn) => fn(currentBuildStats));
    }

    // Every electrics control is a user gesture: a chance to unlock audio
    // so the relay ticks and door thunks are heard even in the showroom.
    const withElectrics = (fn) => {
      if (!electrics) return;
      ensureAudio();
      fn(electrics);
    };
    function runAction(name) {
      const api = apiRef.current;
      ({
        indicatorLeft: () => api.toggleIndicator('left'),
        indicatorRight: () => api.toggleIndicator('right'),
        hazard: () => api.toggleHazard(),
        lights: () => api.cycleLights(),
        doorLeft: () => api.toggleDoor('left'),
        doorRight: () => api.toggleDoor('right'),
        bonnet: () => api.togglePanel('bonnet'),
        rearHatch: () => api.togglePanel('rearHatch'),
        bayDoor: () => api.toggleBayDoor(),
        resetCar: () => api.resetCar(),
      })[name]?.();
    }
    const telemetryListeners = new Set();
    let lastTelemetryEmit = 0;
    const lastTelemetry = { speedRatio: -1, rpm: -1, gear: '', jetState: '' };

    // ── API for the UI ────────────────────────────────────────
    Object.assign(apiRef.current, {
      setCarColor(hex, { persist = true } = {}) {
        if (!car || car.paintMaterials.length === 0) return;
        customPaintHex = hex;
        paint.from.copy(car.paintMaterials[0].color);
        paint.to.setHex(hex);
        paint.t = reducedMotion ? 1 : 0;
        if (reducedMotion) car.paintMaterials.forEach((m) => m.color.copy(paint.to));
        if (persist) persistCurrentBuild();
      },
      getCarColor() {
        return car?.paintMaterials[0]?.color.getHex() ?? null;
      },
      setCarFinish(mode, { persist = true } = {}) {
        if (!FINISH_MAP[mode]) return;
        paintFinish = mode;
        applyPaintFinish(mode, wrapStyle);
        if (persist) persistCurrentBuild();
      },
      getCarFinish: () => paintFinish,
      setWrapStyle(style, { persist = true } = {}) {
        if (!BODY_WRAP_STYLES.some((s) => s.id === style)) return;
        wrapStyle = style;
        if (paintFinish !== 'wrap') paintFinish = 'wrap';
        applyPaintFinish('wrap', wrapStyle);
        if (persist) persistCurrentBuild();
      },
      getWrapStyle: () => wrapStyle,
      setPlatformMode(mode = 'off', { persist = true, instant = false } = {}) {
        platformMode = mode === 'plinth' || mode === 'lift' ? mode : 'off';
        garage.setPlatformMode(platformMode, { instant });
        if (car && Math.hypot(car.rig.position.x, car.rig.position.z) < 0.8) {
          car.rig.position.y = garage.bounds.floorY + garage.getCarElevation();
          renderer.shadowMap.needsUpdate = true;
        }
        if (persist) persistCurrentBuild();
      },
      getPlatformMode: () => platformMode,
      setPlateText(text, { persist = true } = {}) {
        applyPlateTexture(text);
        if (persist) persistCurrentBuild();
      },
      getPlateText: () => plateText,
      setAutoFrame(enabled) {
        autoFrame = !!enabled;
      },
      getBuildState: () => ({
        paintHex: customPaintHex,
        finish: paintFinish,
        wrapStyle,
        platformMode,
        plateText,
        carId: mountedCarId,
        carName: mountedCarName,
        slots: car ? car.getSlotVersions() : {},
      }),
      focusSlot(slotId) {
        if (!car) return;
        if (!cameraRig.setSlotView(slotId, car)) {
          cameraRig.setView('front', car);
        }
      },
      setCameraView(name) {
        if (name === 'drive') {
          partHighlight.clear();
          emit('onSlotHover', null);
          canvas.style.cursor = '';
          if (car && !reveal.done) {
            reveal.t = 1;
            updateReveal(0, clock.elapsedTime);
          }
          if (platformMode !== 'off') {
            apiRef.current.setPlatformMode('off', { persist: false, instant: true });
          }
          garage.setBayDoorOpen(true);
          bayDoorListeners.forEach((fn) => fn(true));
        }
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
          const slug = mountedCarName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'custom-car';
          a.download = `${slug}-garage-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }, 'image/png');
      },
      /** fn({ speedRatio, rpm, gear }) at up to 30 Hz while values change. */
      subscribeTelemetry(fn) {
        telemetryListeners.add(fn);
        return () => telemetryListeners.delete(fn);
      },
      setSoundEnabled(on) {
        soundEnabled = on;
        try {
          localStorage.setItem(SOUND_KEY, on ? 'on' : 'off');
        } catch {
          /* private mode */
        }
        if (on) ensureAudio(); // called from the toggle's click
        audio?.setMuted(!on);
      },
      getSoundEnabled() {
        return soundEnabled;
      },
      /** Hold-to-rev from the HUD button (Space does the same). */
      setRev(on) {
        uiRev = on;
        if (on) ensureAudio();
      },
      /** On-screen touch/pointer driving controls merged with keyboard input. */
      setDriveInput(patch) {
        Object.assign(uiDrive, patch);
        if (patch.forward || patch.back || patch.left || patch.right) ensureAudio();
      },
      toggleBayDoor() {
        const next = !garage.isBayDoorOpen();
        garage.setBayDoorOpen(next);
        bayDoorListeners.forEach((fn) => fn(next));
        ensureAudio();
        return next;
      },
      subscribeBayDoor(fn) {
        bayDoorListeners.add(fn);
        fn(garage.isBayDoorOpen());
        return () => bayDoorListeners.delete(fn);
      },
      soundSupported: soundSupported(),

      // ── Electrics ──
      toggleIndicator: (side) => withElectrics((e) => e.toggleIndicator(side)),
      toggleHazard: () => withElectrics((e) => e.toggleHazard()),
      cycleLights: () => withElectrics((e) => e.cycleLights()),
      setLights: (mode) => withElectrics((e) => e.setLights(mode)),
      /** @returns false if the door can't open right now (moving). */
      toggleDoor(side) {
        let ok = false;
        withElectrics((e) => (ok = e.toggleDoor(side, speedRatioNow())));
        return ok;
      },
      /** @returns false if bonnet/rearHatch can't open right now (moving). */
      togglePanel(id) {
        let ok = false;
        withElectrics((e) => (ok = e.togglePanel(id, speedRatioNow())));
        return ok;
      },
      subscribeBuildStats(fn) {
        buildStatsListeners.add(fn);
        fn(currentBuildStats);
        return () => buildStatsListeners.delete(fn);
      },
      getBuildStats: () => currentBuildStats,
      /** fn(state) on every change: indicator, hazard, lights, doors, brake, reverse, blinkOn. */
      subscribeElectrics(fn) {
        electricsListeners.add(fn);
        if (electricsState) fn(electricsState);
        return () => electricsListeners.delete(fn);
      },
      getElectrics: () => electricsState,
      resetCar() {
        if (!car || !controller) return;
        controller.reset();
        autoHeadlightsDone = false;
        lights.followTarget(car.rig.position);
        renderer.shadowMap.needsUpdate = true;
        cameraRig.setView(cameraRig.isDriving ? 'drive' : 'front', car);
      },
      getCarParts: () => (car ? Object.keys(car.parts) : []),
      swapCarPart: (name, replacement) => (car ? car.swapPart(name, replacement) : false),
      getSlotVersions: () => (car ? car.getSlotVersions() : {}),
      async setSlotVersion(slotId, versionId, onProgress, { persist = true } = {}) {
        if (!car) return false;
        const ok = await car.selectSlotVersion(slotId, versionId, { onProgress });
        if (ok && !signal.aborted) {
          if (slotId.startsWith('headlamp_') || slotId.startsWith('taillamp_')) {
            electrics?.rewire?.();
          }
          if (slotId.startsWith('plate_')) applyPlateTexture(plateText);
          if ((slotId === 'shell' || slotId === 'chassis') && versionId === 'stock' && !mountedCarId) {
            updateWallCarIdentity(null);
          }
          applyPaintFinish(paintFinish);
          syncBuildStats();
          if (persist) persistCurrentBuild();
          if (reveal.done) lighting.setEnvTargets(car.cleanMaterials);
          mechanic.attendSlot(slotId);
          renderer.shadowMap.needsUpdate = true;
        }
        return ok;
      },
      async previewStoragePart({ slotId, versionId, buffer, autoFit = true, fitment, lampMap, fileName, focus = true }, onProgress) {
        let previewNode = null;
        if (buffer) {
          const parsed = await parseUploadedPart(buffer, { slotId, autoFit, fitment, lampMap, fileName });
          previewNode = parsed.node;
        } else if (slotId && versionId) {
          const res = await loadSlotVersion(slotId, versionId, { onProgress, signal });
          if (!res || signal.aborted) return false;
          previewNode = res.node;
        }
        if (signal.aborted) return false;
        if (previewNode) applyPartLook(previewNode);
        garage.setStoragePreview(previewNode, { owned: true });
        if (focus) cameraRig.setView('storage', car);
        return true;
      },
      refreshStorageRack,
      async exportSlotPart(slotId) {
        if (!car?.exportPartGlb) return null;
        const res = await car.exportPartGlb(slotId);
        if (!res) return null;
        const verTag = String(res.versionId || 'custom').replace(/[^a-z0-9_-]+/gi, '-');
        const fileName = `${slotId}-${verTag}.glb`;
        const bytes = triggerBlobDownload(res.buffer, fileName);
        return { fileName, bytes };
      },
      async exportFullCar() {
        if (!car) return null;
        const buf = await (car.exportCarBuildGlb ? car.exportCarBuildGlb() : exportObjectToGlbBuffer(car.rig));
        const slug = mountedCarName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'custom-car';
        const fileName = `${slug}-custom.glb`;
        const bytes = triggerBlobDownload(buf, fileName);
        return { fileName, bytes };
      },
      exportStoredPart(item) {
        if (!item?.buffer) return 0;
        const fileName = item.fileName || `${item.slotId || 'part'}-${item.name || 'custom'}.glb`;
        return triggerBlobDownload(item.buffer, fileName.endsWith('.glb') ? fileName : `${fileName}.glb`);
      },
      async mountUploadedPart({ id, name, slotId, buffer, autoFit = true, fitment, lampMap, fileName }, { persist = true } = {}) {
        if (!car || !buffer || !slotId) return false;
        if (slotId === FULL_CAR_SLOT_ID) {
          return apiRef.current.mountUploadedCar({ id, name: name || fileName, buffer }, { persist });
        }
        const parsed = await parseUploadedPart(buffer, { slotId, autoFit, fitment, lampMap, fileName });
        if (signal.aborted) return false;
        const ok = car.swapPart(slotId, parsed.node);
        if (ok) {
          car.setSlotVersionLabel?.(slotId, `custom:${id}`);
          if (slotId.startsWith('headlamp_') || slotId.startsWith('taillamp_')) {
            electrics?.rewire?.();
          }
          if (slotId.startsWith('plate_')) applyPlateTexture(plateText);
          if (slotId === 'shell' || slotId === 'chassis') {
            updateWallCarIdentity(name || fileName);
          }
          applyPaintFinish(paintFinish);
          syncBuildStats();
          if (persist) persistCurrentBuild();
          if (reveal.done) lighting.setEnvTargets(car.cleanMaterials);
          mechanic.attendSlot(slotId);
          renderer.shadowMap.needsUpdate = true;
        }
        return ok;
      },
      async mountUploadedCar({ id, name, fileName, buffer }, { persist = true } = {}) {
        if (!buffer || signal.aborted) return false;
        const info = parseCarSignLines(name || fileName);
        const nextCar = await loadUploadedCarModel({
          buffer,
          carName: info.displayName,
          renderer,
          scene,
          camera,
          floorY: garage.bounds.floorY,
          envMap: envTarget.texture,
          isMobile,
          signal,
        });
        if (!nextCar || signal.aborted) return false;
        mountedCarId = id || null;
        installLoadedCar(nextCar, { skipReveal: reveal.done, carDisplayName: name || fileName });
        if (persist) persistCurrentBuild();
        emit('onBuildRestored', apiRef.current.getBuildState());
        return true;
      },
      async restoreStockCar({ persist = true } = {}) {
        if (signal.aborted) return false;
        if (!mountedCarId) {
          updateWallCarIdentity(null);
          syncBuildStats();
          if (persist) persistCurrentBuild();
          return true;
        }
        const stockCar = await loadPorscheModel({
          renderer,
          scene,
          camera,
          floorY: garage.bounds.floorY,
          envMap: envTarget.texture,
          isMobile,
          signal,
        });
        if (!stockCar || signal.aborted) return false;
        mountedCarId = null;
        installLoadedCar(stockCar, { skipReveal: reveal.done, carDisplayName: null });
        if (persist) persistCurrentBuild();
        emit('onBuildRestored', apiRef.current.getBuildState());
        return true;
      },
      async applyBuildState(build, { persist = true } = {}) {
        if (!car || !build) return false;
        const storedList = await listStoredParts();
        const storedById = new Map(storedList.map((r) => [r.id, r]));

        if (build.carId && build.carId !== mountedCarId) {
          const savedCar = storedById.get(build.carId);
          if (savedCar) {
            await apiRef.current.mountUploadedCar(savedCar, { persist: false });
          }
        } else if (!build.carId && mountedCarId) {
          await apiRef.current.restoreStockCar({ persist: false });
        }

        if (build.paintHex !== undefined && build.paintHex !== null) {
          apiRef.current.setCarColor(build.paintHex, { persist: false });
        }
        if (build.wrapStyle) {
          wrapStyle = build.wrapStyle;
        }
        if (build.finish) {
          apiRef.current.setCarFinish(build.finish, { persist: false });
        }
        if (build.platformMode) {
          apiRef.current.setPlatformMode(build.platformMode, { persist: false, instant: true });
        }
        if (build.plateText) {
          apiRef.current.setPlateText(build.plateText, { persist: false });
        }
        const desiredSlots = build.slots || {};
        const currentSlots = car.getSlotVersions();

        const tasks = [];
        for (const slotId of Object.keys(currentSlots)) {
          const targetVer = desiredSlots[slotId] || CAR_SLOTS[slotId]?.defaultVersion || 'stock';
          if (currentSlots[slotId] === targetVer) continue;
          if (targetVer.startsWith('custom:')) {
            const cid = targetVer.slice('custom:'.length);
            const item = storedById.get(cid);
            if (item) {
              tasks.push(apiRef.current.mountUploadedPart({ ...item, slotId }, { persist: false }));
            }
          } else {
            tasks.push(apiRef.current.setSlotVersion(slotId, targetVer, undefined, { persist: false }));
          }
        }
        await Promise.all(tasks);
        if (mountedCarId) {
          const item = storedById.get(mountedCarId);
          updateWallCarIdentity(item?.name || item?.fileName || build.carName);
        } else {
          const customShell = desiredSlots.shell?.startsWith('custom:')
            ? storedById.get(desiredSlots.shell.slice('custom:'.length))
            : desiredSlots.chassis?.startsWith('custom:')
              ? storedById.get(desiredSlots.chassis.slice('custom:'.length))
              : null;
          updateWallCarIdentity(customShell ? customShell.name || customShell.fileName : build.carName || null);
        }
        syncBuildStats();
        if (persist) persistCurrentBuild();
        return true;
      },
      clearStoragePreview() {
        garage.setStoragePreview(null, { owned: false });
      },
    });

    function cloneCleanPart(src) {
      if (!src) return null;
      const copy = src.clone(true);
      copy.traverse((o) => {
        if (o.isMesh && o.userData?.cleanMaterial) o.material = o.userData.cleanMaterial;
      });
      return copy;
    }

    function applyPartLook(node) {
      if (!node) return;
      const activeColor = car?.paintMaterials?.[0]?.color;
      node.traverse((o) => {
        if (!o.isMesh) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => {
          if (!m) return;
          if (envTarget?.texture && m.isMeshStandardMaterial) {
            m.envMap = envTarget.texture;
            m.envMapIntensity = 0.85;
          }
          if (m.name === 'paint' && activeColor) m.color.copy(activeColor);
        });
      });
    }

    const STOCK_RACK_SLOTS = [
      'wing',
      'front_bumper',
      'bonnet',
      'diffuser',
      'wheel_FL',
      'caliper_FL',
      'side_intake_L',
      'mirror_L',
      'headlamp_L',
      'taillamp_L',
    ];

    async function refreshStorageRack() {
      if (!car || signal.aborted) return;
      const entries = [];

      // 1. Place all user-uploaded custom 3D models onto the primary shelves first.
      const saved = await listStoredParts();
      if (signal.aborted) return;
      for (const item of saved) {
        if (entries.length >= (garage.storageSlotCount || 9)) break;
        try {
          const parsed = await parseUploadedPart(item.buffer, {
            slotId: item.slotId,
            autoFit: item.autoFit,
            fitment: item.fitment,
            lampMap: item.lampMap,
            fileName: item.fileName,
          });
          if (signal.aborted) return;
          applyPartLook(parsed.node);
          entries.push({
            node: parsed.node,
            owned: true,
            meta: { kind: 'custom', item },
          });
        } catch {
          /* ignore corrupt entry */
        }
      }

      // 2. Fill remaining shelves with 3D models of the swappable car parts.
      for (const slotId of STOCK_RACK_SLOTS) {
        if (entries.length >= (garage.storageSlotCount || 9)) break;
        const copy = cloneCleanPart(car.parts?.[slotId]);
        if (!copy) continue;
        entries.push({
          node: copy,
          owned: false,
          meta: { kind: 'slot', slotId, versionId: 'stock' },
        });
      }

      garage.setStorageRackItems(entries);
    }

    // Raycast hover highlight & click-to-pick on 3D storage shelf items and car parts.
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let downPt = null;
    let lastHoveredSlot = null;

    const clearHover = () => {
      partHighlight.clear();
      if (canvas.style.cursor) canvas.style.cursor = '';
      if (lastHoveredSlot !== null) {
        lastHoveredSlot = null;
        emit('onSlotHover', null);
      }
    };

    const setHoverSlot = (node, slotId) => {
      partHighlight.setTarget(node);
      canvas.style.cursor = node ? 'pointer' : '';
      if (lastHoveredSlot !== slotId) {
        lastHoveredSlot = slotId;
        emit('onSlotHover', slotId);
      }
    };

    const updatePointerNdc = (e) => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return false;
      pointerNdc.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      return true;
    };

    const onCanvasPointerMove = (e) => {
      if (!car || !reveal.done || cameraRig.isDriving || e.buttons !== 0) {
        clearHover();
        return;
      }
      if (!updatePointerNdc(e)) return;
      raycaster.setFromCamera(pointerNdc, camera);

      if (garage.storageRackGroup) {
        const rackHits = raycaster.intersectObjects(garage.storageRackGroup.children, true);
        if (rackHits.length) {
          partHighlight.clear();
          canvas.style.cursor = 'pointer';
          if (lastHoveredSlot !== null) {
            lastHoveredSlot = null;
            emit('onSlotHover', null);
          }
          return;
        }
      }

      const carHits = raycaster.intersectObjects(car.rig.children, true);
      if (carHits.length) {
        let cur = carHits[0].object;
        while (cur && cur !== car.rig && !PICKABLE_SLOTS.has(cur.name)) cur = cur.parent;
        if (cur && PICKABLE_SLOTS.has(cur.name)) {
          setHoverSlot(cur, cur.name);
          return;
        }
      }
      clearHover();
    };

    const onCanvasPointerDown = (e) => {
      downPt = { x: e.clientX, y: e.clientY };
    };
    const onCanvasPointerUp = (e) => {
      if (!downPt || !car || !garage.storageRackGroup) return;
      const dist = Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y);
      downPt = null;
      if (dist > 6 || cameraRig.isDriving) return;
      if (!updatePointerNdc(e)) return;
      raycaster.setFromCamera(pointerNdc, camera);
      const rackHits = raycaster.intersectObjects(garage.storageRackGroup.children, true);
      if (rackHits.length) {
        let cur = rackHits[0].object;
        while (cur && !cur.userData?.storageItem) cur = cur.parent;
        const meta = cur?.userData?.storageItem;
        if (!meta) return;
        if (meta.kind === 'custom' && meta.item) {
          apiRef.current.previewStoragePart({
            slotId: meta.item.slotId,
            buffer: meta.item.buffer,
            autoFit: meta.item.autoFit,
            fitment: meta.item.fitment,
            lampMap: meta.item.lampMap,
            fileName: meta.item.fileName,
            focus: true,
          });
        } else if (meta.kind === 'slot') {
          apiRef.current.previewStoragePart({
            slotId: meta.slotId,
            versionId: meta.versionId,
            focus: true,
          });
        }
        return;
      }

      // Click directly on a swappable car part in the viewport to select & inspect its slot.
      const carHits = raycaster.intersectObjects(car.rig.children, true);
      if (carHits.length) {
        let cur = carHits[0].object;
        while (cur && cur !== car.rig && !PICKABLE_SLOTS.has(cur.name)) cur = cur.parent;
        if (cur && PICKABLE_SLOTS.has(cur.name)) {
          setHoverSlot(cur, cur.name);
          mechanic.attendSlot(cur.name);
          emit('onSlotPick', cur.name);
          if (autoFrame) apiRef.current.focusSlot(cur.name);
        }
      }
    };
    canvas.addEventListener('pointermove', onCanvasPointerMove);
    canvas.addEventListener('pointerleave', clearHover);
    canvas.addEventListener('pointerdown', onCanvasPointerDown);
    canvas.addEventListener('pointerup', onCanvasPointerUp);

    function installLoadedCar(loaded, { skipReveal = false, carDisplayName = null } = {}) {
      if (!loaded || signal.aborted) return;
      if (car) {
        // Rescue shared scene light sources before disposing the previous car rig.
        carLights.beams.forEach((b) => {
          scene.add(b);
          scene.add(b.target);
        });
        scene.add(carLights.rear);
        exhaust?.dispose();
        scene.remove(car.rig);
        car.dispose();
      }

      car = loaded;
      controller = createCarController(car, {
        bounds: garage.bounds,
        obstacles: garage.obstacles,
        road: aerodrome.bounds,
      });
      scene.add(car.rig);
      exhaust = createExhaustFx(car, { scene, renderer, camera, maxParticles: isMobile ? 90 : 180 });
      if (!collisionFx) {
        collisionFx = createCollisionFx(scene, {
          renderer,
          camera,
          floorY: garage.bounds.floorY,
          maxSparks: isMobile ? 70 : 140,
        });
      }
      electrics = createCarElectrics(car, carLights, {
        reducedMotion,
        onSound: (name) => {
          // Never let an audio problem break the frame loop.
          try {
            audio?.playSfx(name);
          } catch (err) {
            console.warn('[garage] sfx failed', err);
          }
        },
        onChange: (state) => {
          electricsState = state;
          electricsListeners.forEach((fn) => fn(state));
        },
      });
      updateWallCarIdentity(carDisplayName);
      syncBuildStats();

      if (skipReveal || reducedMotion) {
        car.finishReveal();
        lighting.setEnvTargets(car.cleanMaterials);
      } else {
        lighting.setEnvTargets([...car.cleanMaterials, ...car.holoMaterials]);
      }

      // Stock the 3D garage storage racks with uploaded + swappable 3D part models
      refreshStorageRack();
      if (car.parts?.wing) garage.setStoragePreview(cloneCleanPart(car.parts.wing), { owned: false });

      lights.followTarget(car.rig.position);
      renderer.shadowMap.needsUpdate = true;
    }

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
        installLoadedCar(loaded, { skipReveal: reducedMotion, carDisplayName: null });
        if (reducedMotion) reveal.t = 1;
        emit('onLoadState', { phase: 'ready', loaded: 1, total: 1 });

        // Restore any previously saved build (paint, finish, plate, custom car, swapped slots)
        const savedBuild = readSavedBuild();
        if (savedBuild) {
          apiRef.current.applyBuildState(savedBuild, { persist: false }).then(() => {
            if (!signal.aborted) emit('onBuildRestored', apiRef.current.getBuildState());
          });
        }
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

    function emitTelemetry(speedRatio, rpm, gear, jetState, elapsed) {
      if (telemetryListeners.size === 0) return;
      const last = lastTelemetry;
      const changed =
        Math.abs(speedRatio - last.speedRatio) > 0.002 ||
        Math.abs(rpm - last.rpm) > 20 ||
        gear !== last.gear ||
        jetState !== last.jetState ||
        (speedRatio === 0 && last.speedRatio !== 0);
      if (!changed || elapsed - lastTelemetryEmit < TELEMETRY_INTERVAL) return;
      lastTelemetryEmit = elapsed;
      Object.assign(last, { speedRatio, rpm, gear, jetState });
      const t = { speedRatio, rpm, gear, jetState };
      telemetryListeners.forEach((fn) => fn(t));
    }

    function updateEngine(dt, keys, speedRatio, driving, scrape = 0, slip = 0) {
      const mechanicControls = !driving && mechanic.inCockpit;
      if ((driving || mechanicControls) && !engine.running) engine.start();
      else if (!driving && !mechanicControls && engine.running) engine.stop();

      engineState = engine.update(dt, {
        speed: controller.speed / controller.config.maxSpeed,
        throttle: keys.forward,
        brake: keys.back,
        rev: driving ? (keys.rev || uiRev) : mechanic.isRevving,
      });

      for (const e of engineState.events) {
        if (e.type === 'pop') exhaust.pop(e.strength);
        else if (e.type === 'catch') exhaust.startPuff();
        else if (e.type === 'limiter') cameraRig.addTrauma(0.12);
        else if (e.type === 'jetKick') {
          exhaust.jetBurst(e.strength);
          cameraRig.addTrauma(0.22 * e.strength);
        }
      }
      cameraRig.setJetEffect({
        lagging: engineState.jetLagging,
        surging: engineState.jetSurging,
        strength: engineState.gearNum === 6 ? 1 : 0.95,
      });
      exhaust.update(dt, engineState);

      if (audio) {
        audio.setActive(engine.phase !== 'off');
        projected.copy(car.rig.position).project(camera);
        audio.update(engineState, {
          speedRatio,
          distance: camera.position.distanceTo(car.rig.position),
          pan: projected.z < 1 ? projected.x : 0,
          scrape,
          slip,
        });
      }
    }

    function frame() {
      const dt = Math.min(clock.getDelta(), 1 / 20); // avoid jumps after tab switches
      const elapsed = clock.elapsedTime;

      aerodrome.update(dt, elapsed);
      garage.updateBayDoor(dt);
      garage.updateStorage(dt);
      garage.updatePlatform(dt, platformMode === 'plinth' && cameraRig.mode === 'turntable' ? 0.25 : 0);
      lighting.update(dt, elapsed);

      if (car) {
        updateReveal(dt, elapsed);
        const elev = garage.getCarElevation();
        if (!cameraRig.isDriving && Math.hypot(car.rig.position.x, car.rig.position.z) < 0.8) {
          car.rig.position.y = garage.bounds.floorY + elev;
          if (Math.abs(elev - lastElevation) > 1e-4) {
            lastElevation = elev;
            lights.followTarget(car.rig.position);
            renderer.shadowMap.needsUpdate = true;
          }
        }
        paintSystem.updateCarMatrix(car);
        partHighlight.sync(elapsed);

        const outsideZ = clamp((car.rig.position.z - 8) / 10, 0, 1);
        const outsideX = clamp((Math.abs(car.rig.position.x) - 9) / 6, 0, 1);
        const outdoor = Math.max(outsideZ, outsideX);
        lighting.setOutdoorMix(outdoor, { instant: reducedMotion });
        // Skip the garage floor reflector pass once the car has exited outdoors.
        garage.reflector.visible = outdoor < 0.85;
        if (outdoor > 0.6 && !autoHeadlightsDone) {
          autoHeadlightsDone = true;
          if (electricsState?.lights === 'off') electrics.setLights('low');
        }

        if (paint.t < 1) {
          paint.t = Math.min(1, paint.t + dt / 0.6);
          paint.now.lerpColors(paint.from, paint.to, easeInOutSine(paint.t));
          car.paintMaterials.forEach((m) => m.color.copy(paint.now));
        }

        const driving = cameraRig.isDriving && reveal.done;
        const uiActive = uiDrive.forward || uiDrive.back || uiDrive.left || uiDrive.right;
        if (driving && cameraRig.mode === 'driveIdle' && (input.active || uiActive)) cameraRig.startChase();
        const keys = driving
          ? {
            forward: input.state.forward || uiDrive.forward,
            back: input.state.back || uiDrive.back,
            left: input.state.left || uiDrive.left,
            right: input.state.right || uiDrive.right,
            rev: input.state.rev,
          }
          : NO_INPUT;
        const mechHit = mechanic.update(dt, elapsed, car, electrics, driving, controller.speed);
        if (mechHit) {
          cameraRig.addTrauma(0.22 + mechHit.impact * 0.45);
          collisionFx?.emitImpact({ ...mechHit, surface: 'prop' });
          audio?.playCollision(Math.min(1, mechHit.impact * 0.85), 'prop');
          renderer.shadowMap.needsUpdate = true;
        }
        // Rock uses last frame's engine state; the engine needs this frame's speed.
        const result = controller.update(dt, keys, engineState, { rock: !reducedMotion });
        const col = result.collision;
        if (col) {
          if (col.impact > 0.05) {
            cameraRig.addTrauma(0.28 + col.impact * 0.65);
            collisionFx?.emitImpact(col);
            audio?.playCollision(col.impact, col.surface);
          }
          if (col.scrape > 0.04) {
            cameraRig.addTrauma(Math.min(0.16, col.scrape * 0.05));
            collisionFx?.emitScrape(col, dt);
          }
        }
        collisionFx?.update(dt);
        if (result.moving) {
          lights.followTarget(car.rig.position);
          renderer.shadowMap.needsUpdate = true;
        }
        updateEngine(dt, keys, result.speedRatio, driving, col?.scrape ?? 0, result.slip ?? 0);
        const elec = electrics.update(dt, {
          driving,
          keys,
          speedRatio: speedRatioNow(),
          gear: engineState.gear,
        });
        if (elec.moving) renderer.shadowMap.needsUpdate = true;
        const jetState = engineState.jetSurging ? 'surge' : engineState.jetLagging ? 'lag' : '';
        emitTelemetry(result.speedRatio, engineState.rpm, engineState.gear, jetState, elapsed);
      }

      cameraRig.update(dt, car);

      cameraRig.applyShake(dt);
      post.render(dt);
      cameraRig.removeShake();

      // Adaptive resolution: if we're consistently under ~45 fps,
      // step the pixel ratio down to keep motion smooth.
      slowTime = dt > 1 / 45 ? slowTime + dt : Math.max(0, slowTime - dt * 0.5);
      if (slowTime > 1.0 && pixelRatio > 0.85) {
        pixelRatio = Math.max(0.85, pixelRatio - 0.2);
        slowTime = 0;
        resize();
      }
    }
    renderer.setAnimationLoop(frame);

    // ── Teardown ──────────────────────────────────────────────
    return () => {
      signal.aborted = true;
      canvas.removeEventListener('pointermove', onCanvasPointerMove);
      canvas.removeEventListener('pointerleave', clearHover);
      canvas.removeEventListener('pointerdown', onCanvasPointerDown);
      canvas.removeEventListener('pointerup', onCanvasPointerUp);
      partHighlight.dispose();
      paintSystem.dispose();
      mechanic.dispose();
      renderer.setAnimationLoop(null);
      resizeObserver.disconnect();
      input.dispose();
      cameraRig.dispose();
      controls.dispose();
      telemetryListeners.clear();
      electricsListeners.clear();
      buildStatsListeners.clear();
      bayDoorListeners.clear();
      apiRef.current = idleApi();
      audio?.dispose();

      exhaust?.dispose();
      collisionFx?.dispose();
      if (car) {
        scene.remove(car.rig);
        car.dispose();
      }
      carLights.dispose();
      customPlateTex?.dispose();
      garage.dispose();
      disposeObject(scene);
      envTarget.dispose();
      post.dispose();
      renderer.dispose();
    };
  }, [reloadKey]);

  return { canvasRef, api: apiRef };
}

