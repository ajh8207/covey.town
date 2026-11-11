import TaskManager, { TaskDefinition } from './TaskManager';

describe('TaskManager', () => {
  let manager: TaskManager;

  beforeEach(() => {
    manager = new TaskManager();
  });

  /** Returns predictable random values for assignment tests. */
  function randomSequence(...values: number[]): () => number {
    let index = 0;
    return () => values[index++] ?? 0;
  }

  const wiringTask: TaskDefinition = {
    id: 'Wiring',
    stages: [
      {
        stationIds: [
          'FixWiring1',
          'FixWiring2',
          'FixWiring3',
          'FixWiring4',
          'FixWiring5',
          'FixWiring6',
        ],
        requiredCount: 3,
        ordered: true,
      },
    ],
  };

  const downloadTask: TaskDefinition = {
    id: 'Download',
    stages: [
      {
        stationIds: [
          'DownloadData1',
          'DownloadData2',
          'DownloadData4',
          'DownloadData5',
          'DownloadData6',
        ],
        requiredCount: 1,
      },
      {
        stationIds: ['DownloadData3'],
        requiredCount: 1,
      },
    ],
  };

  const fuelTask: TaskDefinition = {
    id: 'Fuel',
    stages: [
      { stationIds: ['Fuel'], requiredCount: 1 },
      {
        stationIds: ['FuelEngine', 'FuelLowerEngine'],
        requiredCount: 2,
      },
    ],
  };

  describe('assignPlayerTasks', () => {
    it('assigns the requested number of logical tasks', () => {
      const pool: TaskDefinition[] = [
        { id: 'SwipeCard', stages: [{ stationIds: ['SwipeCard'], requiredCount: 1 }] },
        { id: 'Asteroids', stages: [{ stationIds: ['ClearAsteroids'], requiredCount: 1 }] },
        { id: 'Reactor', stages: [{ stationIds: ['StartReactor'], requiredCount: 1 }] },
      ];

      manager.assignPlayerTasks('player1', pool, 2, () => 0);

      expect(manager.getPlayerAssignments('player1')).toHaveLength(2);
    });

    it('selects exactly three Wiring stations and preserves their original order', () => {
      manager.assignPlayerTasks('player1', [wiringTask], 1, randomSequence(0, 0.5, 0, 0));

      const assignment = manager.getPlayerAssignments('player1')[0];

      expect(assignment.stationIds).toEqual(['FixWiring2', 'FixWiring3', 'FixWiring4']);
      expect(assignment.stages[0].ordered).toBe(true);
      expect(assignment.stages[0].requiredCount).toBe(3);
    });

    it('selects one Download station followed by the upload station', () => {
      manager.assignPlayerTasks('player1', [downloadTask], 1, randomSequence(0, 0.4));

      const assignment = manager.getPlayerAssignments('player1')[0];

      expect(assignment.stages[0].stationIds).toEqual(['DownloadData4']);
      expect(assignment.stages[1].stationIds).toEqual(['DownloadData3']);
      expect(assignment.stationIds).toEqual(['DownloadData4', 'DownloadData3']);
    });

    it('assigns both Fuel engine stations after the fuel-can stage', () => {
      manager.assignPlayerTasks('player1', [fuelTask], 1, () => 0);

      const assignment = manager.getPlayerAssignments('player1')[0];

      expect(assignment.stages.map(stage => stage.stationIds)).toEqual([
        ['Fuel'],
        ['FuelEngine', 'FuelLowerEngine'],
      ]);
    });

    it('rejects an invalid task count', () => {
      expect(() => manager.assignPlayerTasks('', [wiringTask])).toThrow();
      expect(() => manager.assignPlayerTasks('player1', [wiringTask], -1)).toThrow();
      expect(() => manager.assignPlayerTasks('player1', [wiringTask], 2)).toThrow();
    });

    it('rejects duplicate task IDs', () => {
      const pool = [wiringTask, { ...wiringTask }];

      expect(() => manager.assignPlayerTasks('player1', pool, 1)).toThrow(
        'Invalid or duplicate task definition',
      );
    });

    it('rejects duplicate station IDs', () => {
      const pool: TaskDefinition[] = [
        { id: 'First', stages: [{ stationIds: ['SameStation'], requiredCount: 1 }] },
        { id: 'Second', stages: [{ stationIds: ['SameStation'], requiredCount: 1 }] },
      ];

      expect(() => manager.assignPlayerTasks('player1', pool, 1)).toThrow(
        'Invalid or duplicate station ID',
      );
    });

    it('rejects invalid stage definitions', () => {
      const invalidTask: TaskDefinition = {
        id: 'Invalid',
        stages: [{ stationIds: ['Station1'], requiredCount: 2 }],
      };

      expect(() => manager.assignPlayerTasks('player1', [invalidTask], 1)).toThrow(
        'Invalid task stage',
      );
    });

    it('rejects an invalid random source', () => {
      expect(() => manager.assignPlayerTasks('player1', [wiringTask], 1, () => 1)).toThrow(
        'Random source must return a number in [0, 1)',
      );
    });
  });

  describe('markStationComplete', () => {
    it('enforces Wiring station order', () => {
      manager.assignPlayerTasks('player1', [wiringTask], 1, () => 0);

      expect(manager.markStationComplete('player1', 'FixWiring2')).toBe(false);
      expect(manager.markStationComplete('player1', 'FixWiring1')).toBe(false);
      expect(manager.markStationComplete('player1', 'FixWiring2')).toBe(false);
      expect(manager.markStationComplete('player1', 'FixWiring3')).toBe(true);
    });

    it('requires Download before upload', () => {
      manager.assignPlayerTasks('player1', [downloadTask], 1, () => 0);

      const assignment = manager.getPlayerAssignments('player1')[0];
      const downloadStation = assignment.stages[0].stationIds[0];

      expect(manager.markStationComplete('player1', 'DownloadData3')).toBe(false);
      expect(manager.markStationComplete('player1', downloadStation)).toBe(false);
      expect(manager.markStationComplete('player1', 'DownloadData3')).toBe(true);
    });

    it('requires the Fuel can before either engine station', () => {
      manager.assignPlayerTasks('player1', [fuelTask], 1, () => 0);

      expect(manager.markStationComplete('player1', 'FuelEngine')).toBe(false);
      expect(manager.markStationComplete('player1', 'Fuel')).toBe(false);
      expect(manager.markStationComplete('player1', 'FuelLowerEngine')).toBe(false);
      expect(manager.markStationComplete('player1', 'FuelEngine')).toBe(true);
    });

    it('allows stations within an unordered stage to be completed in either order', () => {
      manager.assignPlayerTasks('player1', [fuelTask], 1, () => 0);

      manager.markStationComplete('player1', 'Fuel');
      expect(manager.markStationComplete('player1', 'FuelLowerEngine')).toBe(false);
      expect(manager.markStationComplete('player1', 'FuelEngine')).toBe(true);
    });

    it('rejects unassigned stations and duplicate completions', () => {
      manager.assignPlayerTasks('player1', [wiringTask], 1, () => 0);

      expect(manager.markStationComplete('player1', 'NotAssigned')).toBe(false);
      expect(manager.markStationComplete('player1', 'FixWiring1')).toBe(false);
      expect(manager.markStationComplete('player1', 'FixWiring1')).toBe(false);
    });

    it('returns false for a player without assignments', () => {
      expect(manager.markStationComplete('unknown', 'Station1')).toBe(false);
    });
  });

  describe('markTaskComplete', () => {
    it('marks all selected stations in a task complete', () => {
      manager.assignPlayerTasks('player1', [wiringTask], 1, () => 0);

      expect(manager.markTaskComplete('player1', 'Wiring')).toBe(true);
      expect(manager.markTaskComplete('player1', 'Wiring')).toBe(false);
    });

    it('returns false for an unknown task', () => {
      expect(manager.markTaskComplete('player1', 'Unknown')).toBe(false);
    });
  });

  describe('queries and progress', () => {
    it('reports assigned stations', () => {
      manager.assignPlayerTasks('player1', [wiringTask], 1, () => 0);

      expect(manager.isStationAssigned('player1', 'FixWiring1')).toBe(true);
      expect(manager.isStationAssigned('player1', 'NotAssigned')).toBe(false);
    });

    it('returns assigned tasks with station IDs and completion status', () => {
      manager.assignPlayerTasks('player1', [wiringTask], 1, () => 0);

      expect(manager.getPlayerTasks('player1')).toEqual([
        {
          taskID: 'Wiring',
          name: 'Wiring',
          completed: false,
          stationIds: ['FixWiring1', 'FixWiring2', 'FixWiring3'],
          completedStations: [],
          requiredCount: 3,
        },
      ]);
    });
    it('reports partial station completion progress', () => {
      manager.assignPlayerTasks('player1', [wiringTask], 1, () => 0);

      manager.markStationComplete('player1', 'FixWiring1');

      expect(manager.getPlayerTasks('player1')[0]).toMatchObject({
        completed: false,
        completedStations: ['FixWiring1'],
        requiredCount: 3,
      });
    });

    it('calculates overall logical task progress', () => {
      manager.assignPlayerTasks('player1', [wiringTask, fuelTask], 2, () => 0);

      expect(manager.getOverallProgress()).toEqual({
        completed: 0,
        total: 2,
        percentage: 0,
      });

      manager.markTaskComplete('player1', 'Wiring');

      expect(manager.getOverallProgress()).toEqual({
        completed: 1,
        total: 2,
        percentage: 50,
      });
    });

    it('removes a player and their progress', () => {
      manager.assignPlayerTasks('player1', [wiringTask], 1, () => 0);
      manager.removePlayer('player1');

      expect(manager.getPlayerAssignments('player1')).toEqual([]);
      expect(manager.getOverallProgress().total).toBe(0);
    });

    it('resets all assignments and progress', () => {
      manager.assignPlayerTasks('player1', [wiringTask], 1, () => 0);
      manager.assignPlayerTasks('player2', [fuelTask], 1, () => 0);

      manager.reset();

      expect(manager.getPlayerAssignments('player1')).toEqual([]);
      expect(manager.getPlayerAssignments('player2')).toEqual([]);
      expect(manager.getOverallProgress().total).toBe(0);
    });
  });
});
