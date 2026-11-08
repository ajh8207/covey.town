// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import {
  BLINK_GAP_MAX_S,
  BLINK_GAP_MIN_S,
  BLINK_MS,
  BlinkStage,
  CrewBlink,
  DOUBLE_BLINK_GAP_S,
  blinkFrameName,
} from './CrewBlink';

/** Plays a blink clock for a while in steps, returning the stage after each step. */
function run(blink: CrewBlink, totalMs: number, stepMs: number): BlinkStage[] {
  const stages: BlinkStage[] = [];
  for (let t = 0; t < totalMs; t += stepMs) {
    stages.push(blink.advance(stepMs));
  }
  return stages;
}

/** The stages with repeats removed, such as [0, 1, 2, 1, 0]. */
function changes(stages: BlinkStage[]): BlinkStage[] {
  return stages.filter((s, i) => i === 0 || s !== stages[i - 1]);
}

/** A fixed list of random numbers, then the last one forever. */
function queue(...values: number[]): () => number {
  return () => (values.length > 1 ? (values.shift() as number) : values[0]);
}

/** A small seeded generator, so the long run is the same every time. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

describe('CrewBlink', () => {
  it('Keeps the visor open until the first wait is over', () => {
    // First wait: half of a gap of 2.5 + 0.5 * 3.5 = 4.25 s, so 2.125 s.
    const blink = new CrewBlink(queue(0.5));
    expect(run(blink, 2100, 10).every(s => s === 0)).toBe(true);
  });

  it('Shuts halfway, then to a slit, then halfway, then opens', () => {
    const blink = new CrewBlink(queue(0.5));
    expect(changes(run(blink, 2125 + BLINK_MS + 50, 5))).toEqual([0, 1, 2, 1, 0]);
  });

  it('Lasts about a sixth of a second', () => {
    const blink = new CrewBlink(queue(0, 0.5));
    const shut = run(blink, 1000, 1).filter(s => s !== 0).length;
    expect(shut).toBeGreaterThanOrEqual(BLINK_MS - 2);
    expect(shut).toBeLessThanOrEqual(BLINK_MS + 2);
  });

  it('Sometimes blinks twice in a row', () => {
    // Start at once, then 0.1 < the double-blink chance, then long gaps.
    const blink = new CrewBlink(queue(0, 0.5, 0.1, 0.5));
    const stages = run(blink, BLINK_MS * 2 + DOUBLE_BLINK_GAP_S * 1000 + 100, 1);
    expect(changes(stages)).toEqual([1, 2, 1, 0, 1, 2, 1, 0]);
  });

  it('Does not skip a blink when a frame takes very long', () => {
    const blink = new CrewBlink(queue(0.5));
    expect(blink.advance(10000)).toBe(0);
    expect(blink.advance(-5)).toBe(0);
  });

  it('Waits between the shortest and longest gap, or the short double-blink pause', () => {
    const blink = new CrewBlink(seeded(7));
    const stepMs = 10;
    const stages = run(blink, 300000, stepMs);
    const starts = stages
      .map((s, i) => (s !== 0 && (i === 0 || stages[i - 1] === 0) ? i * stepMs : -1))
      .filter(t => t >= 0);
    expect(starts.length).toBeGreaterThan(40);
    const gaps = starts.slice(1).map((t, i) => (t - starts[i] - BLINK_MS) / 1000);
    gaps.forEach(gap => {
      const double = Math.abs(gap - DOUBLE_BLINK_GAP_S) < 0.03;
      const normal = gap > BLINK_GAP_MIN_S - 0.03 && gap < BLINK_GAP_MAX_S + 0.03;
      expect(double || normal).toBe(true);
    });
  });

  it('Names the overlay frame after the body frame', () => {
    expect(blinkFrameName('walk_07', 2)).toBe('walk_07_b2');
    expect(blinkFrameName('idle_00', 1)).toBe('idle_00_b1');
  });
});
