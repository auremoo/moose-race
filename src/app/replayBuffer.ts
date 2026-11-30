/**
 * Dernières images de la course pour le ralenti de l'arrivée : x, y, cap, vitesse, galop par orignal.
 * Tampon circulaire préalloué à chaque course : aucune allocation pendant la course.
 */
import type { Race } from '../sim/race';

/** Nombres enregistrés par orignal et par image. */
export const REPLAY_STRIDE = 5;

export class ReplayBuffer {
  private pool: Float32Array[] = [];
  private head = 0;
  private count = 0;

  /** @param capacity nombre d'images gardées (150 = 2,5 s à 60 Hz). */
  constructor(readonly capacity = 150) {}

  /** Nouvelle course : tampon vidé et redimensionné au nombre de participants. */
  reset(racers: number): void {
    this.pool = Array.from({ length: this.capacity }, () => new Float32Array(racers * REPLAY_STRIDE));
    this.head = 0;
    this.count = 0;
  }

  /** Enregistre l'état courant des orignaux (écrase l'image la plus ancienne une fois plein). */
  record(race: Race): void {
    const fr = this.pool[this.head];
    this.head = (this.head + 1) % this.capacity;
    this.count = Math.min(this.capacity, this.count + 1);
    for (let k = 0; k < race.racers.length; k++) {
      const m = race.racers[k].moose;
      const o = k * REPLAY_STRIDE;
      fr[o] = m.x;
      fr[o + 1] = m.y;
      fr[o + 2] = m.heading;
      fr[o + 3] = m.speed;
      fr[o + 4] = m.galloping ? 1 : 0;
    }
  }

  /** Images dans l'ordre chronologique ; le tampon est ensuite laissé au ralenti (une nouvelle course en alloue un autre). */
  frames(): Float32Array[] {
    const start = (this.head - this.count + this.capacity) % this.capacity;
    const out = Array.from({ length: this.count }, (_, i) => this.pool[(start + i) % this.capacity]);
    this.count = 0;
    return out;
  }
}
