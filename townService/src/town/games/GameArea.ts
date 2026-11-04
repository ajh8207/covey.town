import InvalidParametersError, {
  PLAYER_NOT_IN_GAME_MESSAGE,
} from '../../lib/InvalidParametersError';
import Player from '../../lib/Player';
import {
  GameArea as GameAreaModel,
  GameResult,
  GameState,
  InteractableType,
} from '../../types/CoveyTownSocket';
import InteractableArea from '../InteractableArea';
import Game from './Game';

/**
 * A GameArea is an InteractableArea on the map that can host a game.
 * At any given point in time, there is at most one game in progress in a GameArea.
 */
export default abstract class GameArea<
  GameType extends Game<GameState, unknown>,
> extends InteractableArea {
  protected _game?: GameType;

  protected _history: GameResult[] = [];

  public get game(): GameType | undefined {
    return this._game;
  }

  public get history(): GameResult[] {
    return this._history;
  }

  public toModel(): GameAreaModel<GameType['state']> {
    return {
      id: this.id,
      game: this._game?.toModel(),
      history: this._history,
      occupants: this.occupantsByID,
      type: this.getType(),
    };
  }

  public get isActive(): boolean {
    return true;
  }

  /**
   * Determines whether the specified player is currently in this area's active game.
   *
   * @param player The player to check
   * @returns true if the player is in the active game, false otherwise
   */
  public isPlayerInGame(player: Player): boolean {
    return this._game?.players.some(p => p.id === player.id) ?? false;
  }

  protected abstract getType(): InteractableType;

  protected _removePlayerFromGame(player: Player): void {
    if (this._game) {
      try {
        this._game.leave(player);
      } catch (e) {
        if ((e as InvalidParametersError).message === PLAYER_NOT_IN_GAME_MESSAGE) {
          // do nothing
        } else {
          throw e;
        }
      }
    }
  }

  public remove(player: Player): void {
    this._removePlayerFromGame(player);
    super.remove(player);
  }
}
