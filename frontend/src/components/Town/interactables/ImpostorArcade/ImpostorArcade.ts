// LLM link: https://chatgpt.com/share/6ad40bf8-6d2c-83ea-bf68-7a6772cb09c6
import ImpostorSessionController, {
  ImpostorEvents,
} from '../../../../classes/interactable/ImpostorSessionController';
import { ImpostorGameState } from '../../../../types/CoveyTownSocket';
import { isImpostorArea } from '../../../../types/TypeUtils';
import Interactable, { KnownInteractableTypes } from '../../Interactable';
import GameArea from '../GameArea';
import {
  ARCADE_CABINET_ANIMATION,
  ARCADE_CABINET_TEXTURE,
  ARCADE_FRAME_COUNT,
  ARCADE_FRAME_RATE,
  arcadeOrigin,
  cabinetDepth,
  cabinetFootprint,
  startFrame,
} from './ArcadeCabinetLook';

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
   * shows the animated arcade cabinet (or a drawn placeholder if the art did not load), and
   * makes its base solid so the player cannot walk into it.
   */
  addedToScene(): void {
    super.addedToScene();

    /** Keep the interaction object's physics body, but hide its sprite. */
    this.setVisible(false);

    if (this.scene.textures.exists(ARCADE_CABINET_TEXTURE)) {
      this._addCabinetSprite();
    } else {
      this._drawPlaceholderCabinet();
    }
    this._addSolidFootprint();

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
    /** Above the cabinet sprite (at most 6.5) so the prompt is never hidden by it. */
    this._labelText.setDepth(7);

    this.townController.addListener('interactableAreasChanged', this._updatePromptListener);
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Shows the animated cabinet with its anchor pixel on the arcade object's centre. Its depth
   * is re-chosen every frame so a player walking past is drawn in front of or behind it.
   */
  private _addCabinetSprite(): void {
    const anims = this.scene.anims;
    if (!anims.exists(ARCADE_CABINET_ANIMATION)) {
      anims.create({
        key: ARCADE_CABINET_ANIMATION,
        frames: anims.generateFrameNumbers(ARCADE_CABINET_TEXTURE, {
          start: 0,
          end: ARCADE_FRAME_COUNT - 1,
        }),
        frameRate: ARCADE_FRAME_RATE,
        repeat: -1,
      });
    }

    const cabinet = this.scene.add.sprite(this.x, this.y, ARCADE_CABINET_TEXTURE);
    cabinet.setOrigin(arcadeOrigin.x, arcadeOrigin.y);
    cabinet.play({ key: ARCADE_CABINET_ANIMATION, startFrame: startFrame(this.name) });

    const updateDepth = (): void => {
      const playerSprite = this.townController.ourPlayer.gameObjects?.sprite;
      cabinet.setDepth(cabinetDepth(playerSprite?.y ?? this.y + 1000, this.y));
    };
    updateDepth();
    this.scene.events.on(Phaser.Scenes.Events.UPDATE, updateDepth);
    this.once(Phaser.GameObjects.Events.DESTROY, () => {
      this.scene.events.off(Phaser.Scenes.Events.UPDATE, updateDepth);
      cabinet.destroy();
    });
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Makes the whole cabinet a static Arcade body and stops our player at it. The
   * box covers the whole drawn cabinet but ends 8 px inside the 64 x 64 interaction zone at the
   * front and sides, so a player standing against it there still overlaps the zone and Space
   * keeps working. Used for both the art and the placeholder.
   */
  private _addSolidFootprint(): void {
    const footprint = cabinetFootprint(this.x, this.y);
    const solid = this.scene.add.zone(
      footprint.x + footprint.width / 2,
      footprint.y + footprint.height / 2,
      footprint.width,
      footprint.height,
    );
    this.scene.physics.add.existing(solid, true);
    // The scene creates map objects before our player's sprite, so the collider is added on the
    // first frame that sprite exists rather than here.
    let collider: Phaser.Physics.Arcade.Collider | undefined;
    const attachCollider = (): void => {
      const playerSprite = this.townController.ourPlayer.gameObjects?.sprite;
      if (!collider && playerSprite) {
        collider = this.scene.physics.add.collider(playerSprite, solid);
        this.scene.events.off(Phaser.Scenes.Events.UPDATE, attachCollider);
      }
    };
    attachCollider();
    if (!collider) {
      this.scene.events.on(Phaser.Scenes.Events.UPDATE, attachCollider);
    }
    this.once(Phaser.GameObjects.Events.DESTROY, () => {
      this.scene.events.off(Phaser.Scenes.Events.UPDATE, attachCollider);
      collider?.destroy();
      solid.destroy();
    });
  }

  /** Draws the old grey cabinet, used only if the cabinet art failed to load. */
  private _drawPlaceholderCabinet(): void {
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
