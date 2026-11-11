import InvalidParametersError, {
  GAME_ID_MISSMATCH_MESSAGE,
  GAME_NOT_IN_PROGRESS_MESSAGE,
  INVALID_COMMAND_MESSAGE,
  NO_GAME_IN_LOBBY_MESSAGE,
  PLAYER_NOT_IN_GAME_MESSAGE,
} from '../../lib/InvalidParametersError';
import Player from '../../lib/Player';
import {
  GameInstance,
  ImpostorGameState,
  ImpostorPrivateState,
  InteractableCommand,
  InteractableCommandReturnType,
  InteractableType,
  PlayerID,
} from '../../types/CoveyTownSocket';
import GameArea from './GameArea';
import ImpostorGame from './ImpostorGame';
import SessionHost from '../impostor/SessionHost';

/**
 * An ImpostorArcadeArea manages the state and command dispatching for an Impostor arcade cabinet.
 * It tracks the active ImpostorGame, updates match history upon completion, and broadcasts
 * area changes to all connected players in the town.
 */
export default class ImpostorArcadeArea extends GameArea<ImpostorGame> {
  private _sessionHost?: SessionHost;

  private _privateStateSender?: (playerID: PlayerID, state: ImpostorPrivateState) => void;

  private _designatedHostID?: PlayerID;

  private _isConcluding = false;

  private _concludingParticipants = new Set<PlayerID>();

  private _concludingPending = new Set<PlayerID>();

  private _concludingTimer?: NodeJS.Timeout;

  public setSessionHost(host: SessionHost): void {
    this._sessionHost = host;
    if (this._game && typeof (this._game as ImpostorGame).setSessionHost === 'function') {
      (this._game as ImpostorGame).setSessionHost(host);
    }
  }

  public setPrivateStateSender(
    sender: (playerID: PlayerID, state: ImpostorPrivateState) => void,
  ): void {
    this._privateStateSender = sender;
  }

  protected getType(): InteractableType {
    return 'ImpostorArcade';
  }

  protected override _removePlayerFromGame(_player: Player): void {
    // In ImpostorArcade, moving off the arcade cabinet tile removes the player from
    // the cabinet's physical occupants, but does not eject them from an active match.
    // Ejection from the game only occurs via explicit LeaveGame or upon disconnect.
  }

  private _startConcludingPhase(): void {
    if (!this._isConcluding && this._game) {
      this._isConcluding = true;
      const participantIDs = this._game.players.map(p => p.id);
      this._concludingParticipants = new Set(participantIDs);
      this._concludingPending = new Set(participantIDs);
      if (typeof this._game.setConcluding === 'function') {
        this._game.setConcluding(true);
      }
      if (this._concludingTimer) {
        clearTimeout(this._concludingTimer);
      }
      this._concludingTimer = setTimeout(() => {
        this._endConcludingPhase();
      }, 10500);
      this._concludingTimer.unref?.();
    }
  }

  private _endConcludingPhase(): void {
    if (this._concludingTimer) {
      clearTimeout(this._concludingTimer);
      this._concludingTimer = undefined;
    }
    this._isConcluding = false;
    this._concludingParticipants.clear();
    this._concludingPending.clear();
    if (this._game) {
      if (this._game.state.status === 'OVER' || this._game.players.length === 0) {
        this._game = undefined;
        this._designatedHostID = undefined;
      } else if (typeof this._game.setConcluding === 'function') {
        this._game.setConcluding(false);
      }
    }
    this._emitAreaChanged();
  }

  public handlePlayerDisconnect(player: Player): void {
    if (player.id === this._designatedHostID) {
      this._designatedHostID = this._game?.players.find(p => p.id !== player.id)?.id;
    }
    if (this._isConcluding) {
      this._concludingPending.delete(player.id);
      if (this._concludingPending.size === 0) {
        this._endConcludingPhase();
      }
    }
    super._removePlayerFromGame(player);
    super.remove(player);
    if (!this._game || this._game.players.length === 0) {
      this._game = undefined;
      this._designatedHostID = undefined;
      if (this._isConcluding) {
        this._endConcludingPhase();
      } else {
        this._emitAreaChanged();
      }
    }
  }

  private _stateUpdated(updatedState: GameInstance<ImpostorGameState>) {
    if (updatedState.state.status === 'OVER') {
      const gameID = this._game?.id;
      if (gameID && !this._history.find(eachResult => eachResult.gameID === gameID)) {
        if (updatedState.result) {
          this._history.push(updatedState.result);
        } else {
          const scores: { [playerName: string]: number } = {};
          for (const player of this._occupants) {
            scores[player.userName] = updatedState.state.winner ? 1 : 0;
          }
          this._history.push({
            gameID,
            scores,
          });
        }
      }
      if (!this._isConcluding && this._game) {
        this._startConcludingPhase();
      }
    }
    this._emitAreaChanged();
  }

  /**
   * Handles commands dispatched to this arcade cabinet:
   * - JoinGame: Joins current lobby or creates a new one
   * - LeaveGame: Removes a player from the lobby
   * - StartGame: Signals host request to start the match
   * - ImpostorCommand: Applies in-game moves
   *
   * @param command The interactable command to execute
   * @param player The player issuing the command
   * @returns Response payload matching command type
   * @throws InvalidParametersError on mismatched game ID, missing game, or invalid commands
   */
  public handleCommand<CommandType extends InteractableCommand>(
    command: CommandType,
    player: Player,
  ): InteractableCommandReturnType<CommandType> {
    if (command.type === 'JoinGame') {
      if (this._game && this._game.players.length === 0) {
        this._game = undefined;
        this._designatedHostID = undefined;
        if (this._isConcluding) {
          this._endConcludingPhase();
        }
      }
      if (this._game?.state.status === 'OVER' && !this._isConcluding) {
        this._startConcludingPhase();
      }
      if (this._isConcluding && !this._concludingParticipants.has(player.id)) {
        throw new InvalidParametersError('Graveyard Shift match is concluding (Locked)');
      }
      let game = this._game;
      if (!game || game.state.status === 'OVER' || game.players.length === 0) {
        const newGame = new ImpostorGame(this._sessionHost);
        if (typeof (newGame as ImpostorGame).setOnStateChange === 'function') {
          (newGame as ImpostorGame).setOnStateChange(() => {
            this._stateUpdated(newGame.toModel());
          });
        }
        if (this._isConcluding && typeof newGame.setConcluding === 'function') {
          newGame.setConcluding(true);
        }
        game = newGame;
        this._game = game;
      }
      game.join(player);
      if (!this._designatedHostID) {
        this._designatedHostID = player.id;
      } else if (game.players.some(p => p.id === this._designatedHostID)) {
        if (typeof game.setHost === 'function') {
          game.setHost(this._designatedHostID);
        }
      }
      if (this._isConcluding) {
        this._concludingPending.delete(player.id);
        if (this._concludingPending.size === 0) {
          this._endConcludingPhase();
        } else {
          this._stateUpdated(game.toModel());
        }
      } else {
        this._stateUpdated(game.toModel());
      }
      return { gameID: game.id } as InteractableCommandReturnType<CommandType>;
    }
    if (command.type === 'LeaveGame') {
      const game = this._game;
      if (!game) {
        throw new InvalidParametersError(GAME_NOT_IN_PROGRESS_MESSAGE);
      }
      if (this._game?.id !== command.gameID && !this._isConcluding) {
        throw new InvalidParametersError(GAME_ID_MISSMATCH_MESSAGE);
      }
      try {
        game.leave(player);
      } catch (e) {
        if ((e as InvalidParametersError).message !== PLAYER_NOT_IN_GAME_MESSAGE) {
          throw e;
        }
      }
      if (player.id === this._designatedHostID) {
        this._designatedHostID = game.players[0]?.id;
      }
      if (this._isConcluding) {
        this._concludingPending.delete(player.id);
        if (this._concludingPending.size === 0) {
          this._endConcludingPhase();
        } else {
          this._stateUpdated(game.toModel());
        }
      } else {
        this._stateUpdated(game.toModel());
      }
      return undefined as InteractableCommandReturnType<CommandType>;
    }
    if (command.type === 'StartGame') {
      const game = this._game;
      if (!game) {
        throw new InvalidParametersError(GAME_NOT_IN_PROGRESS_MESSAGE);
      }
      if (this._game?.id !== command.gameID) {
        throw new InvalidParametersError(GAME_ID_MISSMATCH_MESSAGE);
      }
      game.startGame(player);
      this._stateUpdated(game.toModel());
      if (this._privateStateSender && 'roleAssignment' in game) {
        const impostorGame = game as ImpostorGame;
        const assignment = impostorGame.roleAssignment;
        if (assignment) {
          for (const p of impostorGame.players) {
            const role = assignment.roles.get(p.id) || 'Crewmate';
            const teammates = assignment.getTeammates(p.id);
            const tasks =
              typeof impostorGame.tasksForPlayer === 'function'
                ? impostorGame.tasksForPlayer(p.id)
                : [];
            const killCooldownEndsAt =
              typeof impostorGame.killCooldownEndsAtOf === 'function'
                ? impostorGame.killCooldownEndsAtOf(p.id)
                : undefined;
            const emergencyMeetingsRemaining =
              typeof impostorGame.emergencyMeetingsRemainingOf === 'function'
                ? impostorGame.emergencyMeetingsRemainingOf(p.id)
                : undefined;
            const privateState: ImpostorPrivateState = {
              gameID: game.id,
              role,
              impostorTeammates: teammates,
              tasks,
            };
            if (killCooldownEndsAt !== undefined) {
              privateState.killCooldownEndsAt = killCooldownEndsAt;
            }
            if (emergencyMeetingsRemaining !== undefined) {
              privateState.emergencyMeetingsRemaining = emergencyMeetingsRemaining;
            }
            this._privateStateSender(p.id, privateState);
          }
        }
      }
      return undefined as InteractableCommandReturnType<CommandType>;
    }
    if (command.type === 'ImpostorCommand') {
      const game = this._game;
      if (!game) {
        throw new InvalidParametersError(GAME_NOT_IN_PROGRESS_MESSAGE);
      }
      if (this._game?.id !== command.gameID) {
        throw new InvalidParametersError(GAME_ID_MISSMATCH_MESSAGE);
      }
      game.applyMove({
        gameID: command.gameID,
        playerID: player.id,
        move: command.move,
      });
      this._stateUpdated(game.toModel());
      return undefined as InteractableCommandReturnType<CommandType>;
    }
    if (command.type === 'UpdateSettings') {
      const game = this._game;
      if (!game) {
        throw new InvalidParametersError(NO_GAME_IN_LOBBY_MESSAGE);
      }
      if (this._game?.id !== command.gameID) {
        throw new InvalidParametersError(GAME_ID_MISSMATCH_MESSAGE);
      }
      game.updateSettings(player, command.settings);
      this._stateUpdated(game.toModel());
      return undefined as InteractableCommandReturnType<CommandType>;
    }
    throw new InvalidParametersError(INVALID_COMMAND_MESSAGE);
  }
}
