// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import AlignEngine, { ALIGN_TOLERANCE } from './AlignEngine';
import CountEngine from './CountEngine';
import DistributorEngine, { RING_SPEEDS } from './DistributorEngine';
import DivertEngine, { POWER_ROOMS } from './DivertEngine';
import GyroEngine, { angleGap } from './GyroEngine';
import { SHIELD_HEXES } from './RemainingPanelLayouts';
import SampleEngine, { SAMPLE_TIME_MS } from './SampleEngine';
import ShieldsEngine, { SHIELD_CELLS } from './ShieldsEngine';

describe('AlignEngine', () => {
  it('starts well off the line and is done only when let go on the line', () => {
    const engine = new AlignEngine(() => 0.5);
    expect(Math.abs(engine.offset)).toBeGreaterThanOrEqual(0.4);
    engine.move(0.3);
    expect(engine.release()).toBe(false);
    engine.move(ALIGN_TOLERANCE / 2);
    expect(engine.release()).toBe(true);
    expect(engine.isComplete()).toBe(true);
  });

  it('clamps the marker to its travel', () => {
    const engine = new AlignEngine(() => 0.5);
    engine.move(5);
    expect(engine.offset).toBe(1);
  });
});

describe('GyroEngine', () => {
  it('measures angle gaps the short way round', () => {
    expect(angleGap(350, 10)).toBe(20);
    expect(angleGap(10, 350)).toBe(20);
  });

  it('starts each bead far from its notch and locks it when turned close', () => {
    const notches = [38, 150, 262];
    const engine = new GyroEngine(notches, () => 0.5);
    [0, 1, 2].forEach(ring => {
      expect(angleGap(engine.angle(ring), notches[ring])).toBeGreaterThanOrEqual(60);
    });
    engine.turn(0, 45);
    expect(engine.isLocked(0)).toBe(true);
    expect(engine.angle(0)).toBe(38);
    engine.turn(1, 100);
    expect(engine.isLocked(1)).toBe(false);
    engine.turn(1, 150);
    engine.turn(2, 260);
    expect(engine.isComplete()).toBe(true);
  });
});

describe('ShieldsEngine', () => {
  it('starts with at least two unprimed cells and primes them for good', () => {
    const engine = new ShieldsEngine(() => 0.9);
    const unprimed = Array.from({ length: SHIELD_CELLS }, (_, i) => i).filter(
      i => !engine.isPrimed(i),
    );
    expect(unprimed.length).toBeGreaterThanOrEqual(2);
    unprimed.forEach(cell => engine.prime(cell));
    expect(engine.isComplete()).toBe(true);
  });

  it('matches the panel: seven hexagons', () => {
    expect(SHIELD_HEXES).toHaveLength(SHIELD_CELLS);
  });
});

describe('DivertEngine', () => {
  it('moves only the live slider and is done at the top', () => {
    const engine = new DivertEngine(1);
    expect(engine.targetRoom).toBe(POWER_ROOMS[1]);
    expect(engine.push(0, 1)).toBe(false);
    expect(engine.push(1, 0.5)).toBe(true);
    expect(engine.isComplete()).toBe(false);
    engine.push(1, 1);
    expect(engine.isComplete()).toBe(true);
  });
});

describe('CountEngine', () => {
  it('counts up to its goal and no further', () => {
    const engine = new CountEngine(2);
    engine.add();
    expect(engine.isComplete()).toBe(false);
    engine.add();
    engine.add();
    expect(engine.count).toBe(2);
    expect(engine.isComplete()).toBe(true);
    engine.reset();
    expect(engine.count).toBe(0);
  });
});

describe('DistributorEngine', () => {
  it('locks a ring pressed while its mark is at the top, and not otherwise', () => {
    const engine = new DistributorEngine(() => 0);
    expect(engine.press(0, 0)).toBe(true);
    const quarterTurn = (90 / RING_SPEEDS[1]) * 1000;
    expect(engine.press(1, quarterTurn)).toBe(false);
    const fullTurn = (360 / RING_SPEEDS[1]) * 1000;
    expect(engine.press(1, fullTurn)).toBe(true);
    expect(engine.isComplete()).toBe(false);
    expect(engine.press(2, 0)).toBe(true);
    expect(engine.isComplete()).toBe(true);
    expect(engine.angle(0, 12345)).toBe(0);
  });
});

describe('SampleEngine', () => {
  let now = 0;
  const clock = () => now;

  it('runs for the full time even with no one watching, then takes the odd tube', () => {
    const engine = new SampleEngine(clock, () => 0.5);
    expect(engine.phase).toBe('idle');
    engine.start();
    now += SAMPLE_TIME_MS / 2;
    expect(engine.phase).toBe('running');
    expect(engine.secondsLeft).toBe(SAMPLE_TIME_MS / 2000);
    now += SAMPLE_TIME_MS;
    expect(engine.phase).toBe('ready');
    expect(engine.pick(engine.oddTube)).toBe(true);
    expect(engine.isComplete()).toBe(true);
  });

  it('starts over after a wrong pick', () => {
    const engine = new SampleEngine(clock, () => 0.5);
    engine.start();
    now += SAMPLE_TIME_MS;
    expect(engine.pick((engine.oddTube + 1) % 5)).toBe(false);
    expect(engine.phase).toBe('idle');
  });
});
