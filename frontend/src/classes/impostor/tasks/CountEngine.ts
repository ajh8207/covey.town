// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { TaskEngine } from './TaskEngine';

/**
 * Handles the logic for tasks that are done after enough of something (Clear Asteroids: hits;
 * Clean O2 Filter: leaves removed; Chart Course: waypoints reached in order).
 */
export default class CountEngine implements TaskEngine {
  private readonly _goal: number;

  private _count = 0;

  /**
   * @param goal how many are needed
   */
  constructor(goal: number) {
    this._goal = goal;
  }

  /** How many so far. */
  get count(): number {
    return this._count;
  }

  /** How many are needed. */
  get goal(): number {
    return this._goal;
  }

  /** Counts one more (not past the goal). */
  add(): void {
    this._count = Math.min(this._goal, this._count + 1);
  }

  /** Whether the goal is reached. */
  isComplete(): boolean {
    return this._count >= this._goal;
  }

  /** Back to zero. */
  reset(): void {
    this._count = 0;
  }
}
