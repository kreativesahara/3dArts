/* ─────────────────────────────────────────────────────────────
   Hologram "materialise" effect.

   wrap(material) returns a clone whose shader shows animated
   scan-lines above a horizontal reveal plane (uRevealY), with a
   hot glowing seam where the solid surface is being "printed".
   Colours are HDR (> 1.0) so the bloom pass picks them up.

   The clones are only used during the reveal; once it finishes
   the car swaps back to its original materials so the `discard`
   in this shader (which disables early-z) stops costing anything.
   ───────────────────────────────────────────────────────────── */

export function createHologram() {
  const uniforms = {
    uTime: { value: 0 },
    uRevealY: { value: -1e3 },
    uSeam: { value: 0.08 }, // world-units thickness of the glowing seam
  };

  function onBeforeCompile(shader) {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uRevealY = uniforms.uRevealY;
    shader.uniforms.uSeam = uniforms.uSeam;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHoloWorldPos;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvHoloWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;'
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vHoloWorldPos;
        uniform float uTime;
        uniform float uRevealY;
        uniform float uSeam;`
      )
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
        float holoDist = vHoloWorldPos.y - uRevealY;
        if (holoDist > 0.0) {
          // Unbuilt region: drifting scan-lines that thin out with height.
          float scan = sin(vHoloWorldPos.y * 110.0 - uTime * 10.0);
          float density = mix(0.55, 0.92, clamp(holoDist * 1.5, 0.0, 1.0));
          if (scan < density) discard;
          float flicker = 0.85 + 0.15 * sin(uTime * 37.0 + vHoloWorldPos.x * 4.0);
          gl_FragColor = vec4(vec3(0.0, 0.9, 1.25) * 1.6 * flicker, 1.0);
        } else {
          // Built region: bright seam fading into the real surface.
          float seam = 1.0 - smoothstep(0.0, uSeam, -holoDist);
          gl_FragColor.rgb += vec3(0.15, 0.9, 1.3) * seam * seam * 3.0;
        }`
      );
  }

  function wrap(material) {
    const clone = material.clone();
    clone.name = `${material.name || 'material'} (hologram)`;
    clone.onBeforeCompile = onBeforeCompile;
    clone.customProgramCacheKey = () => 'hologram-v2';
    return clone;
  }

  return { uniforms, wrap };
}
