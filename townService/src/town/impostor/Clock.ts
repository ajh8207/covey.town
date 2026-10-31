// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.

/** Identifies a scheduled callback, so it can be cancelled */
export type TimerHandle = unknown;

/**
 * The only way rule engines under `impostor/` schedule work, so tests can drive time by hand
 * instead of waiting (domain rule 6: inject the clock).
 */
export default interface Clock {
  /**
   * @param callback what to run once the delay has passed
   * @param delayMs how long to wait, in milliseconds
   * @returns a handle to pass to {@link Clock.clearTimeout}
   */
  setTimeout(callback: () => void, delayMs: number): TimerHandle;

  /**
   * Cancels a callback that has not run yet; does nothing if it already ran or was cancelled.
   *
   * @param handle what {@link Clock.setTimeout} returned
   */
  clearTimeout(handle: TimerHandle): void;

  /** @returns the current time in milliseconds (epoch milliseconds for the real clock) */
  now(): number;
}

/**
 * The real clock. Its timers never keep the Node process alive, so a pending acknowledgement
 * timeout cannot delay a shutdown.
 */
export const systemClock: Clock = {
  setTimeout(callback, delayMs) {
    const timer = setTimeout(callback, delayMs);
    timer.unref();
    return timer;
  },
  clearTimeout(handle) {
    clearTimeout(handle as ReturnType<typeof setTimeout>);
  },
  now() {
    return Date.now();
  },
};
