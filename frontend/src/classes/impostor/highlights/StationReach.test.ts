// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import {
  assignedPowerRoom,
  distanceToStation,
  EDGE_RANGE,
  INTERACTION_RANGE,
  KEEP_MARGIN,
  stationInReach,
  stationsToDo,
  usableStations,
} from './StationReach';

describe('StationReach', () => {
  const playable = [
    { name: 'UnlockManifolds', completed: false },
    { name: 'FixWiring1', completed: true },
  ];

  describe('usableStations', () => {
    it('gives a crewmate every station it can open that is not finished yet', () => {
      expect([...usableStations('Crewmate', playable)]).toEqual(['UnlockManifolds']);
    });

    it('lets players use stations in the lobby, before roles are given out', () => {
      expect([...usableStations(undefined, playable)]).toEqual(['UnlockManifolds']);
    });

    it('keeps a station that is not ready (an upload before any download) from being used', () => {
      const uploadFirst = [
        { name: 'DownloadData1', completed: false },
        { name: 'DownloadData3', completed: false, ready: false },
      ];
      expect([...usableStations('Crewmate', uploadFirst)]).toEqual(['DownloadData1']);
      const afterDownload = [
        { name: 'DownloadData1', completed: true },
        { name: 'DownloadData3', completed: false, ready: true },
      ];
      expect([...usableStations('Crewmate', afterDownload)]).toEqual(['DownloadData3']);
    });

    it('never gives an impostor a task station, so their tasks never glow', () => {
      expect(usableStations('Impostor', playable).size).toBe(0);
    });

    it('in a match, gives only the stations this player is allowed', () => {
      const open = [
        { name: 'UnlockManifolds', completed: false },
        { name: 'SwipeCard', completed: false },
      ];
      expect([...usableStations('Crewmate', open, new Set(['SwipeCard']))]).toEqual(['SwipeCard']);
    });
  });

  describe('stationsToDo', () => {
    const wiring = {
      taskID: 'Wiring',
      name: 'Wiring',
      completed: false,
      stationIds: ['FixWiring1', 'FixWiring4', 'FixWiring6'],
      completedStations: ['FixWiring1'],
      requiredCount: 3,
    };
    const swipe = {
      taskID: 'SwipeCard',
      name: 'SwipeCard',
      completed: true,
      stationIds: ['SwipeCard'],
      completedStations: ['SwipeCard'],
      requiredCount: 1,
    };
    const fuel = {
      taskID: 'Fuel',
      name: 'Fuel',
      completed: false,
      stationIds: ['Fuel', 'FuelEngine', 'FuelLowerEngine'],
      completedStations: [],
      requiredCount: 3,
    };

    it('opens only the next station of a task, in the order the server takes them', () => {
      expect([...stationsToDo([wiring, swipe])]).toEqual(['FixWiring4']);
      expect([...stationsToDo([fuel])]).toEqual(['Fuel']);
    });

    it('opens both engines at once once Fuel reaches its last stage', () => {
      const fuelled = { ...fuel, completedStations: ['Fuel'] };
      expect([...stationsToDo([fuelled])]).toEqual(['FuelEngine', 'FuelLowerEngine']);
      const oneEngine = { ...fuel, completedStations: ['Fuel', 'FuelLowerEngine'] };
      expect([...stationsToDo([oneEngine])]).toEqual(['FuelEngine']);
    });

    it('lists nothing for tasks with no stations, or no tasks', () => {
      const empty = { ...swipe, completed: false, stationIds: [], completedStations: [] };
      expect(stationsToDo([empty]).size).toBe(0);
      expect(stationsToDo([]).size).toBe(0);
    });
  });

  describe('assignedPowerRoom', () => {
    it('reads the room from the outlet the server picked', () => {
      const divert = {
        taskID: 'task-me-1',
        name: 'Divert Power',
        completed: false,
        stationIds: ['DivertPower', 'AcceptPowerShields'],
        completedStations: [],
        requiredCount: 2,
      };
      expect(assignedPowerRoom([divert])).toBe('Shields');
    });

    it('is undefined without a Divert Power task', () => {
      expect(assignedPowerRoom([])).toBeUndefined();
    });
  });

  describe('stationInReach', () => {
    const stations = [
      { name: 'UnlockManifolds', x: 1000, y: 1000 },
      { name: 'FixWiring1', x: 1100, y: 1000 },
      { name: 'StartReactor', x: 1050, y: 1000 },
    ];
    const usable = new Set(['UnlockManifolds', 'FixWiring1']);

    it('finds a usable station within range', () => {
      expect(stationInReach({ x: 1000, y: 1100 }, stations, usable)?.name).toBe('UnlockManifolds');
    });

    it('includes a station exactly at the edge of the range', () => {
      const atEdge = { x: 1000, y: 1000 + INTERACTION_RANGE };
      expect(stationInReach(atEdge, stations, new Set(['UnlockManifolds']))?.name).toBe(
        'UnlockManifolds',
      );
    });

    it('finds nothing when the player is out of range', () => {
      expect(stationInReach({ x: 1000, y: 1500 }, stations, usable)).toBeUndefined();
    });

    it('picks the nearest of several usable stations', () => {
      expect(stationInReach({ x: 1090, y: 1000 }, stations, usable)?.name).toBe('FixWiring1');
    });

    it('ignores a station the player may not use, even when it is the nearest', () => {
      expect(stationInReach({ x: 1050, y: 1000 }, stations, usable)?.name).not.toBe('StartReactor');
    });

    describe('with drawn consoles', () => {
      // A wall console drawn from (1000, 400) to (1100, 560); its map point is up in the wall.
      const wallConsole = {
        name: 'FixWiring1',
        x: 1050,
        y: 300,
        bounds: { x: 1000, y: 400, width: 100, height: 160 },
      };
      const fix = new Set(['FixWiring1']);

      it('measures to the nearest edge of the console, wherever along it the player stands', () => {
        const underLeftEnd = { x: 1005, y: 560 + EDGE_RANGE - 10 };
        const underRightEnd = { x: 1095, y: 560 + EDGE_RANGE - 10 };
        expect(stationInReach(underLeftEnd, [wallConsole], fix)?.name).toBe('FixWiring1');
        expect(stationInReach(underRightEnd, [wallConsole], fix)?.name).toBe('FixWiring1');
        expect(distanceToStation({ x: 1050, y: 450 }, wallConsole)).toBe(0);
      });

      it('finds a wall console even though its map point is far up in the wall', () => {
        const atWallFoot = { x: 1050, y: 620 };
        expect(
          Math.hypot(atWallFoot.x - wallConsole.x, atWallFoot.y - wallConsole.y),
        ).toBeGreaterThan(INTERACTION_RANGE);
        expect(stationInReach(atWallFoot, [wallConsole], fix)?.name).toBe('FixWiring1');
      });

      it('lets the closer of two consoles win', () => {
        const other = {
          name: 'DownloadData1',
          x: 1250,
          y: 300,
          bounds: { x: 1200, y: 400, width: 100, height: 160 },
        };
        const both = new Set(['FixWiring1', 'DownloadData1']);
        expect(stationInReach({ x: 1120, y: 600 }, [wallConsole, other], both)?.name).toBe(
          'FixWiring1',
        );
        expect(stationInReach({ x: 1185, y: 600 }, [wallConsole, other], both)?.name).toBe(
          'DownloadData1',
        );
      });

      it('keeps the current station a little longer, so the glow does not flicker', () => {
        const justOutside = { x: 1050, y: 560 + EDGE_RANGE + KEEP_MARGIN / 2 };
        expect(stationInReach(justOutside, [wallConsole], fix)).toBeUndefined();
        expect(
          stationInReach(justOutside, [wallConsole], fix, INTERACTION_RANGE, 'FixWiring1')?.name,
        ).toBe('FixWiring1');
      });
    });

    it('finds nothing when no station is usable', () => {
      expect(stationInReach({ x: 1000, y: 1000 }, stations, new Set())).toBeUndefined();
    });
  });
});
