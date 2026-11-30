/**
 * Fusion de maillages fixes en un seul, les couleurs des matériaux passant en couleurs de sommet :
 * un appel de dessin au lieu d'un par pièce ou par couleur.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Copie d'une géométrie, placée par `matrix`, sans index ni uv, peinte d'une couleur unie. */
export function coloredGeometry(geo: THREE.BufferGeometry, color: THREE.Color, matrix?: THREE.Matrix4): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (matrix) g.applyMatrix4(matrix);
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) color.toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.deleteAttribute('uv');
  return g;
}

/**
 * Remplace les maillages enfants directs de `group` (matériau Lambert uni, opaque, sans texture) par un
 * maillage à couleurs de sommet — deux si le groupe mêle ombrage lisse et ombrage à facettes.
 * Les objets de `keep` (parties animées) et les maillages instanciés ne sont pas touchés.
 */
export function bakeColors(group: THREE.Object3D, keep: ReadonlySet<THREE.Object3D> = new Set()): void {
  const parts: [THREE.BufferGeometry[], THREE.BufferGeometry[]] = [[], []];
  const baked: [THREE.Mesh[], THREE.Mesh[]] = [[], []];
  for (const child of group.children) {
    const mesh = child as THREE.Mesh;
    if (keep.has(child) || !mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh || Array.isArray(mesh.material)) continue;
    const mat = mesh.material as THREE.MeshLambertMaterial;
    if (!mat.isMeshLambertMaterial || mat.map || mat.vertexColors || mat.transparent || mat.side !== THREE.FrontSide) continue;
    const k = mat.flatShading ? 1 : 0;
    mesh.updateMatrix();
    parts[k].push(coloredGeometry(mesh.geometry, mat.color, mesh.matrix));
    baked[k].push(mesh);
  }
  for (const k of [0, 1]) {
    const merged = parts[k].length > 1 ? mergeGeometries(parts[k], false) : null;
    parts[k].forEach((g) => g.dispose());
    if (!merged) continue;
    for (const m of baked[k]) group.remove(m);
    group.add(new THREE.Mesh(merged, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: k === 1 })));
  }
}
