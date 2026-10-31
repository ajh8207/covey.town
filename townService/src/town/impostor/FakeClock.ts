// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import Clock, { TimerHandle } from './Clock';

/** A callback waiting for its time */
interface ScheduledCallback {
  dueAtMs: number;
  callback: () => void;
}

/**
 * A clock that only moves when a test calls {@link FakeClock.advance}. For tests only.
 */
export default class FakeClock implements Clock {
  private _nowMs: number;

  private _nextHandle = 1;

  private readonly _scheduled = new Map<number, ScheduledCallback>();

  /**
   * @param startMs the time the clock reads before it is first advanced
   */
  constructor(startMs = 0) {
    this._nowMs = startMs;
  }

  /** How many callbacks are waiting to run */
  get pendingCount(): number {
    return this._scheduled.size;
  }

  public setTimeout(callback: () => void, delayMs: number): TimerHandle {
    const handle = this._nextHandle;
    this._nextHandle += 1;
    this._scheduled.set(handle, { dueAtMs: this._nowMs + delayMs, callback });
    return handle;
  }

  public clearTimeout(handle: TimerHandle): void {
    this._scheduled.delete(handle as number);
  }

  public now(): number {
    return this._nowMs;
  }

  /**
   * Moves time forward and runs every callback that falls due, oldest first. A callback that
   * schedules another one inside the window sees it run too.
   *
   * @param ms how far to move time forward
   */
  public advance(ms: number): void {
    const targetMs = this._nowMs + ms;
    for (;;) {
      let nextHandle: number | undefined;
      let nextDueMs = Infinity;
      for (const [handle, { dueAtMs }] of this._scheduled) {
        if (dueAtMs <= targetMs && dueAtMs < nextDueMs) {
          nextHandle = handle;
          nextDueMs = dueAtMs;
        }
      }
      if (nextHandle === undefined) {
        break;
      }
      const due = this._scheduled.get(nextHandle);
      this._scheduled.delete(nextHandle);
      this._nowMs = nextDueMs;
      due?.callback();
    }
    this._nowMs = targetMs;
  }
}
