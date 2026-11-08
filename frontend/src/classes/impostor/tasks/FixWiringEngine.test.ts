// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import FixWiringEngine from './FixWiringEngine';
import { WIRE_COLOURS, WireColour } from './SwitchboardPanelLayout';

describe('FixWiringEngine', () => {
  // Right jacks, top to bottom: green, red, blue, yellow (the order drawn in the art's preview).
  const fixedOrder = (): WireColour[] => ['green', 'red', 'blue', 'yellow'];

  it('keeps the left colours fixed and the right colours a mix of the same four', () => {
    const engine = new FixWiringEngine();
    expect(engine.leftColours).toEqual(WIRE_COLOURS);
    expect([...engine.rightColours].sort()).toEqual([...WIRE_COLOURS].sort());
  });

  it('accepts a wire dropped on the jack of its own colour', () => {
    const engine = new FixWiringEngine(fixedOrder);
    expect(engine.connect(0, 1)).toBe(true); // red into the red jack
    expect(engine.isConnected(0)).toBe(true);
  });

  it('refuses a wire dropped on a jack of another colour', () => {
    const engine = new FixWiringEngine(fixedOrder);
    expect(engine.connect(0, 0)).toBe(false); // red into the green jack
    expect(engine.isConnected(0)).toBe(false);
  });

  it('refuses a wire that is already plugged in, and jacks that do not exist', () => {
    const engine = new FixWiringEngine(fixedOrder);
    engine.connect(0, 1);
    expect(engine.connect(0, 1)).toBe(false);
    expect(engine.connect(7, 1)).toBe(false);
    expect(engine.connect(1, 9)).toBe(false);
  });

  it('is complete only when all four wires are in', () => {
    const engine = new FixWiringEngine(fixedOrder);
    engine.connect(0, 1);
    engine.connect(1, 3);
    engine.connect(2, 2);
    expect(engine.isComplete()).toBe(false);
    engine.connect(3, 0);
    expect(engine.isComplete()).toBe(true);
  });

  it('unplugs everything and orders the right colours again on reset', () => {
    let calls = 0;
    const engine = new FixWiringEngine(() => {
      calls += 1;
      return fixedOrder();
    });
    engine.connect(0, 1);
    engine.reset();
    expect(engine.isConnected(0)).toBe(false);
    expect(engine.isComplete()).toBe(false);
    expect(calls).toBe(2);
  });
});
