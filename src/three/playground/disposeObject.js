/* ─────────────────────────────────────────────────────────────
   Frees every GPU resource reachable from `root`: geometries,
   materials, their textures, light shadow maps and objects with
   their own dispose() (e.g. Reflector render targets).
   Extra materials that aren't currently attached (swapped-out
   sets) can be passed in `extraMaterials`.
   ───────────────────────────────────────────────────────────── */

export function disposeMaterial(material, textures = new Set()) {
  if (!material) return;
  for (const key of Object.keys(material)) {
    const value = material[key];
    if (value && value.isTexture) textures.add(value);
  }
  if (material.uniforms) {
    for (const u of Object.values(material.uniforms)) {
      if (u?.value?.isTexture) textures.add(u.value);
    }
  }
  material.dispose();
}

export function disposeObject(root, extraMaterials = []) {
  if (!root) return;
  const geometries = new Set();
  const materials = new Set(extraMaterials);
  const textures = new Set();
  const selfDisposing = new Set();

  root.traverse((obj) => {
    if (obj.geometry) geometries.add(obj.geometry);
    const m = obj.material;
    if (Array.isArray(m)) m.forEach((x) => x && materials.add(x));
    else if (m) materials.add(m);
    // Lights free their shadow maps; Reflector frees its render target.
    if (typeof obj.dispose === 'function' && !obj.isScene) selfDisposing.add(obj);
  });

  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => disposeMaterial(m, textures));
  textures.forEach((t) => t.dispose());
  selfDisposing.forEach((o) => o.dispose());
}
