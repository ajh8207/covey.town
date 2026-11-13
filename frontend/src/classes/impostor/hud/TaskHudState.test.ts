// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { ImpostorTask } from '../../../types/CoveyTownSocket';
import { taskBarShare, taskLines, taskTitle } from './TaskHudState';

const rooms: Record<string, string> = {
  FixWiring1: 'ELECTRICAL',
  FixWiring4: 'ADMIN',
  FixWiring6: 'NAVIGATION',
  SwipeCard: 'ADMIN',
};
const roomOf = (station: string) => rooms[station];

describe('taskLines', () => {
  const wiring: ImpostorTask = {
    taskID: 'task-me-1',
    name: 'Fix Wiring',
    completed: false,
    stationIds: ['FixWiring1', 'FixWiring4', 'FixWiring6'],
    completedStations: [],
    requiredCount: 3,
  };

  it('Names the room of the next station and counts the steps of a long task', () => {
    expect(taskLines([wiring], roomOf)).toEqual([
      { text: 'ELECTRICAL: Fix Wiring (0/3)', done: false },
    ]);
    const halfway = { ...wiring, completedStations: ['FixWiring1'] };
    expect(taskLines([halfway], roomOf)[0].text).toBe('ADMIN: Fix Wiring (1/3)');
  });
  it('Shows a one-station task without a count, and a finished task as done and full', () => {
    const swipe = {
      taskID: 'task-me-2',
      name: 'Swipe Card',
      completed: true,
      stationIds: ['SwipeCard'],
      completedStations: ['SwipeCard'],
      requiredCount: 1,
    };
    const done = { ...wiring, completed: true, completedStations: wiring.stationIds };
    expect(taskLines([swipe, done], roomOf)).toEqual([
      { text: 'ADMIN: Swipe Card', done: true },
      { text: 'NAVIGATION: Fix Wiring (3/3)', done: true },
    ]);
  });
  it('Leaves the room out when it is not known, and keeps the order tasks were given in', () => {
    const plain = {
      taskID: 'task-me-3',
      name: 'Mystery',
      completed: false,
      stationIds: [],
      completedStations: [],
      requiredCount: 0,
    };
    expect(taskLines([plain, wiring], roomOf).map(line => line.text)).toEqual([
      'Mystery',
      'ELECTRICAL: Fix Wiring (0/3)',
    ]);
  });
});

describe('taskTitle', () => {
  it('Gives the server task IDs readable names', () => {
    expect(taskTitle('O2Filter')).toBe('Clean O2 Filter');
    expect(taskTitle('Wiring')).toBe('Fix Wiring');
    expect(taskTitle('AlignEngines')).toBe('Align Engine Output');
  });
  it('Spaces out an unknown name at its capitals, and keeps a plain name as it is', () => {
    expect(taskTitle('NewTask')).toBe('New Task');
    expect(taskTitle('Fix Wiring')).toBe('Fix Wiring');
  });
});

describe('taskBarShare', () => {
  it('Fills one task share for each finished task', () => {
    expect(taskBarShare(0, 12)).toBe(0);
    expect(taskBarShare(3, 12)).toBe(0.25);
    expect(taskBarShare(12, 12)).toBe(1);
  });
  it('Never goes below empty or past full, and is empty with no tasks', () => {
    expect(taskBarShare(15, 12)).toBe(1);
    expect(taskBarShare(-1, 12)).toBe(0);
    expect(taskBarShare(2, 0)).toBe(0);
  });
});
