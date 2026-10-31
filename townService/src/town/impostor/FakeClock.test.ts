// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import FakeClock from './FakeClock';

describe('FakeClock', () => {
  let clock: FakeClock;

  beforeEach(() => {
    clock = new FakeClock();
  });

  it('Runs nothing until time is advanced', () => {
    const callback = jest.fn();
    clock.setTimeout(callback, 100);
    expect(callback).not.toHaveBeenCalled();
    expect(clock.pendingCount).toBe(1);
  });
  it('Runs a callback exactly when its delay has passed, and only once', () => {
    const callback = jest.fn();
    clock.setTimeout(callback, 100);
    clock.advance(99);
    expect(callback).not.toHaveBeenCalled();
    clock.advance(1);
    expect(callback).toHaveBeenCalledTimes(1);
    clock.advance(1000);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(clock.pendingCount).toBe(0);
  });
  it('Runs callbacks oldest first', () => {
    const order: string[] = [];
    clock.setTimeout(() => order.push('late'), 300);
    clock.setTimeout(() => order.push('early'), 100);
    clock.setTimeout(() => order.push('middle'), 200);
    clock.advance(500);
    expect(order).toEqual(['early', 'middle', 'late']);
  });
  it('Does not run a cancelled callback', () => {
    const callback = jest.fn();
    const handle = clock.setTimeout(callback, 100);
    clock.clearTimeout(handle);
    clock.advance(200);
    expect(callback).not.toHaveBeenCalled();
    expect(clock.pendingCount).toBe(0);
  });
  it('Measures a delay from the moment it was scheduled', () => {
    const callback = jest.fn();
    clock.advance(1000);
    clock.setTimeout(callback, 100);
    clock.advance(99);
    expect(callback).not.toHaveBeenCalled();
    clock.advance(1);
    expect(callback).toHaveBeenCalledTimes(1);
  });
  it('Runs a callback scheduled by another callback when it falls inside the window', () => {
    const inner = jest.fn();
    clock.setTimeout(() => clock.setTimeout(inner, 50), 100);
    clock.advance(150);
    expect(inner).toHaveBeenCalledTimes(1);
  });
  it('Reads 0 until advanced, then the total time advanced', () => {
    expect(clock.now()).toBe(0);
    clock.advance(250);
    clock.advance(30);
    expect(clock.now()).toBe(280);
  });
  it('Starts at the time it was given', () => {
    const late = new FakeClock(5000);
    expect(late.now()).toBe(5000);
    late.advance(10);
    expect(late.now()).toBe(5010);
  });
  it('Reads the due time inside a callback, and the target time afterwards', () => {
    let seenInside = -1;
    clock.setTimeout(() => {
      seenInside = clock.now();
    }, 100);
    clock.advance(300);
    expect(seenInside).toBe(100);
    expect(clock.now()).toBe(300);
  });
  it('Ignores cancelling a handle that already ran', () => {
    const handle = clock.setTimeout(jest.fn(), 10);
    clock.advance(10);
    expect(() => clock.clearTimeout(handle)).not.toThrow();
  });
});
