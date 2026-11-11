// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// What the task HUD shows: this player's task list (top left) and how full the crew's task bar is
// (top of the screen). Pure, so it is tested in Jest. The task bar's numbers are public game
// state; the list comes from this player's private state, so only they see it.
import { ImpostorTask } from '../../../types/CoveyTownSocket';

/** One line of the task list. */
export interface TaskLine {
  /** What the line says, such as "ELECTRICAL: Fix Wiring (1/3)" */
  text: string;
  /** Whether the task is finished (the line turns green) */
  done: boolean;
}

/** What the task list calls each task the server hands out (TASK_POOL in ImpostorGame.ts). */
const taskTitles: Readonly<Record<string, string>> = {
  Wiring: 'Fix Wiring',
  Download: 'Download Data',
  SwipeCard: 'Swipe Card',
  Fuel: 'Fuel Engines',
  Reactor: 'Start Reactor',
  Shields: 'Prime Shields',
  Asteroids: 'Clear Asteroids',
  ChartCourse: 'Chart Course',
  Steering: 'Stabilize Steering',
  O2Filter: 'Clean O2 Filter',
  Garbage: 'Empty Garbage',
  Scan: 'Submit Scan',
  Sample: 'Inspect Sample',
  Distributor: 'Calibrate Distributor',
  DivertPower: 'Divert Power',
  AlignEngines: 'Align Engine Output',
};

/**
 * A task's name as the player reads it. The server names tasks by short IDs such as "O2Filter";
 * an unknown one is spaced out at its capitals ("NewTask" becomes "New Task").
 *
 * @param name the task's name from the server
 * @returns the name to show
 */
export function taskTitle(name: string): string {
  return taskTitles[name] ?? name.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
}

/**
 * The task list, one line per task in the order they were handed out. Each line names the room
 * of the next station to visit, and for a task with several stations, how many are done.
 *
 * @param tasks this player's tasks
 * @param roomOf the room a station is in, if known
 * @returns the lines
 */
export function taskLines(
  tasks: ReadonlyArray<ImpostorTask>,
  roomOf: (station: string) => string | undefined,
): TaskLine[] {
  return tasks.map(task => {
    const stations = task.stationIds ?? [];
    const finished = new Set(task.completedStations ?? []);
    const next = stations.find(station => !finished.has(station)) ?? stations[stations.length - 1];
    const room = next ? roomOf(next) : undefined;
    const doneCount = task.completed ? stations.length : finished.size;
    const steps = stations.length > 1 ? ` (${doneCount}/${stations.length})` : '';
    const title = taskTitle(task.name);
    return { text: `${room ? `${room}: ` : ''}${title}${steps}`, done: task.completed };
  });
}

/**
 * How full the crew's task bar is: each finished task fills one task's share of it.
 *
 * @param completed the tasks the crew has finished
 * @param total the tasks the crew must finish to win
 * @returns from 0 (empty) to 1 (full)
 */
export function taskBarShare(completed: number, total: number): number {
  if (!(total > 0)) {
    return 0;
  }
  return Math.min(1, Math.max(0, completed / total));
}
