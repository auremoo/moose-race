import { describe, expect, it } from 'vitest';
import { ReplayBuffer, REPLAY_STRIDE } from '../src/app/replayBuffer';
import type { Race } from '../src/sim/race';

/** Course factice : seul l'état des orignaux est lu par le tampon. */
function fakeRace(xs: number[]): Race {
  return { racers: xs.map((x) => ({ moose: { x, y: -x, heading: 0.5, speed: 12, galloping: x % 2 === 1 } })) } as unknown as Race;
}

describe('tampon du ralenti', () => {
  it('rend les images dans l’ordre, les plus anciennes écrasées une fois plein', () => {
    const buf = new ReplayBuffer(4);
    buf.reset(2);
    for (let i = 0; i < 6; i++) buf.record(fakeRace([i, i + 100]));
    const frames = buf.frames();
    expect(frames.map((f) => f[0])).toEqual([2, 3, 4, 5]);
    expect(frames[0].length).toBe(2 * REPLAY_STRIDE);
    // Deuxième orignal : x, y, cap, vitesse, galop.
    expect(Array.from(frames[3].slice(REPLAY_STRIDE))).toEqual([105, -105, 0.5, 12, 1]);
  });

  it('se vide après lecture et après une remise à zéro', () => {
    const buf = new ReplayBuffer(4);
    buf.reset(1);
    buf.record(fakeRace([1]));
    expect(buf.frames()).toHaveLength(1);
    expect(buf.frames()).toHaveLength(0);
    buf.record(fakeRace([2]));
    buf.reset(1);
    expect(buf.frames()).toHaveLength(0);
  });
});
