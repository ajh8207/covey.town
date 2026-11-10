export interface TaskStage {
  /** Stations available in this stage. */
  stationIds: string[];

  /** Number of stations selected and required for this stage. */
  requiredCount: number;

  /** Whether selected stations must be completed in their listed order. */
  ordered?: boolean;
}

export interface TaskDefinition {
  /** Unique logical task identifier. */
  id: string;

  /** Ordered stages required to finish this task. */
  stages: TaskStage[];
}

export interface TaskAssignment {
  /** Unique logical task identifier. */
  id: string;

  /** All stations selected for this player's assignment. */
  stationIds: string[];

  /** Selected stages and their completion progress. */
  stages: {
    stationIds: string[];
    requiredCount: number;
    ordered: boolean;
    completedStations: Set<string>;
  }[];

  /** All stations this player has completed. */
  completedStations: Set<string>;
}

/**
 * Represents the progress of a player's tasks, including completed tasks,
 * total assigned tasks, and the completion percentage.
 */
export interface TaskProgress {
  completed: number;
  total: number;
  percentage: number;
}

/** Manages player task assignments and progress. */
export default class TaskManager {
  /** Map of player IDs to their task assignments. */
  private _playerAssignments = new Map<string, Map<string, TaskAssignment>>();

  /**
   * Randomly assigns logical tasks and selects stations for each stage.
   */
  assignPlayerTasks(
    playerID: string,
    pool: readonly TaskDefinition[],
    count = 4,
    random: () => number = Math.random,
  ): void {
    if (!playerID || !Number.isInteger(count) || count < 0 || count > pool.length) {
      throw new Error('Invalid player ID or task count');
    }

    const ids = new Set<string>();
    const stations = new Set<string>();

    pool.forEach(task => {
      if (!task.id || ids.has(task.id) || task.stages.length === 0) {
        throw new Error('Invalid or duplicate task definition');
      }

      ids.add(task.id);

      task.stages.forEach(stage => {
        if (
          stage.stationIds.length === 0 ||
          !Number.isInteger(stage.requiredCount) ||
          stage.requiredCount < 1 ||
          stage.requiredCount > stage.stationIds.length
        ) {
          throw new Error('Invalid task stage');
        }

        stage.stationIds.forEach(stationID => {
          if (!stationID || stations.has(stationID)) {
            throw new Error('Invalid or duplicate station ID');
          }
          stations.add(stationID);
        });
      });
    });

    const randomIndex = (length: number): number => {
      const value = random();
      if (!Number.isFinite(value) || value < 0 || value >= 1) {
        throw new Error('Random source must return a number in [0, 1)');
      }
      return Math.floor(value * length);
    };

    // Partially shuffle the task pool to select the requested task count.
    const shuffled = [...pool];

    for (let i = 0; i < count; i++) {
      const selectedIndex = i + randomIndex(shuffled.length - i);
      [shuffled[i], shuffled[selectedIndex]] = [shuffled[selectedIndex], shuffled[i]];
    }

    const assignments = new Map<string, TaskAssignment>();

    shuffled.slice(0, count).forEach(task => {
      const assignedStages = task.stages.map(stage => {
        const candidates = [...stage.stationIds];

        // Select the required number of stations without replacement.
        for (let i = 0; i < stage.requiredCount; i++) {
          const selectedIndex = i + randomIndex(candidates.length - i);
          [candidates[i], candidates[selectedIndex]] = [candidates[selectedIndex], candidates[i]];
        }

        // Keep the original order for stages such as Wiring.
        const selected = new Set(candidates.slice(0, stage.requiredCount));

        return {
          stationIds: stage.stationIds.filter(station => selected.has(station)),
          requiredCount: stage.requiredCount,
          ordered: stage.ordered ?? false,
          completedStations: new Set<string>(),
        };
      });

      const stationIds = assignedStages.flatMap(stage => stage.stationIds);

      assignments.set(task.id, {
        id: task.id,
        stationIds,
        stages: assignedStages,
        completedStations: new Set<string>(),
      });
    });

    this._playerAssignments.set(playerID, assignments);
  }

  /** Returns a player's assigned tasks. */
  getPlayerAssignments(playerID: string): readonly TaskAssignment[] {
    return [...(this._playerAssignments.get(playerID)?.values() ?? [])];
  }

  /** Checks whether a station belongs to a player's assignments. */
  isStationAssigned(playerID: string, stationID: string): boolean {
    return [...(this._playerAssignments.get(playerID)?.values() ?? [])].some(task =>
      task.stationIds.includes(stationID),
    );
  }

  /**
   * Records a station completion.
   * Returns true only when this completion finishes a logical task.
   */
  markStationComplete(playerID: string, stationID: string): boolean {
    const assignments = this._playerAssignments.get(playerID);

    if (!assignments) {
      return false;
    }

    for (const task of assignments.values()) {
      for (let i = 0; i < task.stages.length; i++) {
        const stage = task.stages[i];

        if (stage.stationIds.includes(stationID)) {
          const previousStagesComplete = task.stages
            .slice(0, i)
            .every(previous => previous.completedStations.size >= previous.requiredCount);

          if (!previousStagesComplete || stage.completedStations.has(stationID)) {
            return false;
          }

          if (stage.ordered) {
            const nextStation = stage.stationIds.find(
              station => !stage.completedStations.has(station),
            );

            if (stationID !== nextStation) {
              return false;
            }
          }

          stage.completedStations.add(stationID);
          task.completedStations.add(stationID);

          const completed = task.stages.every(
            current => current.completedStations.size >= current.requiredCount,
          );
          return completed;
        }
      }
    }
    return false;
  }

  /**
   * Marks all selected stations in a logical task as completed.
   */
  markTaskComplete(playerID: string, taskID: string): boolean {
    const task = this._playerAssignments.get(playerID)?.get(taskID);

    if (!task || task.stages.every(stage => stage.completedStations.size >= stage.requiredCount)) {
      return false;
    }

    task.stages.forEach(stage => {
      stage.stationIds.forEach(station => {
        stage.completedStations.add(station);
        task.completedStations.add(station);
      });
    });

    return true;
  }

  /** Returns a player's assigned tasks and their completion status. */
  getPlayerTasks(playerID: string): {
    taskID: string;
    name: string;
    completed: boolean;
    stationIds: string[];
    completedStations: string[];
    requiredCount: number;
  }[] {
    return this.getPlayerAssignments(playerID).map(task => {
      const completedStations = [...task.completedStations];

      return {
        taskID: task.id,
        name: task.id,
        completed: task.stages.every(stage => stage.completedStations.size >= stage.requiredCount),
        stationIds: [...task.stationIds],
        completedStations,
        requiredCount: task.stages.reduce((total, stage) => total + stage.requiredCount, 0),
      };
    });
  }

  /** Returns shared progress across every assigned player. */
  getOverallProgress(): TaskProgress {
    let completed = 0;
    let total = 0;

    this._playerAssignments.forEach(assignments => {
      assignments.forEach(task => {
        total++;

        if (task.stages.every(stage => stage.completedStations.size >= stage.requiredCount)) {
          completed++;
        }
      });
    });

    return {
      completed,
      total,
      percentage: total === 0 ? 0 : (completed / total) * 100,
    };
  }

  /** Removes one player's assignments without affecting others. */
  removePlayer(playerID: string): void {
    this._playerAssignments.delete(playerID);
  }

  /** Clears all assignments and progress. */
  reset(): void {
    this._playerAssignments.clear();
  }
}
