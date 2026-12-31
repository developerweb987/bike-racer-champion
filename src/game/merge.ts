import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Draw-call reducer: merges every static descendant mesh of `container` into ONE mesh per material
 * (geometry baked into the container's local space). Objects in `keep` (and their subtrees) stay untouched so they can
 * still animate / toggle (wheels, steering, night beams, glows...). Invisible, instanced and multi-material meshes are skipped.
 */
export function mergeInto(container: THREE.Object3D, keep: Iterable<THREE.Object3D> = []) {
  const skip = new Set(keep);
  const buckets = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; cast: boolean; recv: boolean }>();
  const dead: THREE.Mesh[] = [];
  const M = new THREE.Matrix4();

  const walk = (o: THREE.Object3D, acc: THREE.Matrix4) => {
    for (const c of o.children) {
      if (skip.has(c) || !c.visible) continue;
      c.updateMatrix();
      const m = new THREE.Matrix4().multiplyMatrices(acc, c.matrix);
      const mesh = c as THREE.Mesh;
      if (mesh.isMesh && !(mesh as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(mesh.material) && !(mesh as THREE.SkinnedMesh).isSkinnedMesh && c.children.length === 0) {
        const mat = mesh.material as THREE.Material;
        if (mat.transparent) { continue; } // glows / glass etc keep their own draw (sorting)
        let g = mesh.geometry.clone();
        if (g.index) g = g.toNonIndexed();
        for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
        if (!g.attributes.normal) g.computeVertexNormals();
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        g.groups = []; g.applyMatrix4(m);
        let b = buckets.get(mat); if (!b) buckets.set(mat, b = { geos: [], cast: false, recv: false });
        b.geos.push(g); b.cast ||= mesh.castShadow; b.recv ||= mesh.receiveShadow; dead.push(mesh);
      } else if (!mesh.isMesh || c.children.length > 0) walk(c, m);
    }
  };
  walk(container, M.identity());
  for (const mesh of dead) mesh.removeFromParent();
  for (const [mat, b] of buckets) {
    const g = mergeGeometries(b.geos, false);
    b.geos.forEach((x) => x.dispose());
    if (!g) continue;
    const mesh = new THREE.Mesh(g, mat); mesh.castShadow = b.cast; mesh.receiveShadow = b.recv; mesh.name = 'merged';
    container.add(mesh);
  }
}
