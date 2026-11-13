// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Visual tasks, as in the genre: while a crewmate scans in MedBay, shoots asteroids or empties the
// garbage, the others see it happen (the scan rings, the hull cannon firing, the garbage floating
// out of Storage), which proves that crewmate is real. The server only passes an effect on for a
// living Crewmate's own task, so an Impostor cannot fake one. Pure rules, no sockets.
import InvalidParametersError from '../../lib/InvalidParametersError';
import { ImpostorTask, ImpostorVisualTask } from '../../types/CoveyTownSocket';

/** The station each visual task plays at, named as in the ship map. */
export const visualTaskStations: Readonly<Record<ImpostorVisualTask, string>> = {
  scan: 'SubmitScan',
  asteroids: 'ClearAsteroids',
  garbage: 'Leaves',
};

export const TASK_EFFECT_INVALID_MESSAGE = 'Invalid task effect';
export const TASK_EFFECT_NOT_YOURS_MESSAGE = 'That task is not one of yours';
export const TASK_EFFECT_NOT_SHOWN_MESSAGE = "Only a living crewmate's task is shown to others";

/** A visual task effect, checked: which task, where, and whether a scan has stopped. */
export interface CheckedTaskEffect {
  kind: ImpostorVisualTask;
  station: string;
  ending: boolean;
}

/**
 * Checks a visual task effect a player's browser sent. Nothing it sends is trusted: the task
 * must be a visual one, at its own station, and that station one of the player's tasks.
 *
 * @param kind which visual task, as sent
 * @param station the station, as sent
 * @param ending whether a scan stopped, as sent (left out means it is playing)
 * @param tasks the player's own tasks
 * @returns the effect to show
 * @throws InvalidParametersError if the effect is not allowed
 */
export function checkedTaskEffect(
  kind: unknown,
  station: unknown,
  ending: unknown,
  tasks: ReadonlyArray<ImpostorTask>,
): CheckedTaskEffect {
  const known = typeof kind === 'string' && Object.keys(visualTaskStations).includes(kind);
  if (!known || (ending !== undefined && typeof ending !== 'boolean')) {
    throw new InvalidParametersError(TASK_EFFECT_INVALID_MESSAGE);
  }
  const visual = kind as ImpostorVisualTask;
  if (station !== visualTaskStations[visual]) {
    throw new InvalidParametersError(TASK_EFFECT_INVALID_MESSAGE);
  }
  if (!tasks.some(task => (task.stationIds ?? []).includes(station))) {
    throw new InvalidParametersError(TASK_EFFECT_NOT_YOURS_MESSAGE);
  }
  return { kind: visual, station, ending: ending === true };
}
