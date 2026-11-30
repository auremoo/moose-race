/**
 * Événements sonores déduits de l'état de la course, image par image : la simulation ne connaît pas le son.
 */
import type { SoundEngine } from '../audio/sound';
import { surfaceUnder, type Race } from '../sim/race';

export interface RaceSoundContext {
  /** Un menu est affiché : musique du menu, aucun bruit de course. */
  onHome: boolean;
  paused: boolean;
  /** Phase de foulée de l'orignal du joueur (animation), pour caler les sabots. */
  stride: number;
}

export function createRaceSounds(sound: SoundEngine): (race: Race, ctx: RaceSoundContext) => void {
  let lastStride = 0;
  let lastCount = -1;
  let lastCorde = -1;
  let lastContact = -1;
  let lastItem = -1;
  let lastBoosting = false;
  let lastStun = 0;

  return (race, { onHome, paused, stride }) => {
    sound.setMusic(onHome ? 'menu' : (race.biome ?? 'test'));
    const me = race.racers[0];
    const m = me.moose;
    if (onHome || paused) {
      sound.skid(false);
      sound.rain(false);
      return;
    }
    sound.rain(race.weather === 'pluie');
    // Compte à rebours : un bip par seconde, un bip aigu au départ.
    const remain = Math.ceil(Math.max(0, race.countdownTicks - race.tick) * race.dt);
    if (remain !== lastCount) {
      if (remain > 0) sound.beep(false);
      else if (lastCount > 0) sound.beep(true);
      lastCount = remain;
    }
    // Sabots : deux appuis par foulée, calés sur l'animation.
    if (m.speed > 1 && Math.floor(stride / Math.PI) !== Math.floor(lastStride / Math.PI)) {
      sound.hoof(surfaceUnder(race, me), m.speed / 30);
    }
    lastStride = stride;
    // Dérapage sous la pluie : bruit de frottement.
    sound.skid(m.skidding);
    if (me.lastCordeTick !== lastCorde) {
      if (me.lastCordeTick >= 0) sound.corde();
      lastCorde = me.lastCordeTick;
    }
    const boosting = m.boostTime > 0 || m.tailTime > 0;
    if (boosting && !lastBoosting) sound.boost();
    lastBoosting = boosting;
    if (me.lastItemTick !== lastItem) {
      if (me.item) sound.pickup();
      lastItem = me.lastItemTick;
    }
    if (m.stunTime > lastStun + 0.5 && race.hazards) sound.growl();
    else if (me.lastContactTick !== lastContact && me.lastContactTick === race.tick) sound.thud();
    lastContact = me.lastContactTick;
    lastStun = m.stunTime;
  };
}
