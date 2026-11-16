// LLM link: https://chatgpt.com/share/6ad40bf8-6d2c-83ea-bf68-7a6772cb09c6
import ImpostorSessionController, {
  ImpostorEvents,
} from '../../../../classes/interactable/ImpostorSessionController';
import { ImpostorGameState } from '../../../../types/CoveyTownSocket';
import { isImpostorArea } from '../../../../types/TypeUtils';
import Interactable, { KnownInteractableTypes } from '../../Interactable';
import GameArea from '../GameArea';

export default class ImpostorArcade extends Interactable {
  private _labelText?: Phaser.GameObjects.Text;

  private _isJoining = false;

  private _subscribedController?: ImpostorSessionController;

  private _updatePromptListener = (): void => {
    if (this.isOverlapping) {
      this.overlap();
    }
  };

  /**
   * Adds the arcade object to the scene, hides its original sprite,
   * and draws a visible placeholder arcade cabinet.
   */
  addedToScene(): void {
    super.addedToScene();

    /** Keep the interaction object's physics body, but hide its sprite. */
    this.setVisible(false);

    /** Draw a visible placeholder arcade cabinet. */
    const cabinet = this.scene.add.graphics();

    cabinet.fillStyle(0x555b66, 1);
    cabinet.fillRoundedRect(this.x - 16, this.y - 24, 32, 40, 3);

    cabinet.fillStyle(0x36a2eb, 1);
    cabinet.fillRect(this.x - 11, this.y - 19, 22, 12);

    cabinet.fillStyle(0x222831, 1);
    cabinet.fillRect(this.x - 10, this.y - 4, 20, 13);

    cabinet.fillStyle(0xf2c14e, 1);
    cabinet.fillCircle(this.x, this.y + 1, 3);

    cabinet.setDepth(4);

    const title = this.name || 'Graveyard Shift';
    this._labelText = this.scene.add.text(this.x, this.y - 45, `Press space to enter ${title}`, {
      fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      fontSize: '15px',
      fontStyle: 'bold',
      color: '#FFFFFF',
      backgroundColor: '#0f172a',
      padding: { x: 10, y: 6 },
      resolution: 2,
    });

    this._labelText.setOrigin(0.5);
    this._labelText.setVisible(false);
    this._labelText.setDepth(5);

    this.townController.addListener('interactableAreasChanged', this._updatePromptListener);
  }

  private _getSessionController(): ImpostorSessionController | undefined {
    let sessionController: ImpostorSessionController | undefined;
    try {
      sessionController = this.townController.getGameAreaController<
        ImpostorGameState,
        ImpostorEvents
      >(this as unknown as GameArea) as ImpostorSessionController;
    } catch {
      const targetId = this.name || this.id;
      sessionController = this.townController.gameAreas.find(
        c => isImpostorArea(c.toInteractableAreaModel()) && c.id === targetId,
      ) as ImpostorSessionController | undefined;
    }
    if (sessionController && sessionController !== this._subscribedController) {
      if (this._subscribedController) {
        this._subscribedController.removeListener('gameUpdated', this._updatePromptListener);
        this._subscribedController.removeListener('playersChange', this._updatePromptListener);
      }
      this._subscribedController = sessionController;
      sessionController.addListener('gameUpdated', this._updatePromptListener);
      sessionController.addListener('playersChange', this._updatePromptListener);
    }
    return sessionController;
  }

  /**
   * Displays the interaction prompt above the player when they overlap
   * with the arcade cabinet.
   */
  overlap(): void {
    if (!this._labelText || this.townController.inShipScene) {
      this._labelText?.setVisible(false);
      return;
    }

    const controller = this._getSessionController();
    const inProgress = controller?.status === 'IN_PROGRESS';
    const isConcluding = controller?.status === 'OVER' || (controller?.isConcluding ?? false);
    const isPlayer = controller?.isPlayer ?? false;
    const playerCount = controller?.players.length ?? 0;
    const maxPlayers = controller?.maxPlayers ?? 10;
    const isFull = controller?.isLobbyFull ?? playerCount >= maxPlayers;

    const title = this.name || 'Graveyard Shift';

    if (inProgress && !isPlayer) {
      this._labelText.setText(`${title}: Match in progress (Locked)`);
      this._labelText.setColor('#f87171');
    } else if (isConcluding && !isPlayer) {
      this._labelText.setText(`${title}: Match concluding (Locked)`);
      this._labelText.setColor('#f87171');
    } else if (inProgress && isPlayer) {
      this._labelText.setText(`Press space to return to ${title}`);
      this._labelText.setColor('#4ade80');
    } else if (isFull && !isPlayer) {
      this._labelText.setText(`${title}: Lobby full (${playerCount}/${maxPlayers})`);
      this._labelText.setColor('#facc15');
    } else {
      this._labelText.setText(
        `Press space to enter ${title} (${playerCount}/${maxPlayers} Players)`,
      );
      this._labelText.setColor('#ffffff');
    }

    const location = this.townController.ourPlayer.location;
    this._labelText.setPosition(location.x, location.y - 60);
    this._labelText.setVisible(true);
  }

  /**
   * Hides the interaction prompt when the player leaves the arcade cabinet.
   */
  overlapExit(): void {
    this._labelText?.setVisible(false);
  }

  /**
   * Joins the game lobby (if not already joined), pauses town scenes,
   * and launches the impostor ship scene where players wait in the
   * ship lobby as in Among Us. Blocks latecomers if a match is active or full.
   */
  async interact(): Promise<void> {
    if (this._isJoining || this.townController.inShipScene) {
      return;
    }
    this._isJoining = true;
    try {
      const sessionController = this._getSessionController();
      const inProgress = sessionController?.status === 'IN_PROGRESS';
      const isConcluding =
        sessionController?.status === 'OVER' || (sessionController?.isConcluding ?? false);
      const isPlayer = sessionController?.isPlayer ?? false;
      const isFull = sessionController?.isLobbyFull ?? false;

      if ((inProgress || isConcluding || isFull) && !isPlayer) {
        return;
      }

      if (sessionController && !isPlayer && !inProgress && !isConcluding) {
        try {
          await sessionController.joinGame();
        } catch (err) {
          console.error('Failed to auto-join lobby:', err);
        }
      }

      this._labelText?.setVisible(false);
      this.townController.launchShipScene(sessionController);
    } finally {
      this._isJoining = false;
    }
  }

  /**
   * Returns the type identifier for this interactable.
   *
   * @returns The `impostorArcade` interactable type.
   */
  getType(): KnownInteractableTypes {
    return 'impostorArcade';
  }
}
