// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import HoldEngine from './HoldEngine';
import LightsEngine, { LIGHT_SWITCH_COUNT } from './LightsEngine';
import {
  LIGHT_LAMPS,
  LIGHT_SWITCHES,
  REACTOR_BUTTONS,
  REACTOR_LAMPS,
  REACTOR_STAGE_LAMPS,
} from './MorePanelLayouts';
import ReactorEngine, { REACTOR_STAGES } from './ReactorEngine';
import SwipeCardEngine, { SWIPE_MAX_MS, SWIPE_MIN_MS } from './SwipeCardEngine';

describe('ReactorEngine', () => {
  // floor(value * 9) gives the pattern 0, 1, 2, 4, 5.
  const values = [0.0, 0.15, 0.3, 0.45, 0.6];
  let next = 0;
  const random = () => values[next++ % values.length];
  beforeEach(() => {
    next = 0;
  });

  it('shows one more cell each stage', () => {
    const engine = new ReactorEngine(random);
    expect(engine.stage).toBe(1);
    expect(engine.stagePattern).toEqual([0]);
    expect(engine.press(0)).toBe('stageComplete');
    expect(engine.stagePattern).toEqual([0, 1]);
  });

  it('starts the stage over after a wrong press', () => {
    const engine = new ReactorEngine(random);
    engine.press(0);
    expect(engine.press(0)).toBe('correct');
    expect(engine.press(8)).toBe('wrong');
    expect(engine.stage).toBe(2);
    expect(engine.press(0)).toBe('correct');
    expect(engine.press(1)).toBe('stageComplete');
  });

  it('is complete after every stage is repeated', () => {
    const engine = new ReactorEngine(random);
    const pattern = [0, 1, 2, 4, 5];
    let last = '';
    for (let stage = 1; stage <= REACTOR_STAGES; stage += 1) {
      for (let step = 0; step < stage; step += 1) {
        last = engine.press(pattern[step]);
      }
    }
    expect(last).toBe('complete');
    expect(engine.isComplete()).toBe(true);
  });

  it('goes back to stage 1 on reset', () => {
    const engine = new ReactorEngine(random);
    engine.press(0);
    engine.reset();
    expect(engine.stage).toBe(1);
    expect(engine.isComplete()).toBe(false);
  });
});

describe('HoldEngine', () => {
  let now = 0;
  const clock = () => now;
  beforeEach(() => {
    now = 1000;
  });

  it('grows only while held and keeps progress after letting go', () => {
    const engine = new HoldEngine(1000, clock);
    now += 500;
    expect(engine.progress()).toBe(0);
    engine.hold();
    now += 400;
    expect(engine.progress()).toBeCloseTo(0.4);
    engine.release();
    now += 5000;
    expect(engine.progress()).toBeCloseTo(0.4);
    expect(engine.isHeld).toBe(false);
  });

  it('adds up several holds and finishes at the full duration', () => {
    const engine = new HoldEngine(1000, clock);
    engine.hold();
    now += 600;
    engine.release();
    engine.hold();
    now += 400;
    expect(engine.isComplete()).toBe(true);
    expect(engine.progress()).toBe(1);
  });

  it('starts over on reset', () => {
    const engine = new HoldEngine(1000, clock);
    engine.hold();
    now += 700;
    engine.reset();
    expect(engine.progress()).toBe(0);
    expect(engine.isHeld).toBe(false);
  });
});

describe('SwipeCardEngine', () => {
  it('rejects swipes that are too fast or too slow', () => {
    const engine = new SwipeCardEngine();
    expect(engine.swipe(SWIPE_MIN_MS - 1)).toBe('tooFast');
    expect(engine.swipe(SWIPE_MAX_MS + 1)).toBe('tooSlow');
    expect(engine.isComplete()).toBe(false);
  });

  it('accepts a steady swipe, which finishes the task until reset', () => {
    const engine = new SwipeCardEngine();
    expect(engine.swipe((SWIPE_MIN_MS + SWIPE_MAX_MS) / 2)).toBe('accepted');
    expect(engine.isComplete()).toBe(true);
    engine.reset();
    expect(engine.isComplete()).toBe(false);
  });
});

describe('LightsEngine', () => {
  it('never starts with every switch up', () => {
    const engine = new LightsEngine(() => 0.1);
    expect(engine.isComplete()).toBe(false);
  });

  it('is complete once every switch is flipped up, and then ignores flips', () => {
    const engine = new LightsEngine(() => 0.9);
    for (let i = 0; i < LIGHT_SWITCH_COUNT; i += 1) {
      expect(engine.isUp(i)).toBe(false);
      engine.toggle(i);
    }
    expect(engine.isComplete()).toBe(true);
    engine.toggle(0);
    expect(engine.isUp(0)).toBe(true);
  });

  it('flips a switch back and forth', () => {
    const engine = new LightsEngine(() => 0.9);
    engine.toggle(2);
    expect(engine.isUp(2)).toBe(true);
    engine.toggle(2);
    expect(engine.isUp(2)).toBe(false);
  });
});

describe('MorePanelLayouts', () => {
  it('has a 3 x 3 grid of lamps and of buttons, and five stage lamps', () => {
    expect(REACTOR_LAMPS).toHaveLength(9);
    expect(REACTOR_BUTTONS).toHaveLength(9);
    expect(REACTOR_STAGE_LAMPS).toHaveLength(REACTOR_STAGES);
    expect(REACTOR_LAMPS[0].x).toBeLessThan(REACTOR_BUTTONS[0].x);
  });

  it('puts one lamp above each light switch', () => {
    expect(LIGHT_LAMPS).toHaveLength(LIGHT_SWITCH_COUNT);
    LIGHT_SWITCHES.forEach((lightSwitch, i) => {
      expect(lightSwitch.x).toBe(LIGHT_LAMPS[i].x);
      expect(lightSwitch.y).toBeGreaterThan(LIGHT_LAMPS[i].y);
    });
  });
});
