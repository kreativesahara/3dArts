import * as THREE from 'three';

/* ─────────────────────────────────────────────────────────────
   Zero-allocation-per-frame hover outline + tint overlay for
   swappable car parts. Shares the hovered mesh geometries without
   owning or disposing them, syncing world matrices each frame.
   ───────────────────────────────────────────────────────────── */

export function createPartHighlight(scene) {
  const group = new THREE.Group();
  group.name = 'HoveredPartOutline';
  group.renderOrder = 25;
  scene.add(group);

  const rimMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.BackSide,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    toneMapped: false,
  });
  rimMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\ntransformed += normalize(normal) * 0.011;'
    );
  };

  const tintMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    toneMapped: false,
  });

  let activeNode = null;
  let bindings = []; // { srcMesh, rimMesh, tintMesh }

  function clear() {
    activeNode = null;
    bindings = [];
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
    group.visible = false;
  }

  function setTarget(node) {
    if (node === activeNode) return;
    clear();
    if (!node) return;
    activeNode = node;
    node.updateMatrixWorld(true);
    node.traverse((o) => {
      if (!o.isMesh || !o.geometry || !o.visible) return;
      const rimMesh = new THREE.Mesh(o.geometry, rimMat);
      rimMesh.matrixAutoUpdate = false;
      rimMesh.matrix.copy(o.matrixWorld);
      rimMesh.renderOrder = 25;
      rimMesh.raycast = () => {};

      const tintMesh = new THREE.Mesh(o.geometry, tintMat);
      tintMesh.matrixAutoUpdate = false;
      tintMesh.matrix.copy(o.matrixWorld);
      tintMesh.renderOrder = 26;
      tintMesh.raycast = () => {};

      group.add(rimMesh, tintMesh);
      bindings.push({ srcMesh: o, rimMesh, tintMesh });
    });
    group.visible = bindings.length > 0;
  }

  function sync(elapsed = 0) {
    if (!activeNode || bindings.length === 0) return;
    if (!activeNode.parent) {
      clear();
      return;
    }
    rimMat.opacity = 0.72 + 0.2 * Math.sin(elapsed * 5);
    tintMat.opacity = 0.12 + 0.06 * Math.sin(elapsed * 5);
    for (let i = 0; i < bindings.length; i++) {
      const { srcMesh, rimMesh, tintMesh } = bindings[i];
      rimMesh.matrix.copy(srcMesh.matrixWorld);
      tintMesh.matrix.copy(srcMesh.matrixWorld);
    }
  }

  function dispose() {
    clear();
    scene.remove(group);
    rimMat.dispose();
    tintMat.dispose();
  }

  return {
    setTarget,
    sync,
    clear,
    dispose,
    get target() {
      return activeNode;
    },
  };
}
