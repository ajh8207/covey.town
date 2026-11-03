import InvalidParametersError, {
  GAME_ID_MISSMATCH_MESSAGE,
  GAME_NOT_IN_PROGRESS_MESSAGE,
  INVALID_COMMAND_MESSAGE,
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

/**
 * An ImpostorArcadeArea manages the state and command dispatching for an Impostor arcade cabinet.
 * It tracks the active ImpostorGame, updates match history upon completion, and broadcasts
 * area changes to all connected players in the town.
 */
export default class ImpostorArcadeArea extends GameArea<ImpostorGame> {
  private _privateStateSender?: (playerID: PlayerID, state: ImpostorPrivateState) => void;

  private _designatedHostID?: PlayerID;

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

  public handlePlayerDisconnect(player: Player): void {
    if (player.id === this._designatedHostID) {
      this._designatedHostID = this._game?.players.find(p => p.id !== player.id)?.id;
    }
    super._removePlayerFromGame(player);
    super.remove(player);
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
      let game = this._game;
      if (!game || game.state.status === 'OVER') {
        game = new ImpostorGame();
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
      this._stateUpdated(game.toModel());
      return { gameID: game.id } as InteractableCommandReturnType<CommandType>;
    }
    if (command.type === 'LeaveGame') {
      const game = this._game;
      if (!game) {
        throw new InvalidParametersError(GAME_NOT_IN_PROGRESS_MESSAGE);
      }
      if (this._game?.id !== command.gameID) {
        throw new InvalidParametersError(GAME_ID_MISSMATCH_MESSAGE);
      }
      game.leave(player);
      if (player.id === this._designatedHostID) {
        this._designatedHostID = game.players[0]?.id;
      }
      this._stateUpdated(game.toModel());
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
            this._privateStateSender(p.id, {
              gameID: game.id,
              role,
              impostorTeammates: teammates,
              tasks: [],
            });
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
    throw new InvalidParametersError(INVALID_COMMAND_MESSAGE);
  }
}
