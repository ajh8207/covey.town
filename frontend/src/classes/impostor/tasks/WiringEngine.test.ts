import WiringEngine from './WiringEngine';

describe('WiringEngine', () => {
  let engine: WiringEngine;

  beforeEach(() => {
    engine = new WiringEngine();
  });

  test('starts with no connected wires', () => {
    expect(engine.progress).toBe(0);
    expect(engine.totalWires).toBe(4);
    expect(engine.isComplete()).toBe(false);
  });

  test('correctly connects matching wires', () => {
    expect(engine.connectWires('red', 'red')).toBe(true);
    expect(engine.progress).toBe(1);
  });

  test('rejects mismatched wires', () => {
    expect(engine.connectWires('red', 'blue')).toBe(false);
    expect(engine.progress).toBe(0);
  });

  test('does not count incorrect connections', () => {
    engine.connectWires('red', 'blue');
    engine.connectWires('green', 'yellow');

    expect(engine.progress).toBe(0);
  });

  test('does not allow connecting the same wire twice', () => {
    expect(engine.connectWires('red', 'red')).toBe(true);
    expect(engine.connectWires('red', 'red')).toBe(false);

    expect(engine.progress).toBe(1);
  });

  test('completes after all wires are connected', () => {
    engine.connectWires('red', 'red');
    engine.connectWires('blue', 'blue');
    engine.connectWires('yellow', 'yellow');
    engine.connectWires('green', 'green');

    expect(engine.isComplete()).toBe(true);
    expect(engine.progress).toBe(4);
  });

  test('does not accept connections after completion', () => {
    engine.connectWires('red', 'red');
    engine.connectWires('blue', 'blue');
    engine.connectWires('yellow', 'yellow');
    engine.connectWires('green', 'green');

    expect(engine.connectWires('red', 'red')).toBe(false);
    expect(engine.progress).toBe(4);
  });

  test('resets all connected wires', () => {
    engine.connectWires('red', 'red');
    engine.connectWires('blue', 'blue');

    engine.reset();

    expect(engine.progress).toBe(0);
    expect(engine.isComplete()).toBe(false);
    expect(engine.connectedWires).toEqual([]);
  });

  test('allows connections after resetting', () => {
    engine.connectWires('red', 'red');
    engine.reset();

    expect(engine.connectWires('red', 'red')).toBe(true);
  });

  test('returns connected wire colors', () => {
    engine.connectWires('red', 'red');
    engine.connectWires('blue', 'blue');

    expect(engine.connectedWires).toEqual(['red', 'blue']);
  });

  test('supports a custom set of wire colors', () => {
    const customEngine = new WiringEngine(['red', 'blue']);

    expect(customEngine.totalWires).toBe(2);
    expect(customEngine.connectWires('red', 'red')).toBe(true);
    expect(customEngine.connectWires('blue', 'blue')).toBe(true);
    expect(customEngine.isComplete()).toBe(true);
  });

  test('rejects duplicate colors in the constructor', () => {
    expect(() => new WiringEngine(['red', 'red'])).toThrow('Wire colors must be unique');
  });

  test('rejects an empty set of wire colors', () => {
    expect(() => new WiringEngine([])).toThrow('At least one wire is required');
  });
});
