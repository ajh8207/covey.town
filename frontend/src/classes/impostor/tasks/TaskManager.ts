import { TaskEngine } from './TaskEngine';

/**
 * Describes a task that can be assigned from a pool.
 */
export interface TaskDefinition {
  /** Unique identifier for the task type, e.g. 'wiring'. */
  id: string;

  /** Creates a fresh engine for this task. */
  create(): TaskEngine;
}

/** Returns a number in [0, 1). Injectable so assignment is deterministic in tests. */
export type RandomSource = () => number;

/**
 * Manages the task engines assigned to a player.
 */
export default class TaskManager {
  private _tasks: Map<string, TaskEngine> = new Map();

  /**
   * Registers a task engine.
   *
   * @param taskId Unique identifier for the task (no leading/trailing whitespace)
   * @param engine Task engine to register
   */
  registerTask(taskId: string, engine: TaskEngine): void {
    this._validateNewId(taskId);
    this._tasks.set(taskId, engine);
  }

  /**
   * Randomly assigns tasks from a pool to this player.
   *
   * Tasks already registered are never picked again, so a player never gets
   * duplicates. Validation happens before anything is registered, so a failed
   * call leaves the manager unchanged.
   *
   * @param pool Task definitions to choose from
   * @param count Number of tasks to assign
   * @param random Random source in [0, 1); defaults to Math.random
   * @returns The IDs of the newly assigned tasks, in assignment order
   */
  assignTasks(
    pool: readonly TaskDefinition[],
    count: number,
    random: RandomSource = Math.random,
  ): string[] {
    if (!Number.isInteger(count) || count < 0) {
      throw new Error('Task count must be a non-negative integer');
    }

    const seen = new Set<string>();
    pool.forEach(definition => {
      if (seen.has(definition.id)) {
        throw new Error(`Task pool contains duplicate ID ${definition.id}`);
      }
      seen.add(definition.id);
      this._validateNewId(definition.id, true);
    });

    const candidates = pool.filter(definition => !this._tasks.has(definition.id));

    if (count > candidates.length) {
      throw new Error(`Cannot assign ${count} tasks: only ${candidates.length} available`);
    }

    // Partial Fisher-Yates shuffle: only the first `count` slots are needed.
    for (let i = 0; i < count; i += 1) {
      const randomValue = random();

      if (!Number.isFinite(randomValue) || randomValue < 0 || randomValue >= 1) {
        throw new Error('Random generator must return a value in [0, 1)');
      }

      const offset = Math.floor(randomValue * (candidates.length - i));
      const j = i + offset;

      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }

    const chosen = candidates.slice(0, count);
    const assignments = chosen.map(definition => ({
      id: definition.id,
      engine: definition.create(),
    }));

    assignments.forEach(({ id, engine }) => this._tasks.set(id, engine));
    return chosen.map(definition => definition.id);
  }

  /**
   * Gets a registered task engine.
   */
  getTask(taskId: string): TaskEngine | undefined {
    return this._tasks.get(taskId);
  }

  /**
   * Checks whether a task is registered.
   */
  hasTask(taskId: string): boolean {
    return this._tasks.has(taskId);
  }

  /**
   * Checks whether a registered task is complete.
   */
  isTaskComplete(taskId: string): boolean {
    const task = this._tasks.get(taskId);
    return task?.isComplete() ?? false;
  }

  /**
   * Resets a registered task.
   */
  resetTask(taskId: string): void {
    const task = this._tasks.get(taskId);

    if (!task) {
      throw new Error(`Task ${taskId} is not registered`);
    }

    task.reset();
  }

  /**
   * Resets every registered task.
   */
  resetAllTasks(): void {
    this._tasks.forEach(task => task.reset());
  }

  /**
   * Removes a registered task.
   */
  removeTask(taskId: string): boolean {
    return this._tasks.delete(taskId);
  }

  /**
   * Removes all registered tasks.
   */
  clear(): void {
    this._tasks.clear();
  }

  /**
   * Returns all registered task IDs, in registration order.
   */
  get taskIds(): string[] {
    return Array.from(this._tasks.keys());
  }

  /**
   * Returns the number of registered tasks.
   */
  get taskCount(): number {
    return this._tasks.size;
  }

  /**
   * Returns the number of registered tasks that are complete.
   */
  get completedCount(): number {
    let completed = 0;
    this._tasks.forEach(task => {
      if (task.isComplete()) {
        completed += 1;
      }
    });
    return completed;
  }

  /**
   * Task bar progress in [0, 1].
   *
   * A manager with no tasks reports 0, so the bar never divides by zero.
   * Note that areAllTasksComplete() is still vacuously true when empty, so
   * callers deciding whether to show or win on the bar should check taskCount.
   */
  get progress(): number {
    if (this._tasks.size === 0) {
      return 0;
    }
    return this.completedCount / this._tasks.size;
  }

  /**
   * Checks whether all registered tasks are complete.
   */
  areAllTasksComplete(): boolean {
    for (const task of this._tasks.values()) {
      if (!task.isComplete()) {
        return false;
      }
    }
    return true;
  }

  /**
   * Validates a task ID, ensuring it is not empty, has no surrounding
   * whitespace, and is not already registered unless explicitly ignored.
   *
   * @param taskId The task ID to validate.
   * @param ignoreRegistered Whether to skip the duplicate registration check.
   */
  private _validateNewId(taskId: string, ignoreRegistered = false): void {
    if (!taskId.trim()) {
      throw new Error('Task ID cannot be empty');
    }

    if (taskId !== taskId.trim()) {
      throw new Error('Task ID cannot have leading or trailing whitespace');
    }

    if (!ignoreRegistered && this._tasks.has(taskId)) {
      throw new Error(`Task ${taskId} is already registered`);
    }
  }
}
