// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import FakeClock from '../FakeClock';
import ForceMoveTracker, { FORCE_MOVE_ACK_TIMEOUT_MS } from './ForceMoveTracker';

describe('ForceMoveTracker', () => {
  let clock: FakeClock;
  let tracker: ForceMoveTracker;

  beforeEach(() => {
    clock = new FakeClock();
    tracker = new ForceMoveTracker(clock);
  });

  it('Waits 2 seconds for an acknowledgement', () => {
    expect(FORCE_MOVE_ACK_TIMEOUT_MS).toBe(2000);
  });
  it('Is not waiting for anyone at the start', () => {
    expect(tracker.isPending('alice')).toBe(false);
  });

  describe('issue', () => {
    it('Starts at 1 and counts up for each player on their own', () => {
      expect(tracker.issue('alice')).toBe(1);
      expect(tracker.issue('bob')).toBe(1);
      expect(tracker.issue('alice')).toBe(2);
      expect(tracker.issue('alice')).toBe(3);
      expect(tracker.issue('bob')).toBe(2);
    });
    it('Makes only that player pending', () => {
      tracker.issue('alice');
      expect(tracker.isPending('alice')).toBe(true);
      expect(tracker.isPending('bob')).toBe(false);
    });
    it('Keeps counting after an acknowledgement', () => {
      tracker.acknowledge('alice', tracker.issue('alice'));
      expect(tracker.issue('alice')).toBe(2);
    });
    it('Keeps counting after a timeout', () => {
      tracker.issue('alice');
      clock.advance(FORCE_MOVE_ACK_TIMEOUT_MS);
      expect(tracker.issue('alice')).toBe(2);
    });
  });

  describe('acknowledge', () => {
    it('Releases the player when the awaited number comes back', () => {
      const seq = tracker.issue('alice');
      expect(tracker.acknowledge('alice', seq)).toBe(true);
      expect(tracker.isPending('alice')).toBe(false);
    });
    it('Cancels the timeout once released', () => {
      tracker.acknowledge('alice', tracker.issue('alice'));
      expect(clock.pendingCount).toBe(0);
    });
    it('Ignores a number that was never issued', () => {
      const seq = tracker.issue('alice');
      expect(tracker.acknowledge('alice', seq + 1)).toBe(false);
      expect(tracker.acknowledge('alice', 0)).toBe(false);
      expect(tracker.acknowledge('alice', -1)).toBe(false);
      expect(tracker.isPending('alice')).toBe(true);
    });
    it('Ignores a number that is not a number', () => {
      tracker.issue('alice');
      expect(tracker.acknowledge('alice', NaN)).toBe(false);
      expect(tracker.acknowledge('alice', '1' as unknown as number)).toBe(false);
      expect(tracker.isPending('alice')).toBe(true);
    });
    it('Ignores an acknowledgement when nothing is awaited', () => {
      expect(tracker.acknowledge('alice', 1)).toBe(false);
      expect(tracker.isPending('alice')).toBe(false);
    });
    it('Ignores an acknowledgement a second time', () => {
      const seq = tracker.issue('alice');
      tracker.acknowledge('alice', seq);
      expect(tracker.acknowledge('alice', seq)).toBe(false);
    });
    it('Does not let one player release another, even with the same number', () => {
      const seq = tracker.issue('alice');
      tracker.issue('bob');
      expect(tracker.acknowledge('bob', seq + 5)).toBe(false);
      expect(tracker.isPending('alice')).toBe(true);
      expect(tracker.isPending('bob')).toBe(true);
    });
    it('Does not extend the wait when the wrong number is sent', () => {
      const seq = tracker.issue('alice');
      clock.advance(1500);
      tracker.acknowledge('alice', seq + 1);
      clock.advance(500);
      expect(tracker.isPending('alice')).toBe(false);
    });
  });

  describe('timeout', () => {
    it('Keeps the player pending until the full 2 seconds have passed', () => {
      tracker.issue('alice');
      clock.advance(FORCE_MOVE_ACK_TIMEOUT_MS - 1);
      expect(tracker.isPending('alice')).toBe(true);
    });
    it('Releases the player after 2 seconds', () => {
      tracker.issue('alice');
      clock.advance(FORCE_MOVE_ACK_TIMEOUT_MS);
      expect(tracker.isPending('alice')).toBe(false);
    });
    it('Ignores the acknowledgement that arrives too late', () => {
      const seq = tracker.issue('alice');
      clock.advance(FORCE_MOVE_ACK_TIMEOUT_MS);
      expect(tracker.acknowledge('alice', seq)).toBe(false);
    });
    it('Times out each player on their own', () => {
      tracker.issue('alice');
      clock.advance(1000);
      tracker.issue('bob');
      clock.advance(1000);
      expect(tracker.isPending('alice')).toBe(false);
      expect(tracker.isPending('bob')).toBe(true);
      clock.advance(1000);
      expect(tracker.isPending('bob')).toBe(false);
    });
    it('Uses the timeout it was given', () => {
      const quick = new ForceMoveTracker(clock, 50);
      quick.issue('alice');
      clock.advance(49);
      expect(quick.isPending('alice')).toBe(true);
      clock.advance(1);
      expect(quick.isPending('alice')).toBe(false);
    });
  });

  describe('a second forced move while one is pending', () => {
    it('Gives a new, higher number', () => {
      const first = tracker.issue('alice');
      const second = tracker.issue('alice');
      expect(second).toBeGreaterThan(first);
    });
    it('Keeps the player pending when only the older number is acknowledged', () => {
      const first = tracker.issue('alice');
      tracker.issue('alice');
      expect(tracker.acknowledge('alice', first)).toBe(false);
      expect(tracker.isPending('alice')).toBe(true);
    });
    it('Releases the player when the newest number is acknowledged', () => {
      tracker.issue('alice');
      const second = tracker.issue('alice');
      expect(tracker.acknowledge('alice', second)).toBe(true);
      expect(tracker.isPending('alice')).toBe(false);
    });
    it('Starts the 2 seconds over', () => {
      tracker.issue('alice');
      clock.advance(1500);
      tracker.issue('alice');
      clock.advance(1500);
      expect(tracker.isPending('alice')).toBe(true);
      clock.advance(500);
      expect(tracker.isPending('alice')).toBe(false);
    });
    it('Leaves only one timeout running', () => {
      tracker.issue('alice');
      tracker.issue('alice');
      expect(clock.pendingCount).toBe(1);
    });
  });

  describe('forget (the player disconnected)', () => {
    it('Stops waiting and cancels the timeout', () => {
      tracker.issue('alice');
      tracker.forget('alice');
      expect(tracker.isPending('alice')).toBe(false);
      expect(clock.pendingCount).toBe(0);
    });
    it('Ignores a late acknowledgement', () => {
      const seq = tracker.issue('alice');
      tracker.forget('alice');
      expect(tracker.acknowledge('alice', seq)).toBe(false);
    });
    it('Does not touch other players', () => {
      tracker.issue('alice');
      tracker.issue('bob');
      tracker.forget('alice');
      expect(tracker.isPending('bob')).toBe(true);
      expect(clock.pendingCount).toBe(1);
    });
    it('Does nothing for a player who was never moved', () => {
      expect(() => tracker.forget('nobody')).not.toThrow();
    });
    it('Starts the numbers over for a returning ID', () => {
      tracker.issue('alice');
      tracker.forget('alice');
      expect(tracker.issue('alice')).toBe(1);
    });
  });
});
