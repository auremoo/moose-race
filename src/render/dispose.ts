/**
 * Libération de la mémoire graphique d'un objet et de ses descendants.
 * Les ressources mises en cache au niveau du module (panneaux, ombre douce…) portent
 * `userData.shared = true` : elles servent à plusieurs objets et ne sont jamais libérées ici.
 */
import type * as THREE from 'three';

type Disposable = { dispose(): void; userData?: { shared?: boolean } };

function release(res: Disposable | null | undefined): void {
  if (res && !res.userData?.shared) res.dispose();
}

export function disposeObject(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    release(mesh.geometry);
    if (!mesh.material) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (m.userData?.shared) continue;
      release((m as THREE.MeshBasicMaterial).map);
      m.dispose();
    }
  });
}
