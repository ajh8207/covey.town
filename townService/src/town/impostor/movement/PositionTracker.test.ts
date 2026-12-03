// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { Direction, PlayerLocation } from '../../../types/CoveyTownSocket';
import PositionTracker, { MAX_EXTRAPOLATION_MS } from './PositionTracker';

/** @returns a location at (100, 200) with the given rotation and moving flag */
function at(rotation: Direction, moving: boolean, x = 100, y = 200): PlayerLocation {
  return { x, y, rotation, moving };
}

describe('PositionTracker', () => {
  const speedPxPerS = 200; // pixels per second, so 100 ms walks 20 pixels
  let speedOf: jest.Mock<number, [string]>;
  let tracker: PositionTracker;

  beforeEach(() => {
    speedOf = jest.fn<number, [string]>(() => speedPxPerS);
    tracker = new PositionTracker(speedOf);
  });

  describe('estimate', () => {
    it('Is undefined for a player with no record', () => {
      expect(tracker.estimate('nobody', 1000)).toBeUndefined();
    });
    it('Is the last location, unchanged, for a player standing still', () => {
      tracker.record('p1', at('right', false), 1000);
      expect(tracker.estimate('p1', 1200)).toEqual(at('right', false));
      expect(speedOf).not.toHaveBeenCalled();
    });
    it.each<[Direction, number, number]>([
      ['front', 100, 220],
      ['back', 100, 180],
      ['left', 80, 200],
      ['right', 120, 200],
    ])('Walks a %s-facing player along its axis (100 ms at 200 px/s)', (rotation, x, y) => {
      tracker.record('p1', at(rotation, true), 1000);
      expect(tracker.estimate('p1', 1100)).toEqual({ x, y, rotation, moving: true });
    });
    it('Is the last location at the moment it was recorded', () => {
      tracker.record('p1', at('right', true), 1000);
      expect(tracker.estimate('p1', 1000)).toEqual(at('right', true));
    });
    it('Walks exactly the cap at 250 ms, and no further after that', () => {
      tracker.record('p1', at('right', true), 1000);
      const capPixels = (speedPxPerS * MAX_EXTRAPOLATION_MS) / 1000;
      expect(MAX_EXTRAPOLATION_MS).toBe(250);
      expect(tracker.estimate('p1', 1000 + MAX_EXTRAPOLATION_MS)?.x).toBe(100 + capPixels);
      expect(tracker.estimate('p1', 1000 + MAX_EXTRAPOLATION_MS + 1)?.x).toBe(100 + capPixels);
      expect(tracker.estimate('p1', 60000)?.x).toBe(100 + capPixels);
    });
    it('Is the last location when the time is earlier than the record (clock skew)', () => {
      tracker.record('p1', at('left', true), 1000);
      expect(tracker.estimate('p1', 900)).toEqual(at('left', true));
    });
    it('Uses the speed the resolver gives for that player, asked at estimate time', () => {
      tracker.record('fast', at('right', true), 0);
      tracker.record('slow', at('right', true), 0);
      speedOf.mockImplementation(id => (id === 'fast' ? 240 : 175));
      expect(tracker.estimate('fast', 100)?.x).toBe(124);
      expect(tracker.estimate('slow', 100)?.x).toBe(117.5);
      expect(speedOf).toHaveBeenCalledWith('fast');
      expect(speedOf).toHaveBeenCalledWith('slow');
    });
    it('Keeps the other fields of the location', () => {
      tracker.record('p1', { ...at('front', true), interactableID: 'area' }, 0);
      expect(tracker.estimate('p1', 50)).toEqual({
        x: 100,
        y: 210,
        rotation: 'front',
        moving: true,
        interactableID: 'area',
      });
    });
    it('Returns a new object each time, so a caller cannot change the record', () => {
      tracker.record('p1', at('right', false), 0);
      const first = tracker.estimate('p1', 10) as PlayerLocation;
      first.x = -1;
      expect(tracker.estimate('p1', 10)?.x).toBe(100);
    });
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    it.each(['foo', '__proto__', 'constructor', 'toString'])(
      'Does not walk (or throw) for an unknown rotation %p: it keeps the last position',
      rotation => {
        const odd = { x: 100, y: 200, rotation, moving: true } as unknown as PlayerLocation;
        tracker.record('p1', odd, 1000);
        expect(tracker.estimate('p1', 1100)).toEqual(odd);
      },
    );
  });

  describe('record', () => {
    it('Replaces the base: a new record starts the walk over from the new place and time', () => {
      tracker.record('p1', at('right', true), 0);
      tracker.record('p1', at('back', true, 500, 500), 1000);
      expect(tracker.estimate('p1', 1100)).toEqual(at('back', true, 500, 480));
    });
    it('Lets a forced, standing position replace a walk', () => {
      tracker.record('p1', at('right', true), 0);
      tracker.record('p1', at('right', false, 3111, 855), 100);
      expect(tracker.estimate('p1', 300)).toEqual(at('right', false, 3111, 855));
    });
    it('Copies the location, so changing the caller object later changes nothing', () => {
      const location = at('right', false);
      tracker.record('p1', location, 0);
      location.x = 9999;
      location.moving = true;
      expect(tracker.estimate('p1', 100)).toEqual(at('right', false));
    });
    it('Keeps players apart', () => {
      tracker.record('p1', at('right', true), 0);
      tracker.record('p2', at('left', false, 7, 8), 0);
      expect(tracker.estimate('p1', 100)?.x).toBe(120);
      expect(tracker.estimate('p2', 100)).toEqual(at('left', false, 7, 8));
    });
  });

  describe('forget', () => {
    it('Drops the player, so their estimate is undefined', () => {
      tracker.record('p1', at('right', true), 0);
      tracker.record('p2', at('right', true), 0);
      tracker.forget('p1');
      expect(tracker.estimate('p1', 10)).toBeUndefined();
      expect(tracker.lastRecorded('p1')).toBeUndefined();
      expect(tracker.estimate('p2', 10)).toBeDefined();
    });
    it('Ignores a player it never knew', () => {
      expect(() => tracker.forget('nobody')).not.toThrow();
    });
  });

  describe('lastRecorded', () => {
    it('Is undefined with no record, else the location and time as recorded', () => {
      expect(tracker.lastRecorded('p1')).toBeUndefined();
      tracker.record('p1', at('front', true), 42);
      expect(tracker.lastRecorded('p1')).toEqual({ location: at('front', true), atMs: 42 });
    });
    it('Returns a copy', () => {
      tracker.record('p1', at('front', true), 42);
      const copy = tracker.lastRecorded('p1');
      if (copy) {
        copy.location.x = -5;
      }
      expect(tracker.lastRecorded('p1')?.location.x).toBe(100);
    });
  });
});
