import Phaser from 'phaser';
import UnlockManifoldsEngine from './UnlockManifoldsEngine';

const TOTAL_NUMBERS = 10;
const BUTTON_SIZE = 100;
const COLUMN_SPACING = 125;
const ROW_SPACING = 145;
const CLOSE_TIME = 750;
export default class UnlockManifoldsTask {
  /** Map object used to identify Unlock Manifolds task */
  public readonly objectName = 'UnlockManifolds';

  /** Tracks whether the player has completed the task */
  private _isCompleted = false;

  private readonly _scene: Phaser.Scene;

  private readonly _engine = new UnlockManifoldsEngine();

  private _closeTimer?: Phaser.Time.TimerEvent;

  private _panel?: Phaser.GameObjects.Container;

  private _onComplete?: () => void;

  constructor(scene: Phaser.Scene, onComplete?: () => void) {
    this._scene = scene;
    this._onComplete = onComplete;
  }

  public get isOpen(): boolean {
    return this._panel !== undefined;
  }

  /** Opens the Unlock Manifolds Task and initializes puzzle */
  public open(): void {
    if (this._panel || this._isCompleted) return;

    this._engine.reset();

    const camera = this._scene.cameras.main;

    const centerX = camera.width / 2;
    const centerY = camera.height / 2;

    const panel = this._scene.add.container(0, 0).setDepth(1000).setScrollFactor(0);

    this._panel = panel;

    const background = this._scene.add
      .rectangle(centerX, centerY, 1000, 750, 0x111827, 0.98)
      .setStrokeStyle(3, 0x36a2eb);

    panel.add(background);

    panel.add(
      this._scene.add
        .text(centerX, centerY - 300, 'UNLOCK MANIFOLDS', {
          color: '#ffffff',
          fontSize: '70px',
          fontStyle: 'bold',
        })
        .setOrigin(0.5),
    );

    panel.add(
      this._scene.add
        .text(centerX, centerY - 210, `Select numbers in ascending order: 1 to ${TOTAL_NUMBERS}`, {
          color: '#ffffff',
          fontSize: '35px',
        })
        .setOrigin(0.5),
    );

    const progressText = this._scene.add
      .text(centerX, centerY - 155, `Progress: 0 / ${TOTAL_NUMBERS}`, {
        color: '#ffffff',
        fontSize: '35px',
      })
      .setOrigin(0.5);

    const statusText = this._scene.add
      .text(centerX, centerY - 115, '', { color: '#facc15', fontSize: '30px' })
      .setOrigin(0.5);

    panel.add([progressText, statusText]);

    const numbers = Array.from({ length: TOTAL_NUMBERS }, (_, i) => i + 1);
    Phaser.Utils.Array.Shuffle(numbers);

    numbers.forEach((number, index) => {
      const column = index % 5;
      const row = Math.floor(index / 5);

      const x = centerX + (column - 2) * COLUMN_SPACING;
      const y = centerY - 40 + row * ROW_SPACING;
      const button = this._scene.add
        .rectangle(x, y, BUTTON_SIZE, BUTTON_SIZE, 0x374151)
        .setStrokeStyle(2, 0xffffff)
        .setDepth(1001)
        .setScrollFactor(0)
        .setInteractive({ useHandCursor: true });

      const label = this._scene.add
        .text(x, y, String(number), {
          color: '#ffffff',
          fontSize: '42px',
          fontStyle: 'bold',
        })
        .setOrigin(0.5)
        .setDepth(1002)
        .setScrollFactor(0);

      panel.add([button, label]);

      button.on('pointerdown', () => {
        if (this._engine.isComplete()) return;

        const accepted = this._engine.selectNumber(number);
        progressText.setText(`Progress: ${this._engine.progress} / ${TOTAL_NUMBERS}`);

        if (this._engine.isComplete()) {
          this._isCompleted = true;
          this._onComplete?.();
          statusText.setColor('#4ade80');
          statusText.setText('Task complete!');

          this._closeTimer = this._scene.time.delayedCall(CLOSE_TIME, () => {
            this.close();
          });
        } else if (accepted) {
          statusText.setColor('#4ade80');
          statusText.setText('Correct!');
        } else {
          statusText.setColor('#f87171');
          statusText.setText('Incorrect order. Start again!');
        }
      });
    });

    const closeButton = this._scene.add
      .rectangle(centerX, centerY + 285, 260, 70, 0xdc2626)
      .setStrokeStyle(2, 0xffffff)
      .setDepth(1001)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });

    const closeLabel = this._scene.add
      .text(centerX, centerY + 285, 'CLOSE TASK', {
        color: '#ffffff',
        fontSize: '30px',
        fontStyle: 'bold',
      })
      .setOrigin(0.5)
      .setDepth(1002)
      .setScrollFactor(0);

    panel.add([closeButton, closeLabel]);

    closeButton.on('pointerdown', () => {
      this.close();
    });
  }

  /**
   * Indicates whether the player has completed the task.
   */
  public get isCompleted(): boolean {
    return this._isCompleted;
  }

  /** Closes and resets Unlock Manifolds task, resetting the puzzle */
  public close(): void {
    if (!this._panel) return;
    this._closeTimer?.remove(false);
    this._closeTimer = undefined;
    this._engine.reset();
    this._panel.destroy();
    this._panel = undefined;
  }

  /** Resets the task state so it can be completed again in a new match */
  public reset(): void {
    this.close();
    this._isCompleted = false;
  }
}
