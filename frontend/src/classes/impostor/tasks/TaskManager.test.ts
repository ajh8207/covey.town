import TaskManager, { TaskAssignment, TaskDefinition } from './TaskManager';
import { TaskEngine } from './TaskEngine';

/** Creates a mock task engine. */
function makeEngine(complete = false): jest.Mocked<TaskEngine> {
  return {
    isComplete: jest.fn().mockReturnValue(complete),
    reset: jest.fn(),
  };
}

/** Creates a pool of task definitions with mock factories. */
function makePool(ids: string[]): {
  pool: TaskDefinition[];
  create: jest.Mock[];
} {
  const create = ids.map(() => jest.fn(() => makeEngine()));
  const pool = ids.map((id, index) => ({
    id,
    create: create[index],
  }));

  return { pool, create };
}

/** Creates a logical task assignment. */
function makeAssignment(id: string, stationIds: string[]): TaskAssignment {
  return { id, stationIds };
}

describe('TaskManager', () => {
  let manager: TaskManager;

  beforeEach(() => {
    manager = new TaskManager();
  });

  describe('task registration', () => {
    it('registers and retrieves a task', () => {
      const engine = makeEngine();

      manager.registerTask('wiring', engine);

      expect(manager.hasTask('wiring')).toBe(true);
      expect(manager.getTask('wiring')).toBe(engine);
      expect(manager.taskCount).toBe(1);
    });

    it('returns undefined for an unregistered task', () => {
      expect(manager.getTask('unknown')).toBeUndefined();
      expect(manager.hasTask('unknown')).toBe(false);
    });

    it('rejects duplicate task IDs', () => {
      manager.registerTask('wiring', makeEngine());

      expect(() => manager.registerTask('wiring', makeEngine())).toThrow('already registered');
    });

    it('rejects empty task IDs', () => {
      expect(() => manager.registerTask('', makeEngine())).toThrow('cannot be empty');
    });

    it('rejects task IDs with surrounding whitespace', () => {
      expect(() => manager.registerTask(' wiring ', makeEngine())).toThrow('whitespace');
    });

    it('returns task IDs in registration order', () => {
      manager.registerTask('wiring', makeEngine());
      manager.registerTask('download', makeEngine());
      manager.registerTask('fuel', makeEngine());

      expect(manager.taskIds).toEqual(['wiring', 'download', 'fuel']);
    });

    it('removes a registered task', () => {
      manager.registerTask('wiring', makeEngine());

      expect(manager.removeTask('wiring')).toBe(true);
      expect(manager.hasTask('wiring')).toBe(false);
      expect(manager.taskCount).toBe(0);
    });

    it('returns false when removing an unknown task', () => {
      expect(manager.removeTask('unknown')).toBe(false);
    });
  });

  describe('task completion and reset', () => {
    it('checks whether a registered task is complete', () => {
      const engine = makeEngine(true);
      manager.registerTask('wiring', engine);

      expect(manager.isTaskComplete('wiring')).toBe(true);
      expect(engine.isComplete).toHaveBeenCalled();
    });

    it('returns false for an unregistered task', () => {
      expect(manager.isTaskComplete('unknown')).toBe(false);
    });

    it('resets an individual task', () => {
      const engine = makeEngine();
      manager.registerTask('wiring', engine);

      manager.resetTask('wiring');

      expect(engine.reset).toHaveBeenCalledTimes(1);
    });

    it('throws when resetting an unregistered task', () => {
      expect(() => manager.resetTask('unknown')).toThrow('not registered');
    });

    it('resets every registered task', () => {
      const wiring = makeEngine();
      const download = makeEngine();
      const fuel = makeEngine();

      manager.registerTask('wiring', wiring);
      manager.registerTask('download', download);
      manager.registerTask('fuel', fuel);

      manager.resetAllTasks();

      expect(wiring.reset).toHaveBeenCalledTimes(1);
      expect(download.reset).toHaveBeenCalledTimes(1);
      expect(fuel.reset).toHaveBeenCalledTimes(1);
    });

    it('counts completed registered tasks', () => {
      manager.registerTask('wiring', makeEngine(true));
      manager.registerTask('download', makeEngine(false));
      manager.registerTask('fuel', makeEngine(true));

      expect(manager.completedCount).toBe(2);
    });

    it('calculates registered task progress', () => {
      manager.registerTask('wiring', makeEngine(true));
      manager.registerTask('download', makeEngine(false));

      expect(manager.progress).toBe(0.5);
    });

    it('returns zero progress when no tasks are registered', () => {
      expect(manager.progress).toBe(0);
    });

    it('checks whether all registered tasks are complete', () => {
      manager.registerTask('wiring', makeEngine(true));
      manager.registerTask('download', makeEngine(true));

      expect(manager.areAllTasksComplete()).toBe(true);
    });

    it('returns false when at least one task is incomplete', () => {
      manager.registerTask('wiring', makeEngine(true));
      manager.registerTask('download', makeEngine(false));

      expect(manager.areAllTasksComplete()).toBe(false);
    });
  });

  describe('random task assignment', () => {
    it('assigns the requested number of tasks', () => {
      const { pool } = makePool(['wiring', 'download', 'fuel']);

      const assigned = manager.assignTasks(pool, 2, () => 0);

      expect(assigned).toHaveLength(2);
      expect(manager.taskCount).toBe(2);
    });

    it('does not assign duplicate tasks', () => {
      const { pool } = makePool(['wiring', 'download', 'fuel']);

      const assigned = manager.assignTasks(pool, 3, () => 0);

      expect(new Set(assigned).size).toBe(3);
    });

    it('uses the injected random source to select tasks', () => {
      const { pool } = makePool(['wiring', 'download', 'fuel']);

      const assigned = manager.assignTasks(pool, 1, () => 0.99);

      expect(assigned).toEqual(['fuel']);
    });

    it('creates engines only for selected tasks', () => {
      const { pool, create } = makePool(['wiring', 'download', 'fuel']);

      manager.assignTasks(pool, 1, () => 0);

      expect(create[0]).toHaveBeenCalledTimes(1);
      expect(create[1]).not.toHaveBeenCalled();
      expect(create[2]).not.toHaveBeenCalled();
    });

    it('registers the created task engines', () => {
      const { pool } = makePool(['wiring', 'download']);

      manager.assignTasks(pool, 2, () => 0);

      expect(manager.hasTask('wiring')).toBe(true);
      expect(manager.hasTask('download')).toBe(true);
    });

    it('does not assign tasks that are already registered', () => {
      const existing = makeEngine();
      manager.registerTask('wiring', existing);

      const { pool } = makePool(['wiring', 'download']);

      const assigned = manager.assignTasks(pool, 1, () => 0);

      expect(assigned).toEqual(['download']);
      expect(manager.getTask('wiring')).toBe(existing);
    });

    it('allows assigning zero tasks', () => {
      const { pool, create } = makePool(['wiring', 'download']);

      expect(manager.assignTasks(pool, 0)).toEqual([]);
      expect(manager.taskCount).toBe(0);
      create.forEach(factory => expect(factory).not.toHaveBeenCalled());
    });

    it('rejects negative task counts', () => {
      const { pool } = makePool(['wiring']);

      expect(() => manager.assignTasks(pool, -1)).toThrow();
    });

    it('rejects non-integer task counts', () => {
      const { pool } = makePool(['wiring']);

      expect(() => manager.assignTasks(pool, 1.5)).toThrow();
    });

    it('rejects counts larger than the available pool', () => {
      const { pool } = makePool(['wiring']);

      expect(() => manager.assignTasks(pool, 2)).toThrow('available');
    });

    it('rejects duplicate IDs in the task pool', () => {
      const { pool } = makePool(['wiring', 'wiring']);

      expect(() => manager.assignTasks(pool, 1)).toThrow('duplicate ID');
    });

    it('rejects invalid task IDs in the pool', () => {
      const { pool } = makePool(['']);

      expect(() => manager.assignTasks(pool, 1)).toThrow();
    });

    it('rejects random values outside the valid range', () => {
      const { pool } = makePool(['wiring']);

      expect(() => manager.assignTasks(pool, 1, () => 1)).toThrow();
      expect(() => manager.assignTasks(pool, 1, () => -0.1)).toThrow();
    });

    it('does not register tasks if a factory throws', () => {
      const first = makeEngine();
      const { pool } = makePool(['wiring', 'download']);

      pool[0].create = jest.fn(() => first);
      pool[1].create = jest.fn(() => {
        throw new Error('Factory failed');
      });

      expect(() => manager.assignTasks(pool, 2, () => 0)).toThrow('Factory failed');

      expect(manager.taskCount).toBe(0);
    });
  });

  describe('individual player assignments', () => {
    const pool = [
      makeAssignment('wiring', ['FixWiring1', 'FixWiring2']),
      makeAssignment('download', ['DownloadData']),
      makeAssignment('fuel', ['FuelEngine']),
      makeAssignment('shields', ['PrimeShields']),
    ];

    it('assigns the requested number of tasks to a player', () => {
      const assigned = manager.assignPlayerTasks('player1', pool, 2, () => 0);

      expect(assigned).toHaveLength(2);
      expect(manager.getPlayerTaskCount('player1')).toBe(2);
    });

    it('returns the assigned tasks with their station IDs', () => {
      manager.assignPlayerTasks('player1', pool, 1, () => 0);

      expect(manager.getPlayerAssignments('player1')).toEqual([
        {
          id: 'wiring',
          stationIds: ['FixWiring1', 'FixWiring2'],
        },
      ]);
    });

    it('assigns tasks independently to different players', () => {
      manager.assignPlayerTasks('player1', pool, 1, () => 0);
      manager.assignPlayerTasks('player2', pool, 1, () => 0.99);

      expect(manager.getPlayerAssignments('player1')[0].id).toBe('wiring');
      expect(manager.getPlayerAssignments('player2')[0].id).toBe('shields');
    });

    it('returns an empty list for a player without assignments', () => {
      expect(manager.getPlayerAssignments('unknown')).toEqual([]);
      expect(manager.getPlayerTaskCount('unknown')).toBe(0);
      expect(manager.getPlayerProgress('unknown')).toBe(0);
    });

    it('replaces existing assignments when assigning again', () => {
      manager.assignPlayerTasks('player1', pool, 1, () => 0);

      manager.assignPlayerTasks('player1', pool, 1, () => 0.99);

      expect(manager.getPlayerAssignments('player1')[0].id).toBe('shields');
      expect(manager.getPlayerTaskCount('player1')).toBe(1);
    });

    it('rejects an empty player ID', () => {
      expect(() => manager.assignPlayerTasks(' ', pool, 1)).toThrow('Player ID cannot be empty');
    });

    it('rejects negative task counts', () => {
      expect(() => manager.assignPlayerTasks('player1', pool, -1)).toThrow();
    });

    it('rejects non-integer task counts', () => {
      expect(() => manager.assignPlayerTasks('player1', pool, 1.5)).toThrow();
    });

    it('rejects counts larger than the assignment pool', () => {
      expect(() => manager.assignPlayerTasks('player1', pool, 5)).toThrow('Not enough tasks');
    });

    it('rejects duplicate logical task IDs', () => {
      const duplicate = [
        makeAssignment('wiring', ['FixWiring1']),
        makeAssignment('wiring', ['FixWiring2']),
      ];

      expect(() => manager.assignPlayerTasks('player1', duplicate, 1)).toThrow('duplicate task ID');
    });

    it('rejects tasks without stations', () => {
      const invalid = [makeAssignment('wiring', [])];

      expect(() => manager.assignPlayerTasks('player1', invalid, 1)).toThrow('no stations');
    });

    it('rejects duplicate station IDs', () => {
      const invalid = [
        makeAssignment('wiring', ['FixWiring1']),
        makeAssignment('download', ['FixWiring1']),
      ];

      expect(() => manager.assignPlayerTasks('player1', invalid, 1)).toThrow(
        'duplicate station ID',
      );
    });

    it('rejects empty station IDs', () => {
      const invalid = [makeAssignment('wiring', [''])];

      expect(() => manager.assignPlayerTasks('player1', invalid, 1)).toThrow(
        'Invalid or duplicate station ID',
      );
    });

    it('rejects empty logical task IDs', () => {
      const invalid = [makeAssignment(' ', ['FixWiring1'])];

      expect(() => manager.assignPlayerTasks('player1', invalid, 1)).toThrow(
        'Invalid or duplicate task ID',
      );
    });

    it('rejects invalid random values', () => {
      expect(() => manager.assignPlayerTasks('player1', pool, 1, () => 1)).toThrow('Random source');
    });

    it('does not replace existing assignments when validation fails', () => {
      manager.assignPlayerTasks('player1', pool, 1, () => 0);

      expect(() => manager.assignPlayerTasks('player1', pool, 5)).toThrow();

      expect(manager.getPlayerAssignments('player1')[0].id).toBe('wiring');
    });
  });

  describe('station completion', () => {
    beforeEach(() => {
      manager.assignPlayerTasks(
        'player1',
        [
          makeAssignment('wiring', ['FixWiring1', 'FixWiring2']),
          makeAssignment('download', ['DownloadData']),
        ],
        2,
        () => 0,
      );
    });

    it('checks whether a station is assigned to a player', () => {
      expect(manager.isStationAssigned('player1', 'FixWiring1')).toBe(true);
      expect(manager.isStationAssigned('player1', 'UnknownStation')).toBe(false);
    });

    it('returns false for stations belonging to another player', () => {
      expect(manager.isStationAssigned('player2', 'FixWiring1')).toBe(false);
    });

    it('marks an assigned station as complete', () => {
      expect(manager.markStationComplete('player1', 'DownloadData')).toBe(true);
    });

    it('does not mark an unassigned station as complete', () => {
      expect(manager.markStationComplete('player1', 'UnknownStation')).toBe(false);
    });

    it('does not mark a station for an unknown player', () => {
      expect(manager.markStationComplete('unknown', 'FixWiring1')).toBe(false);
    });

    it('requires every station in a multi-station task to be completed', () => {
      manager.markStationComplete('player1', 'FixWiring1');

      expect(manager.isPlayerTaskComplete('player1', 'wiring')).toBe(false);

      manager.markStationComplete('player1', 'FixWiring2');

      expect(manager.isPlayerTaskComplete('player1', 'wiring')).toBe(true);
    });

    it('completes a single-station task after its station is completed', () => {
      manager.markStationComplete('player1', 'DownloadData');

      expect(manager.isPlayerTaskComplete('player1', 'download')).toBe(true);
    });

    it('returns false for an unassigned logical task', () => {
      expect(manager.isPlayerTaskComplete('player1', 'fuel')).toBe(false);
    });

    it('does not count a station twice', () => {
      manager.markStationComplete('player1', 'DownloadData');
      manager.markStationComplete('player1', 'DownloadData');

      expect(manager.getPlayerCompletedCount('player1')).toBe(1);
    });

    it('tracks the number of completed tasks for a player', () => {
      manager.markStationComplete('player1', 'DownloadData');

      expect(manager.getPlayerCompletedCount('player1')).toBe(1);
    });

    it('calculates individual player progress', () => {
      manager.markStationComplete('player1', 'DownloadData');

      expect(manager.getPlayerProgress('player1')).toBe(0.5);
    });
  });

  describe('shared task-bar progress', () => {
    const pool = [
      makeAssignment('wiring', ['FixWiring1', 'FixWiring2']),
      makeAssignment('download', ['DownloadData']),
      makeAssignment('fuel', ['FuelEngine']),
    ];

    it('starts at zero when no players have assignments', () => {
      expect(manager.getOverallProgress()).toEqual({
        completed: 0,
        total: 0,
        percentage: 0,
      });
    });

    it('combines assignments from all players', () => {
      manager.assignPlayerTasks('player1', pool, 2, () => 0);
      manager.assignPlayerTasks('player2', pool, 1, () => 0.99);

      expect(manager.getOverallProgress()).toEqual({
        completed: 0,
        total: 3,
        percentage: 0,
      });
    });

    it('updates overall progress when any player completes a task', () => {
      manager.assignPlayerTasks('player1', pool, 1, () => 0);
      manager.assignPlayerTasks('player2', pool, 1, () => 0.99);

      manager.markStationComplete('player1', 'FixWiring1');
      manager.markStationComplete('player1', 'FixWiring2');

      expect(manager.getOverallProgress()).toEqual({
        completed: 1,
        total: 2,
        percentage: 50,
      });
    });

    it('does not count a multi-station task until every station is complete', () => {
      manager.assignPlayerTasks('player1', pool, 1, () => 0);

      manager.markStationComplete('player1', 'FixWiring1');

      expect(manager.getOverallProgress()).toEqual({
        completed: 0,
        total: 1,
        percentage: 0,
      });
    });

    it('keeps individual progress separate while sharing overall progress', () => {
      manager.assignPlayerTasks('player1', pool, 1, () => 0);
      manager.assignPlayerTasks('player2', pool, 1, () => 0.99);

      manager.markStationComplete('player1', 'FixWiring1');
      manager.markStationComplete('player1', 'FixWiring2');

      expect(manager.getPlayerProgress('player1')).toBe(1);
      expect(manager.getPlayerProgress('player2')).toBe(0);
      expect(manager.getOverallProgress()).toEqual({
        completed: 1,
        total: 2,
        percentage: 50,
      });
    });

    it('reaches 100 percent when all players finish their tasks', () => {
      manager.assignPlayerTasks('player1', pool, 1, () => 0);
      manager.assignPlayerTasks('player2', pool, 1, () => 0.99);

      manager.markStationComplete('player1', 'FixWiring1');
      manager.markStationComplete('player1', 'FixWiring2');
      manager.markStationComplete('player2', 'FuelEngine');

      expect(manager.getOverallProgress()).toEqual({
        completed: 2,
        total: 2,
        percentage: 100,
      });
    });
  });

  describe('player assignment cleanup', () => {
    const pool = [
      makeAssignment('wiring', ['FixWiring1', 'FixWiring2']),
      makeAssignment('download', ['DownloadData']),
    ];

    it('clears assignments for one player', () => {
      manager.assignPlayerTasks('player1', pool, 1, () => 0);

      manager.clearPlayerAssignments('player1');

      expect(manager.getPlayerAssignments('player1')).toEqual([]);
      expect(manager.getPlayerTaskCount('player1')).toBe(0);
      expect(manager.getPlayerProgress('player1')).toBe(0);
    });

    it('does not affect other players when clearing one player', () => {
      manager.assignPlayerTasks('player1', pool, 1, () => 0);
      manager.assignPlayerTasks('player2', pool, 1, () => 0);

      manager.markStationComplete('player2', 'FixWiring1');
      manager.markStationComplete('player2', 'FixWiring2');

      manager.clearPlayerAssignments('player1');

      expect(manager.getPlayerTaskCount('player2')).toBe(1);
      expect(manager.getPlayerProgress('player2')).toBe(1);
      expect(manager.getOverallProgress()).toEqual({
        completed: 1,
        total: 1,
        percentage: 100,
      });
    });

    it('clears assignments for all players', () => {
      manager.assignPlayerTasks('player1', pool, 1, () => 0);
      manager.assignPlayerTasks('player2', pool, 1, () => 0.99);

      manager.clearAllPlayerAssignments();

      expect(manager.getPlayerTaskCount('player1')).toBe(0);
      expect(manager.getPlayerTaskCount('player2')).toBe(0);
      expect(manager.getOverallProgress()).toEqual({
        completed: 0,
        total: 0,
        percentage: 0,
      });
    });
  });

  describe('match reset', () => {
    it('clears all player assignments and registered engines', () => {
      const engine = makeEngine();

      manager.registerTask('wiring', engine);
      manager.assignPlayerTasks('player1', [makeAssignment('wiring-task', ['FixWiring1'])], 1);

      manager.clear();

      expect(manager.taskCount).toBe(0);
      expect(manager.taskIds).toEqual([]);
      expect(manager.getTask('wiring')).toBeUndefined();
      expect(manager.getPlayerAssignments('player1')).toEqual([]);
      expect(manager.getOverallProgress()).toEqual({
        completed: 0,
        total: 0,
        percentage: 0,
      });
    });

    it('allows a fresh match to assign tasks after clearing', () => {
      const firstMatch = [makeAssignment('wiring', ['FixWiring1'])];

      manager.assignPlayerTasks('player1', firstMatch, 1);
      manager.markStationComplete('player1', 'FixWiring1');

      manager.clear();

      const secondMatch = [makeAssignment('download', ['DownloadData'])];

      manager.assignPlayerTasks('player2', secondMatch, 1);

      expect(manager.getPlayerAssignments('player1')).toEqual([]);
      expect(manager.getPlayerAssignments('player2')).toEqual([
        {
          id: 'download',
          stationIds: ['DownloadData'],
        },
      ]);
      expect(manager.getOverallProgress()).toEqual({
        completed: 0,
        total: 1,
        percentage: 0,
      });
    });
  });
});
