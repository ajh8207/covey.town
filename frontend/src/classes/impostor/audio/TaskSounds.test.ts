// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { ProgressTicks, cellSemitones, keySemitones } from './TaskSounds';

describe('cellSemitones', () => {
  it('climbs a pentatonic scale, an octave every five buttons', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map(cellSemitones)).toEqual([0, 2, 4, 7, 9, 12, 14]);
  });

  it('gives every reactor button its own note', () => {
    const notes = Array.from({ length: 9 }, (_, cell) => cellSemitones(cell));
    expect(new Set(notes).size).toBe(9);
  });
});

describe('keySemitones', () => {
  it('gives each digit its own note and the other keys a low one', () => {
    expect(keySemitones('0')).toBe(0);
    expect(keySemitones('7')).toBe(cellSemitones(7));
    expect(keySemitones('CLEAR')).toBeLessThan(0);
    expect(keySemitones('OK')).toBeLessThan(0);
  });
});

describe('ProgressTicks', () => {
  it('ticks once at each mark the bar passes, and never goes back', () => {
    const ticks = new ProgressTicks(10);
    const heard: number[] = [];
    for (let percent = 0; percent <= 100; percent += 1) {
      if (ticks.crossed(percent / 100)) {
        heard.push(percent);
      }
    }
    expect(heard).toEqual([10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
    expect(ticks.crossed(0.5)).toBe(false);
  });

  it('ticks once for a jump over several marks', () => {
    const ticks = new ProgressTicks(10);
    expect(ticks.crossed(0.55)).toBe(true);
    expect(ticks.crossed(0.58)).toBe(false);
  });
});
