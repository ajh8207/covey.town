// LLM link: https://chatgpt.com/share/6ad40bf8-6d2c-83ea-bf68-7a6772cb09c6
import Interactable, { KnownInteractableTypes } from '../../Interactable';

export default class ImpostorArcade extends Interactable {
  private _labelText?: Phaser.GameObjects.Text;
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

    this._labelText = this.scene.add.text(
      this.x,
      this.y - 45,
      'Press space to enter Graveyard Shift',
      {
        color: '#FFFFFF',
        backgroundColor: '#000000',
        padding: { x: 8, y: 5 },
      },
    );

    this._labelText.setOrigin(0.5);
    this._labelText.setVisible(false);
    this._labelText.setDepth(5);
  }

  /**
   * Displays the interaction prompt above the player when they overlap
   * with the arcade cabinet.
   */
  overlap(): void {
    if (!this._labelText) return;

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
   * Pauses the town controller and the town-related scenes,
   * then launches the impostor ship scene with the existing
   * town controller instance.
   */
  interact(): void {
    this.townController.pause();
    this._scene.scene.pause('town');
    this._scene.scene.pause('coveyBoard');
    this._scene.scene.launch('impostorShip', {
      townController: this.townController,
    });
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
