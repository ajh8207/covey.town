import InvalidParametersError, {
  GAME_ID_MISSMATCH_MESSAGE,
  GAME_NOT_IN_PROGRESS_MESSAGE,
  INVALID_COMMAND_MESSAGE,
} from '../../lib/InvalidParametersError';
import Player from '../../lib/Player';
import {
  GameInstance,
  ImpostorGameState,
  InteractableCommand,
  InteractableCommandReturnType,
  InteractableType,
} from '../../types/CoveyTownSocket';
import GameArea from './GameArea';
import ImpostorGame from './ImpostorGame';

/**
 * An ImpostorArcadeArea manages the state and command dispatching for an Impostor arcade cabinet.
 * It tracks the active ImpostorGame, updates match history upon completion, and broadcasts
 * area changes to all connected players in the town.
 */
export default class ImpostorArcadeArea extends GameArea<ImpostorGame> {
  protected getType(): InteractableType {
    return 'ImpostorArcade';
  }

  private _stateUpdated(updatedState: GameInstance<ImpostorGameState>) {
    if (updatedState.state.status === 'OVER') {
      const gameID = this._game?.id;
      if (gameID && !this._history.find(eachResult => eachResult.gameID === gameID)) {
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
        game = new ImpostorGame(this._game);
        this._game = game;
      }
      game.join(player);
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
