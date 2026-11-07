import TaskManager, { TaskDefinition } from './TaskManager';
import { TaskEngine } from './TaskEngine';

/** Creates a mock task engine whose isComplete() returns the given value. */
function makeEngine(complete = false): jest.Mocked<TaskEngine> {
  return {
    isComplete: jest.fn().mockReturnValue(complete),
    reset: jest.fn(),
  };
}

/** Creates a pool of task definitions with the given IDs, plus the jest mocks for their create(). */
function makePool(ids: string[]): { pool: TaskDefinition[]; create: jest.Mock[] } {
  const create = ids.map(() => jest.fn(() => makeEngine()));
  const pool = ids.map((id, i) => ({ id, create: create[i] }));
  return { pool, create };
}

describe('TaskManager', () => {
  let manager: TaskManager;
  let mockEngine: jest.Mocked<TaskEngine>;

  beforeEach(() => {
    manager = new TaskManager();
    mockEngine = makeEngine();
  });

  describe('registry', () => {
    test('registers a task', () => {
      manager.registerTask('wiring', mockEngine);

      expect(manager.hasTask('wiring')).toBe(true);
      expect(manager.taskCount).toBe(1);
    });

    test('retrieves a registered task', () => {
      manager.registerTask('wiring', mockEngine);

      expect(manager.getTask('wiring')).toBe(mockEngine);
    });

    test('returns undefined for an unregistered task', () => {
      expect(manager.getTask('unknown')).toBeUndefined();
    });

    test('rejects duplicate task IDs', () => {
      manager.registerTask('wiring', mockEngine);

      expect(() => manager.registerTask('wiring', mockEngine)).toThrow(
        'Task wiring is already registered',
      );
    });

    test('rejects empty task IDs', () => {
      expect(() => manager.registerTask('', mockEngine)).toThrow('Task ID cannot be empty');
      expect(() => manager.registerTask('   ', mockEngine)).toThrow('Task ID cannot be empty');
    });

    test('rejects IDs with surrounding whitespace', () => {
      expect(() => manager.registerTask(' wiring', mockEngine)).toThrow(
        'Task ID cannot have leading or trailing whitespace',
      );
      expect(() => manager.registerTask('wiring ', mockEngine)).toThrow(
        'Task ID cannot have leading or trailing whitespace',
      );
      expect(manager.taskCount).toBe(0);
    });

    test('removes a registered task', () => {
      manager.registerTask('wiring', mockEngine);

      expect(manager.removeTask('wiring')).toBe(true);
      expect(manager.hasTask('wiring')).toBe(false);
      expect(manager.taskCount).toBe(0);
    });

    test('returns false when removing an unknown task', () => {
      expect(manager.removeTask('unknown')).toBe(false);
    });

    test('returns all registered task IDs in registration order', () => {
      manager.registerTask('wiring', mockEngine);
      manager.registerTask('manifolds', makeEngine());

      expect(manager.taskIds).toEqual(['wiring', 'manifolds']);
    });

    test('keeps remaining ID order after a removal', () => {
      manager.registerTask('a', makeEngine());
      manager.registerTask('b', makeEngine());
      manager.registerTask('c', makeEngine());

      manager.removeTask('b');

      expect(manager.taskIds).toEqual(['a', 'c']);
    });

    test('clears all tasks', () => {
      manager.registerTask('a', makeEngine());
      manager.registerTask('b', makeEngine());

      manager.clear();

      expect(manager.taskCount).toBe(0);
      expect(manager.taskIds).toEqual([]);
    });
  });

  describe('completion and reset', () => {
    test('checks whether a task is complete', () => {
      manager.registerTask('wiring', mockEngine);

      mockEngine.isComplete.mockReturnValue(true);

      expect(manager.isTaskComplete('wiring')).toBe(true);
    });

    test('returns false for an unregistered task completion check', () => {
      expect(manager.isTaskComplete('unknown')).toBe(false);
    });

    test('resets a registered task', () => {
      manager.registerTask('wiring', mockEngine);

      manager.resetTask('wiring');

      expect(mockEngine.reset).toHaveBeenCalledTimes(1);
    });

    test('throws when resetting an unregistered task', () => {
      expect(() => manager.resetTask('unknown')).toThrow('Task unknown is not registered');
    });

    test('resets all tasks', () => {
      const other = makeEngine();
      manager.registerTask('wiring', mockEngine);
      manager.registerTask('manifolds', other);

      manager.resetAllTasks();

      expect(mockEngine.reset).toHaveBeenCalledTimes(1);
      expect(other.reset).toHaveBeenCalledTimes(1);
    });

    test('resetAllTasks is a no-op when empty', () => {
      expect(() => manager.resetAllTasks()).not.toThrow();
    });

    test('checks whether all tasks are complete', () => {
      manager.registerTask('wiring', mockEngine);

      mockEngine.isComplete.mockReturnValue(true);

      expect(manager.areAllTasksComplete()).toBe(true);
    });

    test('returns false if at least one task is incomplete', () => {
      manager.registerTask('wiring', makeEngine(true));
      manager.registerTask('manifolds', makeEngine(false));

      expect(manager.areAllTasksComplete()).toBe(false);
    });

    test('considers an empty task manager complete', () => {
      expect(manager.areAllTasksComplete()).toBe(true);
    });
  });

  describe('task bar progress', () => {
    test('reports zero progress with no tasks', () => {
      expect(manager.completedCount).toBe(0);
      expect(manager.progress).toBe(0);
    });

    test('reports zero progress when nothing is complete', () => {
      manager.registerTask('a', makeEngine(false));
      manager.registerTask('b', makeEngine(false));

      expect(manager.completedCount).toBe(0);
      expect(manager.progress).toBe(0);
    });

    test('reports partial progress', () => {
      manager.registerTask('a', makeEngine(true));
      manager.registerTask('b', makeEngine(false));
      manager.registerTask('c', makeEngine(false));
      manager.registerTask('d', makeEngine(true));

      expect(manager.completedCount).toBe(2);
      expect(manager.progress).toBe(0.5);
    });

    test('reports full progress when everything is complete', () => {
      manager.registerTask('a', makeEngine(true));
      manager.registerTask('b', makeEngine(true));

      expect(manager.progress).toBe(1);
    });

    test('tracks live engine state', () => {
      manager.registerTask('wiring', mockEngine);
      expect(manager.progress).toBe(0);

      mockEngine.isComplete.mockReturnValue(true);
      expect(manager.progress).toBe(1);
    });

    test('drops back after a task is removed', () => {
      manager.registerTask('a', makeEngine(true));
      manager.registerTask('b', makeEngine(false));

      manager.removeTask('a');

      expect(manager.progress).toBe(0);
    });
  });

  describe('assignTasks', () => {
    test('assigns the requested number of tasks', () => {
      const { pool } = makePool(['a', 'b', 'c', 'd']);

      const assigned = manager.assignTasks(pool, 2);

      expect(assigned).toHaveLength(2);
      expect(manager.taskCount).toBe(2);
      assigned.forEach(id => expect(manager.hasTask(id)).toBe(true));
    });

    test('never assigns duplicates', () => {
      const { pool } = makePool(['a', 'b', 'c', 'd']);

      const assigned = manager.assignTasks(pool, 4);

      expect(new Set(assigned).size).toBe(4);
    });

    test('is deterministic for a given random source (lowest values keep pool order)', () => {
      const { pool } = makePool(['a', 'b', 'c', 'd']);

      expect(manager.assignTasks(pool, 2, () => 0)).toEqual(['a', 'b']);
    });

    test('is deterministic for a given random source (highest values)', () => {
      const { pool } = makePool(['a', 'b', 'c', 'd']);
      const random = jest.fn().mockReturnValueOnce(0.99).mockReturnValueOnce(0.99);

      expect(manager.assignTasks(pool, 2, random)).toEqual(['d', 'a']);
    });

    test('rejects a random source outside [0, 1)', () => {
      const { pool, create } = makePool(['a', 'b']);

      [1, -0.1, NaN, Infinity].forEach(value => {
        expect(() => manager.assignTasks(pool, 1, () => value)).toThrow(
          'Random generator must return a value in [0, 1)',
        );
      });

      expect(manager.taskCount).toBe(0);
      create.forEach(fn => expect(fn).not.toHaveBeenCalled());
    });

    test('only creates engines for the chosen tasks', () => {
      const { pool, create } = makePool(['a', 'b', 'c']);

      manager.assignTasks(pool, 1, () => 0);

      expect(create[0]).toHaveBeenCalledTimes(1);
      expect(create[1]).not.toHaveBeenCalled();
      expect(create[2]).not.toHaveBeenCalled();
    });

    test('registers the engine returned by create()', () => {
      const engine = makeEngine();
      const pool: TaskDefinition[] = [{ id: 'wiring', create: () => engine }];

      manager.assignTasks(pool, 1);

      expect(manager.getTask('wiring')).toBe(engine);
    });

    test('assigning zero tasks does nothing', () => {
      const { pool } = makePool(['a']);

      expect(manager.assignTasks(pool, 0)).toEqual([]);
      expect(manager.taskCount).toBe(0);
    });

    test('skips tasks that are already registered', () => {
      manager.registerTask('a', makeEngine());
      const { pool } = makePool(['a', 'b', 'c']);

      const assigned = manager.assignTasks(pool, 2, () => 0);

      expect(assigned).toEqual(['b', 'c']);
      expect(manager.taskCount).toBe(3);
    });

    test('rejects a count larger than the available tasks', () => {
      manager.registerTask('a', makeEngine());
      const { pool } = makePool(['a', 'b']);

      expect(() => manager.assignTasks(pool, 2)).toThrow('Cannot assign 2 tasks: only 1 available');
    });

    test('rejects invalid counts', () => {
      const { pool } = makePool(['a', 'b']);

      expect(() => manager.assignTasks(pool, -1)).toThrow(
        'Task count must be a non-negative integer',
      );
      expect(() => manager.assignTasks(pool, 1.5)).toThrow(
        'Task count must be a non-negative integer',
      );
      expect(() => manager.assignTasks(pool, NaN)).toThrow(
        'Task count must be a non-negative integer',
      );
    });

    test('rejects duplicate IDs in the pool', () => {
      const { pool } = makePool(['a', 'a']);

      expect(() => manager.assignTasks(pool, 1)).toThrow('Task pool contains duplicate ID a');
    });

    test('rejects invalid IDs in the pool without registering anything', () => {
      const { pool } = makePool(['a', ' b']);

      expect(() => manager.assignTasks(pool, 2)).toThrow(
        'Task ID cannot have leading or trailing whitespace',
      );
      expect(manager.taskCount).toBe(0);
    });

    test('leaves the manager unchanged when assignment fails', () => {
      const { pool, create } = makePool(['a', 'b']);

      expect(() => manager.assignTasks(pool, 3)).toThrow();

      expect(manager.taskCount).toBe(0);
      create.forEach(fn => expect(fn).not.toHaveBeenCalled());
    });

    test('assigned tasks feed the task bar', () => {
      const engines: Record<string, jest.Mocked<TaskEngine>> = {
        a: makeEngine(),
        b: makeEngine(),
      };
      const pool: TaskDefinition[] = [
        { id: 'a', create: () => engines.a },
        { id: 'b', create: () => engines.b },
      ];

      manager.assignTasks(pool, 2);
      expect(manager.progress).toBe(0);

      engines.a.isComplete.mockReturnValue(true);
      expect(manager.progress).toBe(0.5);
    });
    test('registers nothing if an engine factory throws', () => {
      const pool: TaskDefinition[] = [
        { id: 'a', create: () => makeEngine() },
        {
          id: 'b',
          create: () => {
            throw new Error('boom');
          },
        },
      ];

      expect(() => manager.assignTasks(pool, 2, () => 0)).toThrow('boom');
      expect(manager.taskCount).toBe(0);
    });
  });
});
