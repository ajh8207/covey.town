// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import {
  ForceMoveReason,
  ImpostorPrivateState,
  ImpostorTaskEffect,
  ImpostorVentEffect,
  PlayerID,
  PlayerLocation,
} from '../../types/CoveyTownSocket';
import VisibilityPolicy from './visibility/VisibilityPolicy';

/**
 * What an Impostor game session may ask of the Town that hosts it (design doc §15.3). The session
 * never imports Town, so it can be tested against a mock host.
 *
 * Call order the session follows (agreed with Gurdeep, Oct 26):
 * - a death: mark the player dead in the roster first, then call `resyncPositions()`;
 * - a vent change (DS-5): update the vent state, then call `resyncPositions()`;
 * - game end: `setVisibilityPolicy(undefined)` first, then `resyncPositions()`.
 *
 * Match membership (3.B1): the session calls `setPlayersInMatch` when roles are assigned and
 * `setPlayersInMatch([])` at game end. While a player is in the match the Town treats their
 * coordinates as ship coordinates and never matches them to a town area.
 *
 * A kill (3.B2) is carried out by `KillFlow` against this interface, in this order: mark the
 * victim dead in the roster, add the body, set the killer's cooldown, `forceMove` the killer onto
 * the victim's spot with the reason 'KILL', then `resyncPositions()`. The session does not repeat
 * those calls. It sends the private and public state updates from the diff `KillFlow` returns.
 */
export default interface SessionHost {
  /**
   * Installs the policy that decides who receives whose position, or removes it with undefined.
   * Does not tell any client about the change by itself: call `resyncPositions()` afterwards.
   *
   * @param policy the policy to consult for every position update, or undefined for none
   */
  setVisibilityPolicy(policy: VisibilityPolicy | undefined): void;

  /**
   * Brings every client's player list in line with what it may see now: a `playerJoined` for each
   * player that became visible to it and a `playerDisconnect` for each that became hidden. Sends
   * nothing about a player the client already has, or still may not see. Then resends each area
   * whose occupant list, as that client may see it, changed (an `interactableUpdate`).
   */
  resyncPositions(): void;

  /**
   * Moves a player to a place of the server's choosing. The Town picks the sequence number, tells
   * the other players the new position through the visibility choke point, and sends `forceMove`
   * to that one player only. The player's own `playerMovement` is then ignored until they send
   * `forceMoveAck` with that number, or for 2 seconds if the acknowledgement is lost.
   *
   * A second call while one is waiting replaces it: the newest wins, and only the newest number
   * releases the player. A player who is not connected is ignored, because the session can
   * race a disconnect.
   *
   * @param playerID the player to move
   * @param location the new position; fields left out keep their current value
   * @param reason why the player is being moved (the client may play an effect)
   */
  forceMove(playerID: PlayerID, location: Partial<PlayerLocation>, reason: ForceMoveReason): void;

  /**
   * Sends private game state (role, tasks, cooldowns) to exactly one player, as an
   * `impostorPrivateUpdate`. A player who is not connected is ignored.
   *
   * @param playerID the only player who receives it
   * @param state what to send
   */
  sendPrivateState(playerID: PlayerID, state: ImpostorPrivateState): void;

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Shows a crewmate's visual task effect to the other players in the match who may see that
   * crewmate (the visibility policy decides), as an `impostorTaskEffect`. The crewmate's own
   * browser already shows it, so it is not sent back.
   *
   * @param effect the effect, already checked by the session
   */
  sendTaskEffect(effect: ImpostorTaskEffect): void;

  /**
   * Broadcasts a vent enter/exit animation to eligible players in the same match.
   *
   * @param effect the vent animation payload
   * @param canViewerSee optional predicate deciding whether a match viewer may see this vent
   */
  sendVentEffect(
    effect: ImpostorVentEffect,
    canViewerSee?: (viewerID: PlayerID, location: PlayerLocation | undefined) => boolean,
  ): void;

  /**
   * Where the server thinks a player is right now, for judging a request that depends on a
   * distance, such as a kill. This is an estimate, not the last report: the Town walks the last
   * accepted position on along the player's rotation at their speed for the time since, for at
   * most 250 ms (3.B1b).
   *
   * @param playerID the player to look up
   * @returns the estimate, or undefined if there is none yet: the player has not moved or been
   * moved by the server since joining, or is no longer connected
   */
  estimatedLocationOf(playerID: PlayerID): PlayerLocation | undefined;

  /**
   * @param playerID the player to check
   * @returns true if the session has marked the player as taking part in the match. Called for
   * every movement the Town receives, so it must stay a cheap lookup.
   */
  isInMatch(playerID: PlayerID): boolean;

  /**
   * Tells the Town who takes part in the match, replacing any earlier list; an empty list ends
   * the match. Any listed player who is standing in a town area is removed from it at once
   * (their `interactableID` is cleared and the other players are told).
   *
   * @param playerIDs everyone in the match, or [] when there is none
   */
  setPlayersInMatch(playerIDs: ReadonlyArray<PlayerID>): void;

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Replaces the list of players aboard the ship: everyone in the game, in the lobby as well as
   * in the match. Their positions are ship coordinates, so the Town never puts them in a town
   * area, and judges their speed by the ship's walking speed. Unlike `setPlayersInMatch` it does
   * not limit chat. The session calls it whenever someone joins or leaves, and with [] at the end.
   *
   * @param playerIDs everyone in the game, or [] when the game is over
   */
  setPlayersAboard(playerIDs: ReadonlyArray<PlayerID>): void;

  /**
   * Tells the Town whether a meeting is active (3.D2). Two players in the match only receive each
   * other's chat messages while it is; the session calls it with true when a meeting starts and
   * false when it ends. Starts false.
   *
   * @param active true from the start of a meeting's first phase until the meeting ends
   */
  setMeetingActive(active: boolean): void;
}
