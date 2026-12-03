// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { SHIP_MOVEMENT_SPEED_PX_PER_S, TOWN_MOVEMENT_SPEED_PX_PER_S } from './MovementSpeeds';
import MovementValidator, {
  DISTANCE_SLACK_PX,
  MAX_BANKED_WALK_MS,
  SPEED_TOLERANCE_FACTOR,
} from './MovementValidator';

const SPEED = SHIP_MOVEMENT_SPEED_PX_PER_S;
const HEARTBEAT_MS = 100;
const startSpot = { x: 5000, y: 4000 };

describe('MovementValidator (DS-6)', () => {
  let validator: MovementValidator;

  /** Reports a position at a time and returns the verdict, for the ship speed */
  function report(x: number, y: number, atMs: number, speed = SPEED): boolean {
    return validator.check('alice', { x, y }, atMs, speed);
  }

  beforeEach(() => {
    validator = new MovementValidator();
    report(startSpot.x, startSpot.y, 0);
  });

  describe('The first position', () => {
    it('Is accepted wherever it is, and becomes the reference', () => {
      const fresh = new MovementValidator();
      expect(fresh.check('bob', { x: 9000, y: 7000 }, 5, SPEED)).toBe(true);
      expect(fresh.lastAcceptedOf('bob')).toEqual({ x: 9000, y: 7000 });
    });
    it('Is not known for a player never seen', () => {
      expect(validator.lastAcceptedOf('nobody')).toBeUndefined();
    });
    it('Is kept separately for each player', () => {
      validator.check('bob', { x: 100, y: 100 }, 0, SPEED);
      expect(report(startSpot.x + 3000, startSpot.y, 100)).toBe(false);
      expect(validator.check('bob', { x: 130, y: 100 }, 100, SPEED)).toBe(true);
      expect(validator.lastAcceptedOf('alice')).toEqual(startSpot);
    });
  });

  describe('Honest walking', () => {
    it('Accepts a full-speed walk, one heartbeat at a time, for a whole minute', () => {
      const stepPx = (SPEED * HEARTBEAT_MS) / 1000;
      for (let beat = 1; beat <= 600; beat += 1) {
        expect(report(startSpot.x + stepPx * beat, startSpot.y, beat * HEARTBEAT_MS)).toBe(true);
      }
    });
    it('Accepts a full-speed diagonal walk (the direction is normalized, not the axes)', () => {
      const axisStepPx = (SPEED * HEARTBEAT_MS) / 1000 / Math.SQRT2;
      for (let beat = 1; beat <= 600; beat += 1) {
        expect(
          report(
            startSpot.x + axisStepPx * beat,
            startSpot.y - axisStepPx * beat,
            beat * HEARTBEAT_MS,
          ),
        ).toBe(true);
      }
    });
    it('Accepts the town speed with the town limit', () => {
      const town = new MovementValidator();
      const stepPx = (TOWN_MOVEMENT_SPEED_PX_PER_S * HEARTBEAT_MS) / 1000;
      town.check('t', { x: 0, y: 0 }, 0, TOWN_MOVEMENT_SPEED_PX_PER_S);
      for (let beat = 1; beat <= 300; beat += 1) {
        expect(
          town.check(
            't',
            { x: stepPx * beat, y: 0 },
            beat * HEARTBEAT_MS,
            TOWN_MOVEMENT_SPEED_PX_PER_S,
          ),
        ).toBe(true);
      }
    });
    it('Accepts a walk whose receive times jitter by up to 80 ms either way', () => {
      // A fixed pseudo-random sequence, so the test never flakes
      let seed = 12345;
      const nextJitterMs = (): number => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        return (seed / 2147483648) * 160 - 80;
      };
      let previousArrivalMs = 0;
      for (let beat = 1; beat <= 1000; beat += 1) {
        // The client is at this spot at its own time; the move only arrives a little off it
        const arrivalMs = Math.max(previousArrivalMs, beat * HEARTBEAT_MS + nextJitterMs());
        previousArrivalMs = arrivalMs;
        expect(
          report(startSpot.x + (SPEED * HEARTBEAT_MS * beat) / 1000, startSpot.y, arrivalMs),
        ).toBe(true);
      }
    });
    it('Accepts two moves that arrive in the same millisecond', () => {
      const stepPx = (SPEED * HEARTBEAT_MS) / 1000;
      expect(report(startSpot.x + stepPx, startSpot.y, 100)).toBe(true);
      expect(report(startSpot.x + 2 * stepPx, startSpot.y, 100)).toBe(true);
      expect(report(startSpot.x + 3 * stepPx, startSpot.y, 100)).toBe(true);
    });
    it('Accepts the burst after a network stall of one second', () => {
      const stepPx = (SPEED * HEARTBEAT_MS) / 1000;
      // The client kept walking and sending for 1 s; nothing arrived, then all ten at once
      for (let beat = 1; beat <= 10; beat += 1) {
        expect(report(startSpot.x + stepPx * beat, startSpot.y, 1000)).toBe(true);
      }
    });
    it('Accepts a position that only changes the way the player faces, at any rate', () => {
      for (let i = 0; i < 1000; i += 1) {
        expect(report(startSpot.x, startSpot.y, 0)).toBe(true);
      }
    });
    it('Accepts a stop where the player is, then a walk on, after any pause', () => {
      expect(report(startSpot.x + 50, startSpot.y, 125)).toBe(true);
      expect(report(startSpot.x + 50, startSpot.y, 60000)).toBe(true);
      expect(report(startSpot.x + 90, startSpot.y, 60100)).toBe(true);
    });
    it('Allows a little rounding, once: the debt is paid back out of the time that passes', () => {
      const bankPx = (SPEED * MAX_BANKED_WALK_MS) / 1000;
      expect(report(startSpot.x + bankPx + DISTANCE_SLACK_PX - 1, startSpot.y, 0)).toBe(true);
      expect(report(startSpot.x + bankPx + DISTANCE_SLACK_PX - 1 + 5, startSpot.y, 0)).toBe(false);
    });
    it('Does not let moves of the rounding size repeat without time passing', () => {
      let accepted = 0;
      for (let i = 1; i <= 1000; i += 1) {
        if (report(startSpot.x + DISTANCE_SLACK_PX * i, startSpot.y, 0)) {
          accepted += 1;
        }
      }
      expect(accepted).toBeLessThan(50);
    });
  });

  describe('Cheating', () => {
    it('Rejects a teleport right away', () => {
      expect(report(startSpot.x + 3000, startSpot.y, 100)).toBe(false);
    });
    it('Rejects a teleport even after a long pause, once the bank is full', () => {
      expect(report(startSpot.x + 3000, startSpot.y, 3600000)).toBe(false);
    });
    it('Lets a player who stood still hop at most about one second of walking', () => {
      const bankPx = (SPEED * MAX_BANKED_WALK_MS) / 1000;
      expect(report(startSpot.x + bankPx - 20, startSpot.y, 60000)).toBe(true);
      expect(report(startSpot.x + bankPx * 3, startSpot.y, 120000)).toBe(false);
    });
    it('Rejects a walk at double speed once the bank runs out', () => {
      const stepPx = (SPEED * 2 * HEARTBEAT_MS) / 1000;
      let firstRejectedBeat = 0;
      for (let beat = 1; beat <= 100 && firstRejectedBeat === 0; beat += 1) {
        if (!report(startSpot.x + stepPx * beat, startSpot.y, beat * HEARTBEAT_MS)) {
          firstRejectedBeat = beat;
        }
      }
      // The bank (1 s of walking) is drained by the double speed in about a second and a half
      expect(firstRejectedBeat).toBeGreaterThan(0);
      expect(firstRejectedBeat).toBeLessThan(25);
    });
    it('Rejects a walk 40 percent too fast, which a steady cheat would use', () => {
      const stepPx = (SPEED * 1.4 * HEARTBEAT_MS) / 1000;
      let rejected = 0;
      for (let beat = 1; beat <= 100; beat += 1) {
        if (!report(startSpot.x + stepPx * beat, startSpot.y, beat * HEARTBEAT_MS)) {
          rejected += 1;
          break;
        }
      }
      expect(rejected).toBe(1);
    });
    it('Accepts a walk 20 percent too fast, within the tolerance, as long as it lasts', () => {
      const stepPx = (SPEED * (SPEED_TOLERANCE_FACTOR - 0.05) * HEARTBEAT_MS) / 1000;
      for (let beat = 1; beat <= 600; beat += 1) {
        expect(report(startSpot.x + stepPx * beat, startSpot.y, beat * HEARTBEAT_MS)).toBe(true);
      }
    });
    it('Does not grant the extra again on every move: small hops add up', () => {
      // 150 px every 100 ms is 1500 px/s. A flat allowance per move would accept all of them.
      let accepted = 0;
      for (let beat = 1; beat <= 100; beat += 1) {
        if (report(startSpot.x + 150 * beat, startSpot.y, beat * HEARTBEAT_MS)) {
          accepted += 1;
        }
      }
      expect(accepted).toBeLessThan(10);
    });
    it('Rejects a move to a position that is not a finite number', () => {
      expect(report(Number.NaN, startSpot.y, 100)).toBe(false);
      expect(report(startSpot.x, Number.POSITIVE_INFINITY, 100)).toBe(false);
      expect(report(Number.NEGATIVE_INFINITY, startSpot.y, 100)).toBe(false);
      expect(report(undefined as unknown as number, startSpot.y, 100)).toBe(false);
      expect(report('5000' as unknown as number, startSpot.y, 100)).toBe(false);
    });
    it('Rejects a non-finite first position, so it never becomes the reference', () => {
      const fresh = new MovementValidator();
      expect(fresh.check('bob', { x: Number.NaN, y: 0 }, 0, SPEED)).toBe(false);
      expect(fresh.lastAcceptedOf('bob')).toBeUndefined();
    });
  });

  describe('A rejected move', () => {
    it('Changes nothing: the reference stays the last accepted position', () => {
      expect(report(startSpot.x + 3000, startSpot.y, 100)).toBe(false);
      expect(validator.lastAcceptedOf('alice')).toEqual(startSpot);
    });
    it('Leaves the next honest move judged from the old reference', () => {
      expect(report(startSpot.x + 3000, startSpot.y, 100)).toBe(false);
      expect(report(startSpot.x + 40, startSpot.y, 200)).toBe(true);
    });
    it('Lets the time since the last accepted move keep filling the bank', () => {
      expect(report(startSpot.x + 3000, startSpot.y, 100)).toBe(false);
      expect(report(startSpot.x + 3000, startSpot.y, 10000)).toBe(false);
      expect(report(startSpot.x + 300, startSpot.y, 10100)).toBe(true);
    });
    it('Does not let a repeated refusal refill the bank', () => {
      // Drain the bank with one big legal hop, then try the same 300 px hop 3 times in a row
      expect(report(startSpot.x + 380, startSpot.y, 0)).toBe(true);
      for (let attempt = 1; attempt <= 3; attempt += 1) {
        expect(report(startSpot.x + 380 + 300, startSpot.y, 10 * attempt)).toBe(false);
      }
    });
  });

  describe('rebase', () => {
    it('Makes the forced position the reference, judging nothing', () => {
      validator.rebase('alice', { x: 1000, y: 1000 }, 500);
      expect(validator.lastAcceptedOf('alice')).toEqual({ x: 1000, y: 1000 });
      expect(report(1040, 1000, 600)).toBe(true);
    });
    it('Makes a move from the old place a jump', () => {
      validator.rebase('alice', { x: 1000, y: 1000 }, 500);
      expect(report(startSpot.x + 40, startSpot.y, 600)).toBe(false);
    });
    it('Gives a full bank, so a legal walk after a teleport is never refused', () => {
      expect(report(startSpot.x + 390, startSpot.y, 0)).toBe(true);
      validator.rebase('alice', { x: 100, y: 100 }, 0);
      expect(report(100 + 390, 100, 0)).toBe(true);
    });
  });

  describe('forget', () => {
    it('Accepts the next position as it is, for a player who changed coordinates', () => {
      validator.forget('alice');
      expect(validator.lastAcceptedOf('alice')).toBeUndefined();
      expect(report(50, 60, 100)).toBe(true);
      expect(validator.lastAcceptedOf('alice')).toEqual({ x: 50, y: 60 });
    });
    it('Does nothing for a player never seen', () => {
      expect(() => validator.forget('nobody')).not.toThrow();
    });
  });

  describe('Time', () => {
    it('Never earns walking from a clock that went backwards', () => {
      expect(report(startSpot.x + 390, startSpot.y, 1000)).toBe(true);
      expect(report(startSpot.x + 390 + 300, startSpot.y, 500)).toBe(false);
    });
  });
});
