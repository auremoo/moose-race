import { describe, expect, it } from 'vitest';
import { tracks } from '../src/data';
import { trackThumbPath, trackThumbSvg } from '../src/ui/trackThumb';

describe('vignette de circuit', () => {
  it('chaque tracé tient dans le cadre, marge comprise', () => {
    for (const def of tracks) {
      const d = trackThumbPath(def, 100, 12);
      expect(d.startsWith('M')).toBe(true);
      expect(d.endsWith('Z')).toBe(true);
      // Points de passage (dernier couple de chaque courbe) : dans le cadre réduit de la marge.
      const ends = [...d.matchAll(/ (-?[\d.]+),(-?[\d.]+)(?=C|Z)/g)].map((m) => [Number(m[1]), Number(m[2])]);
      expect(ends.length).toBe(def.points.length);
      for (const [x, y] of ends) {
        expect(x).toBeGreaterThanOrEqual(11.9);
        expect(x).toBeLessThanOrEqual(88.1);
        expect(y).toBeGreaterThanOrEqual(11.9);
        expect(y).toBeLessThanOrEqual(88.1);
      }
    }
  });

  it("l'axe y est inversé : le point le plus haut de la piste est en haut de l'image", () => {
    const def = {
      id: 'essai',
      points: [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
      ],
    };
    const d = trackThumbPath(def, 100, 10);
    // Premier point (0, 0) : en bas à gauche du cadre.
    expect(d.startsWith('M10.0,90.0')).toBe(true);
  });

  it('la balise place le départ sur le premier point', () => {
    const svg = trackThumbSvg({
      id: 'essai2',
      points: [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
      ],
    });
    expect(svg).toContain('cx="12.0" cy="88.0"');
  });
});
