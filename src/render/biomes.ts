/**
 * Décors des trois biomes (Rocheuses, plaine, forêt) et repères de pilotage :
 * panneaux de virage, repères de freinage, panneaux « Attention orignaux », inukshuks.
 * Formes simples et instanciées pour tenir 60 FPS sur téléphone ; remplaçables par des GLB.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getFork, projectOnFork } from '../sim/fork';
import type { RacingLine } from '../sim/racingLine';
import type { Rng } from '../sim/rng';
import { projectOnTrack, terrainHeight, type Track } from '../sim/track';
import { bakeColors } from './bake';
import { simToWorldX, simToWorldZ } from './coords';

export type Biome = 'plaine' | 'foret' | 'rocheuses' | 'test';

export interface Palette {
  skyTop: number;
  skyBottom: number;
  fog: number;
  ground: number;
  verge: number;
  hemiSky: number;
  hemiGround: number;
  sun: number;
  sunIntensity: number;
}

export function paletteFor(biome: Biome, snowy: boolean, dusk: boolean): Palette {
  if (dusk)
    return {
      skyTop: 0x3b4a8c,
      skyBottom: 0xf7a35c,
      fog: 0xf0b07a,
      ground: 0xb99a45,
      verge: 0xcfb35a,
      hemiSky: 0xffd2a8,
      hemiGround: 0x6b5a2a,
      sun: 0xffb36b,
      sunIntensity: 1.5,
    };
  if (snowy)
    return {
      skyTop: 0x6fa8dc,
      skyBottom: 0xdcefff,
      fog: 0xdcefff,
      ground: 0xf2f6fa,
      verge: 0xe6eef5,
      hemiSky: 0xeaf6ff,
      hemiGround: 0x9fb4c4,
      sun: 0xffffff,
      sunIntensity: 1.6,
    };
  switch (biome) {
    case 'plaine':
      return {
        skyTop: 0x5aa9e6,
        skyBottom: 0xcfeaff,
        fog: 0xd6ecff,
        ground: 0xc9a646,
        verge: 0xd9bf5a,
        hemiSky: 0xfff4d6,
        hemiGround: 0x8a7a3a,
        sun: 0xfff1d6,
        sunIntensity: 1.9,
      };
    case 'rocheuses':
      return {
        skyTop: 0x4f8fd6,
        skyBottom: 0xcde8fb,
        fog: 0xcfe4f2,
        ground: 0x7aa35a,
        verge: 0x93b96a,
        hemiSky: 0xe3f2ff,
        hemiGround: 0x4f6a3a,
        sun: 0xfff6e6,
        sunIntensity: 1.8,
      };
    case 'foret':
      return {
        skyTop: 0x5c9fd8,
        skyBottom: 0xd4ecf7,
        fog: 0xc8e2d0,
        ground: 0x4e8a3a,
        verge: 0x6fa84a,
        hemiSky: 0xe4f6e4,
        hemiGround: 0x35552a,
        sun: 0xffeccc,
        sunIntensity: 1.7,
      };
    default:
      return {
        skyTop: 0x7cc4ef,
        skyBottom: 0x9fd8f2,
        fog: 0x9fd8f2,
        ground: 0x6fa84a,
        verge: 0x8cc160,
        hemiSky: 0xdff3ff,
        hemiGround: 0x557a3a,
        sun: 0xfff1d6,
        sunIntensity: 1.8,
      };
  }
}

/** Ciel en dégradé : grande sphère dont les sommets sont colorés du haut vers l'horizon. */
export function skyDome(p: Palette): THREE.Mesh {
  const g = new THREE.SphereGeometry(1400, 24, 12);
  const top = new THREE.Color(p.skyTop);
  const bottom = new THREE.Color(p.skyBottom);
  const pos = g.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = Math.max(0, Math.min(1, pos.getY(i) / 700));
    const c = bottom.clone().lerp(top, Math.pow(t, 0.7));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
}

/** Position du soleil dans le ciel (direction de la lumière), bas sur l'horizon au crépuscule. */
export function sunDirection(dusk: boolean): THREE.Vector3 {
  return (dusk ? new THREE.Vector3(-0.82, 0.16, 0.55) : new THREE.Vector3(-0.5, 0.78, 0.36)).normalize();
}

/**
 * Habillage du ciel : halo du soleil, nuages en volumes simples et collines estompées à l'horizon.
 * Tout est hors brouillard (teintes déjà mêlées à la brume) et tient en quatre appels de dessin.
 * Le groupe « clouds » peut être tourné lentement par l'appelant pour faire dériver les nuages.
 */
export function skyDecor(p: Palette, rng: Rng, opts: { weather: string; dusk: boolean; hills: 'low' | 'high' | 'none' }): THREE.Group {
  const g = new THREE.Group();
  const clear = opts.weather === 'clair';
  if (clear && typeof document !== 'undefined') {
    const tex = canvasTexture(128, 128, (c) => {
      const grad = c.createRadialGradient(64, 64, 0, 64, 64, 64);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.16, 'rgba(255,250,225,0.95)');
      grad.addColorStop(0.3, 'rgba(255,236,170,0.35)');
      grad.addColorStop(1, 'rgba(255,236,170,0)');
      c.fillStyle = grad;
      c.fillRect(0, 0, 128, 128);
    });
    const sun = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex,
        color: p.sun,
        transparent: true,
        depthWrite: false,
        fog: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    sun.position.copy(sunDirection(opts.dusk)).multiplyScalar(1250);
    sun.scale.setScalar(opts.dusk ? 620 : 460);
    g.add(sun);
  }
  if (opts.weather !== 'brouillard') {
    // Nuage : quelques blocs aplatis fusionnés ; le dessous prend la teinte de l'horizon.
    const puff = (x: number, y: number, z: number, r: number) => new THREE.IcosahedronGeometry(r, 1).scale(1.5, 0.55, 1).translate(x, y, z);
    const blob = mergeGeometries(
      [puff(0, 0, 0, 1), puff(1.25, -0.08, 0.2, 0.72), puff(-1.2, -0.1, -0.15, 0.66), puff(0.3, 0.22, -0.5, 0.6)],
      false,
    )!;
    const top = new THREE.Color(clear ? 0xffffff : 0x9aa5ae);
    if (opts.dusk) top.set(0xffd9c0);
    const under = top.clone().lerp(new THREE.Color(p.skyBottom), 0.55);
    const pos = blob.getAttribute('position');
    const col = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++)
      c.copy(under)
        .lerp(top, Math.max(0, Math.min(1, pos.getY(i) / 0.5 + 0.5)))
        .toArray(col, i * 3);
    blob.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const count = clear ? 16 : 30;
    const clouds = new THREE.InstancedMesh(
      blob,
      new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, opacity: clear ? 0.92 : 0.85, depthWrite: false }),
      count,
    );
    clouds.name = 'clouds';
    clouds.frustumCulled = false;
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rng.range(-0.15, 0.15);
      const d = rng.range(520, 1050);
      const s = rng.range(38, 80) * (clear ? 1 : 1.5);
      q.setFromAxisAngle(up, rng.range(0, 6.28));
      m4.compose(
        new THREE.Vector3(Math.cos(a) * d, rng.range(170, 330), Math.sin(a) * d),
        q,
        new THREE.Vector3(s, s * rng.range(0.8, 1.1), s),
      );
      clouds.setMatrixAt(i, m4);
    }
    g.add(clouds);
  }
  if (opts.hills !== 'none') {
    // Collines à l'horizon, déjà fondues dans la brume (deux rangs : le plus lointain plus pâle).
    const high = opts.hills === 'high';
    const hill = new THREE.SphereGeometry(1, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2);
    const haze = new THREE.Color(p.fog);
    for (const [k, mix] of [
      [0, 0.62],
      [1, 0.8],
    ] as const) {
      const n = 22;
      const mesh = new THREE.InstancedMesh(
        hill,
        new THREE.MeshBasicMaterial({ color: new THREE.Color(p.ground).multiplyScalar(0.8).lerp(haze, mix), fog: false }),
        n,
      );
      mesh.frustumCulled = false;
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      for (let i = 0; i < n; i++) {
        const a = ((i + k * 0.5) / n) * Math.PI * 2 + rng.range(-0.08, 0.08);
        const d = 760 + k * 230 + rng.range(-40, 40);
        const w = rng.range(170, 300);
        const h = rng.range(high ? 55 : 22, high ? 120 : 48) * (1 + k * 0.5);
        m4.compose(new THREE.Vector3(Math.cos(a) * d, -2, Math.sin(a) * d), q, new THREE.Vector3(w, h, w));
        mesh.setMatrixAt(i, m4);
      }
      g.add(mesh);
    }
  }
  return g;
}

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const signMats: Record<string, THREE.MeshBasicMaterial> = {};
function signMaterial(kind: 'chevronL' | 'chevronR' | 'moose' | 'b100' | 'b50'): THREE.MeshBasicMaterial {
  if (signMats[kind]) return signMats[kind];
  const tex = canvasTexture(128, 128, (g) => {
    if (kind === 'moose') {
      g.fillStyle = '#F5B301';
      g.translate(64, 64);
      g.rotate(Math.PI / 4);
      g.fillRect(-44, -44, 88, 88);
      g.strokeStyle = '#111';
      g.lineWidth = 6;
      g.strokeRect(-40, -40, 80, 80);
      g.rotate(-Math.PI / 4);
      g.fillStyle = '#111';
      // Silhouette d'orignal stylisée.
      g.beginPath();
      g.ellipse(-4, 8, 26, 13, 0, 0, Math.PI * 2);
      g.fill();
      g.fillRect(-24, 14, 6, 22);
      g.fillRect(12, 14, 6, 22);
      g.beginPath();
      g.ellipse(26, -6, 9, 7, -0.5, 0, Math.PI * 2);
      g.fill();
      g.fillRect(18, -24, 4, 14);
      g.fillRect(26, -26, 4, 14);
    } else if (kind === 'b100' || kind === 'b50') {
      g.fillStyle = '#fff';
      g.fillRect(0, 0, 128, 128);
      g.strokeStyle = '#D80621';
      g.lineWidth = 10;
      g.strokeRect(5, 5, 118, 118);
      g.fillStyle = '#111';
      g.font = 'bold 64px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(kind === 'b100' ? '100' : '50', 64, 68);
    } else {
      g.fillStyle = '#F5B301';
      g.fillRect(0, 0, 128, 128);
      g.fillStyle = '#111';
      const dir = kind === 'chevronR' ? 1 : -1;
      for (const x of [34, 74]) {
        g.beginPath();
        g.moveTo(x - 18 * dir, 18);
        g.lineTo(x + 14 * dir, 64);
        g.lineTo(x - 18 * dir, 110);
        g.lineTo(x - 2 * dir, 110);
        g.lineTo(x + 30 * dir, 64);
        g.lineTo(x - 2 * dir, 18);
        g.fill();
      }
    }
  });
  // Mis en cache pour tous les circuits : jamais libéré avec un décor (voir dispose.ts).
  tex.userData.shared = true;
  signMats[kind] = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, transparent: kind === 'moose' });
  signMats[kind].userData.shared = true;
  return signMats[kind];
}

interface Spot {
  x: number;
  y: number;
  /** Hauteur du terrain à cet endroit. */
  z: number;
}

/** Points libres autour du circuit (hors piste et hors bas-côté). */
function freeSpots(track: Track, rng: Rng, count: number, margin: number, reach: number): Spot[] {
  const S = track.samples;
  const xs = S.map((s) => s.x);
  const ys = S.map((s) => s.y);
  const minX = Math.min(...xs) - reach;
  const maxX = Math.max(...xs) + reach;
  const minY = Math.min(...ys) - reach;
  const maxY = Math.max(...ys) + reach;
  const out: Spot[] = [];
  const fork = getFork(track);
  for (let tries = 0; tries < count * 8 && out.length < count; tries++) {
    const x = rng.range(minX, maxX);
    const y = rng.range(minY, maxY);
    const pr = projectOnTrack(track, x, y);
    if (Math.abs(pr.d) < S[pr.index].hw + S[pr.index].verge + margin) continue;
    if (fork) {
      const fp = projectOnFork(fork, x, y);
      if (Math.abs(fp.d) < fork.hw + fork.verge + margin && fp.s > 0 && fp.s < fork.length) continue;
    }
    out.push({ x, y, z: terrainHeight(track, x, y, pr.index) });
  }
  return out;
}

/** Marge (m) entre le bord d'un lac et le bas-côté de la piste. */
export const LAKE_CLEARANCE = 3;

/**
 * Lacs : le rayon est tiré d'abord, puis le centre est cherché à au moins rayon + marge du bas-côté.
 * (Avant, seul le centre était tenu à 30 m : un lac de 45 m de rayon pouvait recouvrir la piste.)
 */
function lakeSpots(track: Track, rng: Rng, count: number, rMin: number, rMax: number, reach: number): (Spot & { r: number })[] {
  const out: (Spot & { r: number })[] = [];
  for (let i = 0; i < count; i++) {
    const r = rng.range(rMin, rMax);
    const spot = freeSpots(track, rng, 1, r + LAKE_CLEARANCE, reach + r)[0];
    if (spot) out.push({ ...spot, r });
  }
  return out;
}

function lakeMesh(l: Spot & { r: number }, color: number): THREE.Mesh {
  const lake = new THREE.Mesh(new THREE.CircleGeometry(l.r, 24), new THREE.MeshLambertMaterial({ color }));
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(simToWorldX(l.x), 0.03 + l.z, simToWorldZ(l.y));
  // Repère pour les tests : centre et rayon dans le plan de la piste.
  lake.userData.water = { x: l.x, y: l.y, r: l.r };
  return lake;
}

function instanced(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  spots: { x: number; y: number; s: number; r: number; h?: number; z?: number; c?: THREE.Color }[],
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, spots.length));
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  spots.forEach((p, i) => {
    q.setFromAxisAngle(up, p.r);
    m4.compose(new THREE.Vector3(simToWorldX(p.x), (p.h ?? 0) + (p.z ?? 0), simToWorldZ(p.y)), q, new THREE.Vector3(p.s, p.s, p.s));
    mesh.setMatrixAt(i, m4);
    if (p.c) mesh.setColorAt(i, p.c);
  });
  mesh.count = spots.length;
  return mesh;
}

/** Distances (m) de passage aux niveaux de détail moyen et lointain. */
export const LOD_NEAR = 70;
export const LOD_FAR = 200;

/** Décor qui se met à jour avec la caméra (niveaux de détail). */
export interface Decor {
  update(camX: number, camZ: number): void;
  /** Nombre d'arbres par niveau de détail, pour les tests et le mode debug. */
  readonly tiers: [number, number, number];
}

interface TreeItem {
  m: THREE.Matrix4;
  c: THREE.Color;
  wx: number;
  wz: number;
  kind: 'pine' | 'round';
}

/**
 * Arbres en trois niveaux de détail : près, toutes les faces ; à mi-distance, sapins à 5 faces et tronc
 * à 3 faces ; au loin, sapins en pyramide et feuillus en octaèdre. La répartition est refaite quand la caméra
 * a bougé de quelques mètres : quelques centaines de matrices copiées, sans allocation.
 */
function treeLod(group: THREE.Group, items: TreeItem[], snowy: boolean): Decor {
  const leafMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b4426 });
  const cone = (r: number, h: number, seg: number, y: number) => new THREE.ConeGeometry(r, h, seg).translate(0, y, 0);
  const pineG = [cone(2.6, 7, 7, 5.5), cone(2.6, 7, 5, 5.5), cone(2.6, 7.6, 3, 5.2)];
  const ico = () => new THREE.IcosahedronGeometry(2.6, 0).translate(0, 5, 0);
  const roundG = [ico(), ico(), new THREE.OctahedronGeometry(2.6, 0).scale(1, 1.25, 1).translate(0, 5, 0)];
  const trunkG = new THREE.CylinderGeometry(0.35, 0.45, 2, 6).translate(0, 1, 0);
  const trunkLowG = new THREE.CylinderGeometry(0.35, 0.45, 2.6, 3).translate(0, 1.3, 0);
  const pines = items.filter((t) => t.kind === 'pine');
  const rounds = items.filter((t) => t.kind === 'round');
  const mk = (g: THREE.BufferGeometry, mat: THREE.Material, cap: number) => {
    const m = new THREE.InstancedMesh(g, mat, Math.max(1, cap));
    m.count = 0;
    m.frustumCulled = false;
    if (mat === leafMat) m.setColorAt(0, new THREE.Color());
    group.add(m);
    return m;
  };
  const pineM = pineG.map((g) => mk(g, leafMat, pines.length));
  const roundM = roundG.map((g) => mk(g, leafMat, rounds.length));
  const trunkM = mk(trunkG, trunkMat, items.length);
  const trunkLowM = mk(trunkLowG, trunkMat, items.length);
  const capM = snowy ? mk(cone(1.1, 2.2, 7, 8), new THREE.MeshLambertMaterial({ color: 0xffffff }), pines.length) : null;
  const tiers: [number, number, number] = [0, 0, 0];
  let lastX = Infinity;
  let lastZ = Infinity;
  const near2 = LOD_NEAR * LOD_NEAR;
  const far2 = LOD_FAR * LOD_FAR;
  const fill = (list: TreeItem[], meshes: THREE.InstancedMesh[], cx: number, cz: number) => {
    const n = [0, 0, 0];
    for (const t of list) {
      const d2 = (t.wx - cx) ** 2 + (t.wz - cz) ** 2;
      const tier = d2 < near2 ? 0 : d2 < far2 ? 1 : 2;
      const mesh = meshes[tier];
      mesh.setMatrixAt(n[tier], t.m);
      mesh.setColorAt(n[tier], t.c);
      n[tier]++;
      tiers[tier]++;
      const tm = tier === 0 ? trunkM : trunkLowM;
      tm.setMatrixAt(tm.count++, t.m);
      if (capM && tier < 2 && t.kind === 'pine') capM.setMatrixAt(capM.count++, t.m);
    }
    meshes.forEach((m, i) => {
      m.count = n[i];
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
  };
  return {
    tiers,
    update(cx: number, cz: number) {
      if ((cx - lastX) ** 2 + (cz - lastZ) ** 2 < 16) return;
      lastX = cx;
      lastZ = cz;
      tiers[0] = tiers[1] = tiers[2] = 0;
      trunkM.count = trunkLowM.count = 0;
      if (capM) capM.count = 0;
      fill(pines, pineM, cx, cz);
      fill(rounds, roundM, cx, cz);
      trunkM.instanceMatrix.needsUpdate = trunkLowM.instanceMatrix.needsUpdate = true;
      if (capM) capM.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Arbres, montagnes, champs, lacs, bâtiments selon le biome. */
export function decorate(group: THREE.Group, track: Track, biome: Biome, snowy: boolean, rng: Rng, density: number): Decor {
  const greens = [0x2e8b57, 0x1f6b40, 0x2b7a4b];
  const snowGreens = [0x3c6e57, 0x557f6c];
  const maples = [0xd8461b, 0xe8742a, 0xc22f1f, 0xf0a030];
  const n = Math.round((biome === 'plaine' ? 160 : biome === 'rocheuses' ? 520 : 760) * density);
  const spots = freeSpots(track, rng, n, 3, 140);
  const up = new THREE.Vector3(0, 1, 0);
  const trees: TreeItem[] = spots.map((p) => {
    const isMaple = biome === 'foret' && rng.next() < 0.35;
    const isPoplar = biome === 'plaine';
    const palette = isMaple ? maples : snowy ? snowGreens : greens;
    const sc = rng.range(0.7, 1.4) * (biome === 'rocheuses' ? 1.15 : 1);
    const r = rng.range(0, 6.28);
    const c = new THREE.Color(palette[Math.floor(rng.next() * palette.length)]);
    const wx = simToWorldX(p.x);
    const wz = simToWorldZ(p.y);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(wx, p.z, wz),
      new THREE.Quaternion().setFromAxisAngle(up, r),
      new THREE.Vector3(sc, sc, sc),
    );
    return { m, c, wx, wz, kind: isMaple || isPoplar ? 'round' : 'pine' };
  });
  const decor = treeLod(group, trees, snowy);

  const S = track.samples;
  const cx = S.reduce((a, s) => a + s.x, 0) / S.length;
  const cy = S.reduce((a, s) => a + s.y, 0) / S.length;

  if (biome === 'rocheuses' || snowy) {
    // Couronne de sommets enneigés à l'horizon.
    const mount = new THREE.ConeGeometry(1, 1, 6);
    mount.translate(0, 0.5, 0);
    const capG = new THREE.ConeGeometry(1, 1, 6);
    capG.translate(0, 0.5, 0);
    const peaks: { x: number; y: number; s: number; r: number }[] = [];
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + rng.range(-0.1, 0.1);
      const dist = rng.range(650, 950);
      peaks.push({ x: cx + Math.cos(a) * dist, y: cy + Math.sin(a) * dist, s: rng.range(160, 320), r: rng.range(0, 6.28) });
    }
    const rock = instanced(mount, new THREE.MeshLambertMaterial({ color: 0x7d8794, flatShading: true }), peaks);
    rock.geometry = mount.clone().scale(1.3, 1, 1.3);
    group.add(rock);
    const caps = peaks.map((p) => ({ ...p, h: p.s * 0.58, s: p.s * 0.45 }));
    group.add(instanced(capG, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), caps));
    // Lac turquoise et inukshuks.
    for (const l of lakeSpots(track, rng, 2, 25, 45, 90)) group.add(lakeMesh(l, 0x3fc1c9));
    const stone = new THREE.MeshLambertMaterial({ color: 0x8e8a85, flatShading: true });
    for (const p of freeSpots(track, rng, 5, 4, 30)) group.add(inukshuk(stone, p.x, p.y, p.z, rng.range(0, 6.28)));
  }

  if (biome === 'plaine') {
    // Champs de blé : rangées dorées, silos et élévateurs à grain.
    const rows = canvasTexture(64, 64, (g) => {
      g.fillStyle = '#d9b24a';
      g.fillRect(0, 0, 64, 64);
      g.fillStyle = '#c49a35';
      for (let y = 0; y < 64; y += 8) g.fillRect(0, y, 64, 3);
    });
    rows.wrapS = rows.wrapT = THREE.RepeatWrapping;
    rows.repeat.set(60, 60);
    const field = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), new THREE.MeshLambertMaterial({ map: rows }));
    field.rotation.x = -Math.PI / 2;
    field.position.set(simToWorldX(cx), -0.04, simToWorldZ(cy));
    group.add(field);
    const silo = new THREE.MeshLambertMaterial({ color: 0xc0c6cc });
    const red = new THREE.MeshLambertMaterial({ color: 0xa8322b });
    for (const p of freeSpots(track, rng, 7, 20, 120)) {
      const g = new THREE.Group();
      for (let k = 0; k < 3; k++) {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 14, 12), silo);
        c.position.set(k * 6.5, 7, 0);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(3, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), silo);
        dome.position.set(k * 6.5, 14, 0);
        g.add(c, dome);
      }
      const elev = new THREE.Mesh(new THREE.BoxGeometry(6, 24, 6), red);
      elev.position.set(-8, 12, 0);
      g.add(elev);
      bakeColors(g);
      g.position.set(simToWorldX(p.x), p.z, simToWorldZ(p.y));
      g.rotation.y = rng.range(0, 6.28);
      group.add(g);
    }
  }

  if (biome === 'foret') {
    // Lacs, canots, cabane à sucre.
    for (const l of lakeSpots(track, rng, 3, 22, 40, 100)) {
      const r = l.r;
      group.add(lakeMesh(l, 0x3c7fb0));
      const canoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.5, 3.6, 4, 8), new THREE.MeshLambertMaterial({ color: 0xc8361f }));
      canoe.rotation.z = Math.PI / 2;
      canoe.scale.set(1, 1, 0.45);
      canoe.position.set(simToWorldX(l.x + r * 0.3), 0.2 + l.z, simToWorldZ(l.y));
      group.add(canoe);
    }
    const wood = new THREE.MeshLambertMaterial({ color: 0x8a5a36 });
    const roof = new THREE.MeshLambertMaterial({ color: 0x5b3a29 });
    for (const p of freeSpots(track, rng, 2, 15, 60)) {
      const g = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(8, 4, 6), wood);
      box.position.y = 2;
      const top = new THREE.Mesh(new THREE.ConeGeometry(6, 3, 4), roof);
      top.rotation.y = Math.PI / 4;
      top.position.y = 5.5;
      const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.8, 3, 0.8), new THREE.MeshLambertMaterial({ color: 0x8e8a85 }));
      chimney.position.set(2, 6, 0);
      g.add(box, top, chimney);
      bakeColors(g);
      g.position.set(simToWorldX(p.x), p.z, simToWorldZ(p.y));
      g.rotation.y = rng.range(0, 6.28);
      group.add(g);
    }
  }
  return decor;
}

function inukshuk(mat: THREE.Material, x: number, y: number, z: number, rot: number): THREE.Group {
  const g = new THREE.Group();
  const block = (w: number, h: number, d: number, px: number, py: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(px, py, 0);
    g.add(m);
  };
  block(0.5, 1.2, 0.5, -0.5, 0.6);
  block(0.5, 1.2, 0.5, 0.5, 0.6);
  block(1.8, 0.4, 0.6, 0, 1.4);
  block(0.7, 0.8, 0.5, 0, 2);
  block(2.6, 0.35, 0.5, 0, 2.55);
  block(0.55, 0.55, 0.5, 0, 3);
  bakeColors(g);
  g.position.set(simToWorldX(x), z, simToWorldZ(y));
  g.rotation.y = rot;
  return g;
}

type SignKind = Parameters<typeof signMaterial>[0];

/**
 * Panneaux de virage (chevrons côté extérieur), repères de freinage, panneaux « Attention orignaux ».
 * Instanciés : un appel de dessin par type de panneau et un pour tous les poteaux, au lieu de deux par panneau.
 */
export function trackSigns(group: THREE.Group, track: Track, line: RacingLine, rng: Rng): void {
  const S = track.samples;
  const n = S.length;
  const boards = new Map<SignKind, THREE.Matrix4[]>();
  const posts: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);
  const addSign = (kind: SignKind, i: number, side: number, height = 2.1) => {
    const s = S[(i + n) % n];
    const d = side * (s.hw + 2);
    const wx = simToWorldX(s.x + s.nx * d);
    const wz = simToWorldZ(s.y + s.ny * d);
    // Face aux orignaux qui arrivent : le panneau regarde vers l'arrière de la piste.
    q.setFromAxisAngle(up, Math.atan2(s.ty, s.tx) - Math.PI / 2);
    const list = boards.get(kind) ?? [];
    list.push(new THREE.Matrix4().compose(new THREE.Vector3(wx, s.z + height, wz), q, one));
    boards.set(kind, list);
    posts.push(new THREE.Matrix4().compose(new THREE.Vector3(wx, s.z + 0.8, wz), q, one));
  };
  for (const ap of line.apexes) {
    if (Math.abs(line.k[ap.index]) < 1 / 45) continue;
    // Chevrons sur l'extérieur, en entrée de virage.
    const outside = -ap.side;
    for (const back of [18, 8]) addSign(ap.side > 0 ? 'chevronL' : 'chevronR', ap.index - Math.round(back / track.spacing), outside);
    // Repères de freinage avant les virages serrés.
    if (Math.abs(line.k[ap.index]) > 1 / 28) {
      addSign('b100', ap.index - Math.round(100 / track.spacing), outside, 1.2);
      addSign('b50', ap.index - Math.round(50 / track.spacing), outside, 1.2);
    }
  }
  // Quelques panneaux « Attention orignaux » le long des lignes droites.
  for (let k = 0; k < 3; k++) {
    const i = Math.floor(rng.next() * n);
    if (Math.abs(S[i].k) > 1 / 120) continue;
    addSign('moose', i, rng.next() < 0.5 ? 1 : -1, 2.3);
  }
  const fill = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[]) => {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.frustumCulled = false;
    group.add(mesh);
  };
  const board = new THREE.PlaneGeometry(1.6, 1.6);
  for (const [kind, list] of boards) fill(board, signMaterial(kind), list);
  fill(new THREE.CylinderGeometry(0.08, 0.08, 1.6, 6), new THREE.MeshLambertMaterial({ color: 0x8a8a8a }), posts);
}
