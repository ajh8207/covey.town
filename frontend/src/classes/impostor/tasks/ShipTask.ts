// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.

/** A task screen that the ship scene opens when a player uses a station. */
export interface ShipTask {
  /** The map station (TaskStation object name) this task belongs to. */
  readonly objectName: string;

  /** Whether the task's panel is on screen. */
  readonly isOpen: boolean;

  /** Whether the player has finished this task. */
  readonly isCompleted: boolean;

  /** Shows the task's panel (does nothing if it is open or finished). */
  open(): void;

  /** Hides the task's panel and starts the task over. */
  close(): void;
}
