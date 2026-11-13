// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Whether the lobby screen is open. The ship scene (Phaser) opens it and must stop taking keys
// while it is open; the lobby screen (React) shows it. Both sides talk through this one object.

/**
 * Who joined and who left between two rosters.
 *
 * @param before the player IDs before
 * @param after the player IDs now
 * @returns the IDs that are new, and the IDs that are gone
 */
export function rosterChange(
  before: ReadonlyArray<string>,
  after: ReadonlyArray<string>,
): { joined: string[]; left: string[] } {
  return {
    joined: after.filter(id => !before.includes(id)),
    left: before.filter(id => !after.includes(id)),
  };
}

/**
 * Whether the game is waiting in its lobby, before a match starts.
 *
 * @param status the game's status
 * @returns true while players can still join or leave the lobby
 */
export function isLobbyStatus(status: string | undefined): boolean {
  return status === 'WAITING_FOR_PLAYERS' || status === 'WAITING_TO_START';
}

/**
 * Whether this player has just left the lobby, so the ship should send them back to town: they
 * were in the lobby's crew, the game is still in its lobby, and they are no longer in the crew.
 * Someone in the ship who never joined (their join is on its way, or failed) is not sent away.
 *
 * @param wasLobbyPlayer whether they were in the lobby's crew at the last update
 * @param status the game's status now
 * @param isPlayer whether they are in the crew now
 * @returns true if they should leave the ship
 */
export function hasLeftLobby(
  wasLobbyPlayer: boolean,
  status: string | undefined,
  isPlayer: boolean,
): boolean {
  return wasLobbyPlayer && isLobbyStatus(status) && !isPlayer;
}

/** Holds whether the lobby screen is open, and tells listeners when that changes. */
export class LobbyUi {
  private _isOpen = false;

  private _closedAtMs = -Infinity;

  private readonly _listeners = new Set<() => void>();

  /** Whether the lobby screen is open. */
  public get isOpen(): boolean {
    return this._isOpen;
  }

  /** Opens the lobby screen. */
  public open(): void {
    if (!this._isOpen) {
      this._isOpen = true;
      this._notify();
    }
  }

  /**
   * Closes the lobby screen.
   *
   * @param nowMs the current time, in milliseconds
   */
  public close(nowMs: number = Date.now()): void {
    if (this._isOpen) {
      this._isOpen = false;
      this._closedAtMs = nowMs;
      this._notify();
    }
  }

  /**
   * Whether the screen was closed a moment ago. The key press that closes it (Escape) also reaches
   * the ship scene, which must not take it as "leave the ship".
   *
   * @param withinMs how long ago still counts, in milliseconds
   * @param nowMs the current time, in milliseconds
   * @returns true if it closed that recently
   */
  public closedWithin(withinMs: number, nowMs: number = Date.now()): boolean {
    return nowMs - this._closedAtMs <= withinMs;
  }

  /**
   * Calls a listener whenever the screen opens or closes.
   *
   * @param listener what to call
   * @returns a function that stops the calls
   */
  public subscribe(listener: () => void): () => void {
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  }

  private _notify(): void {
    this._listeners.forEach(listener => listener());
  }
}

/** The lobby screen of this browser tab. */
export const lobbyUi = new LobbyUi();
