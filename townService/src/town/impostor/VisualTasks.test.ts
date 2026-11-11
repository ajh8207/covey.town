// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { ImpostorTask } from '../../types/CoveyTownSocket';
import {
  TASK_EFFECT_INVALID_MESSAGE,
  TASK_EFFECT_NOT_YOURS_MESSAGE,
  visualTaskStations,
  checkedTaskEffect,
} from './VisualTasks';

const TASKS: ImpostorTask[] = [
  {
    taskID: 'task-me-1',
    name: 'Submit Scan',
    completed: false,
    stationIds: ['SubmitScan'],
    completedStations: [],
    requiredCount: 1,
  },
  {
    taskID: 'task-me-2',
    name: 'Empty Garbage',
    completed: false,
    stationIds: ['EmptyChute', 'Leaves'],
    completedStations: ['EmptyChute'],
    requiredCount: 2,
  },
];

describe('checkedTaskEffect', () => {
  it('Passes a visual task at its own station that is one of the player tasks', () => {
    expect(checkedTaskEffect('scan', 'SubmitScan', undefined, TASKS)).toEqual({
      kind: 'scan',
      station: 'SubmitScan',
      ending: false,
    });
    expect(checkedTaskEffect('scan', 'SubmitScan', true, TASKS).ending).toBe(true);
    expect(checkedTaskEffect('garbage', 'Leaves', undefined, TASKS).kind).toBe('garbage');
  });
  it('Refuses a station the player does not have', () => {
    expect(() => checkedTaskEffect('asteroids', 'ClearAsteroids', undefined, TASKS)).toThrow(
      TASK_EFFECT_NOT_YOURS_MESSAGE,
    );
  });
  it('Refuses an unknown task, a wrong station, or an ending that is not true or false', () => {
    expect(() => checkedTaskEffect('dance', 'SubmitScan', undefined, TASKS)).toThrow(
      TASK_EFFECT_INVALID_MESSAGE,
    );
    expect(() => checkedTaskEffect('scan', 'Leaves', undefined, TASKS)).toThrow(
      TASK_EFFECT_INVALID_MESSAGE,
    );
    expect(() => checkedTaskEffect('scan', 'SubmitScan', 'yes', TASKS)).toThrow(
      TASK_EFFECT_INVALID_MESSAGE,
    );
    expect(() => checkedTaskEffect(undefined, undefined, undefined, TASKS)).toThrow(
      TASK_EFFECT_INVALID_MESSAGE,
    );
  });
  it('Names a real station for every visual task', () => {
    expect(Object.values(visualTaskStations).sort()).toEqual([
      'ClearAsteroids',
      'Leaves',
      'SubmitScan',
    ]);
  });
});
