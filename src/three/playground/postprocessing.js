import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/* ─────────────────────────────────────────────────────────────
   HDR pipeline:  scene → (MSAA, half-float) → bloom → output.

   - Half-float target keeps emissive values above 1.0, so only
     genuinely bright things (neon tubes, the hologram seam,
     hot specular glints) bloom.
   - OutputPass applies the renderer's tone mapping + sRGB at the
     very end, which is the correct order for bloom.
   - MSAA on the scene target replaces the canvas antialiasing
     (which post-processing would bypass anyway).
   ───────────────────────────────────────────────────────────── */
export function createPostProcessing(renderer, scene, camera, { msaa = 4 } = {}) {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    samples: msaa,
  });
  const composer = new EffectComposer(renderer, target);

  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.45, 0.4, 1.0);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  return {
    composer,
    bloom,
    setSize(width, height, pixelRatio) {
      composer.setPixelRatio(pixelRatio);
      composer.setSize(width, height);
    },
    render(dt) {
      composer.render(dt);
    },
    dispose() {
      composer.passes.forEach((p) => p.dispose?.());
      composer.dispose();
      target.dispose();
    },
  };
}
