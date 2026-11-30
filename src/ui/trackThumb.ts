/**
 * Vignette d'un circuit : son tracé en SVG, tiré des points de contrôle du parcours.
 * Fonctions pures (pas de DOM) : le chemin est calculé une fois par circuit puis gardé en mémoire.
 */
/** Ce qu'il faut d'un parcours : son identifiant et ses points de contrôle [x, y, (largeur)]. */
export interface ThumbSource {
  id: string;
  points: readonly (readonly number[])[];
}

const cache = new Map<string, string>();

/**
 * Chemin SVG fermé et lissé passant par les points de contrôle, cadré dans un carré `size` avec une marge `pad`.
 * L'axe y de la piste pointe vers le haut : il est inversé pour l'écran.
 */
export function trackThumbPath(def: ThumbSource, size = 100, pad = 12): string {
  const key = `${def.id}|${size}|${pad}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const pts = def.points;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p[0]);
    maxX = Math.max(maxX, p[0]);
    minY = Math.min(minY, p[1]);
    maxY = Math.max(maxY, p[1]);
  }
  const k = (size - 2 * pad) / Math.max(maxX - minX, maxY - minY, 1e-6);
  const ox = size / 2 - ((minX + maxX) / 2) * k;
  const oy = size / 2 + ((minY + maxY) / 2) * k;
  const P = pts.map((p) => [ox + p[0] * k, oy - p[1] * k] as const);
  const n = P.length;
  const f = (v: number) => v.toFixed(1);
  // Catmull-Rom uniforme converti en courbes de Bézier cubiques.
  let d = `M${f(P[0][0])},${f(P[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n];
    const p1 = P[i];
    const p2 = P[(i + 1) % n];
    const p3 = P[(i + 2) % n];
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)},${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)},${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])},${f(p2[1])}`;
  }
  d += 'Z';
  cache.set(key, d);
  return d;
}

/** Balise SVG de la vignette : tracé épais, liseré clair et point de départ. */
export function trackThumbSvg(def: ThumbSource): string {
  const d = trackThumbPath(def);
  const start = d.slice(1, d.indexOf('C')).split(',');
  return `<svg class="course-thumb" viewBox="0 0 100 100" aria-hidden="true"><path d="${d}" class="thumb-edge"/><path d="${d}" class="thumb-line"/><circle cx="${start[0]}" cy="${start[1]}" r="6" class="thumb-start"/></svg>`;
}
