// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import {
  AMBIENCE_ONE_SHOTS,
  AMBIENCE_PAN,
  AmbienceEvent,
  AmbienceScheduler,
  ambienceGapMs,
} from './AmbienceScheduler';

/** A small seeded random source, so a run is repeatable. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

describe('AmbienceScheduler', () => {
  it('waits at least the shortest gap before the first one-shot', () => {
    const scheduler = new AmbienceScheduler(() => 0, 1000);
    expect(scheduler.due(1000)).toBeUndefined();
    expect(scheduler.due(1000 + ambienceGapMs.min - 1)).toBeUndefined();
    expect(scheduler.due(1000 + ambienceGapMs.min)).toBeDefined();
  });

  it('spaces one-shots between the shortest and longest gap', () => {
    const scheduler = new AmbienceScheduler(seeded(7), 0);
    const times: number[] = [];
    for (let now = 0; now < 600000; now += 50) {
      if (scheduler.due(now)) {
        times.push(now);
      }
    }
    expect(times.length).toBeGreaterThan(20);
    times.slice(1).forEach((time, i) => {
      const gap = time - times[i];
      expect(gap).toBeGreaterThanOrEqual(ambienceGapMs.min);
      expect(gap).toBeLessThanOrEqual(ambienceGapMs.max + 50);
    });
  });

  it('never plays the same one-shot twice in a row, and pans each within bounds', () => {
    const scheduler = new AmbienceScheduler(seeded(3), 0);
    const played: AmbienceEvent[] = [];
    for (let now = 0; now < 2000000; now += 100) {
      const event = scheduler.due(now);
      if (event) {
        played.push(event);
      }
    }
    played.slice(1).forEach((event, i) => expect(event.cue).not.toBe(played[i].cue));
    played.forEach(event => {
      expect(AMBIENCE_ONE_SHOTS).toContain(event.cue);
      expect(Math.abs(event.pan)).toBeLessThanOrEqual(AMBIENCE_PAN);
    });
    expect(new Set(played.map(event => event.cue)).size).toBe(AMBIENCE_ONE_SHOTS.length);
  });

  it('plays only one after a long pause (a hidden tab), not a pile of them', () => {
    const scheduler = new AmbienceScheduler(seeded(11), 0);
    expect(scheduler.due(10 * 60 * 1000)).toBeDefined();
    expect(scheduler.due(10 * 60 * 1000 + 100)).toBeUndefined();
  });
});
