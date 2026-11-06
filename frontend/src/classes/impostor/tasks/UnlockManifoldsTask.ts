import Phaser from 'phaser';
import UnlockManifoldsEngine from './UnlockManifoldsEngine';
import {
  keypadDisplay,
  KEYPAD_KEY_SIZE,
  KEYPAD_KEY_SOCKETS,
  keypadLamp,
  keypadNeedle,
  KEYPAD_PANEL_HEIGHT,
  KEYPAD_PANEL_WIDTH,
  needleAngle,
  panelPointOnScreen,
  PanelPoint,
} from './KeypadPanelLayout';

const TOTAL_NUMBERS = 10;
const CLOSE_TIME = 750;

// AI assistance: the keypad art version of this panel was written with Claude Code, prompted by
// Kush; see the PR discussion. The art is the keypad panel from the Graveyard Shift art repo.

/** How wide the panel is drawn, in the ship scene's world pixels (the plain panel's old width). */
const PANEL_WIDTH = 1000;

/** How long a wrongly pressed key stays red before it goes back to idle, in milliseconds. */
const WRONG_FLASH_TIME = 550;

/** How long the needle takes to swing to a new reading, in milliseconds. */
const NEEDLE_SWING_TIME = 300;

const ASSET_PATH = '/assets/ui/tasks';

/** Texture keys of the panel art, loaded by {@link UnlockManifoldsTask.preload}. */
const textureKeys = {
  panel: 'task-keypad-panel',
  keyIdle: 'task-keypad-key-idle',
  keyCorrect: 'task-keypad-key-correct',
  keyWrong: 'task-keypad-key-wrong',
  needle: 'task-keypad-needle',
  lampUnlit: 'task-keypad-lamp-unlit',
  lampGreen: 'task-keypad-lamp-green',
  close: 'task-button-close',
};

const textureFiles: Record<string, string> = {
  [textureKeys.panel]: 'keypad_panel.png',
  [textureKeys.keyIdle]: 'keypad_key_idle.png',
  [textureKeys.keyCorrect]: 'keypad_key_correct.png',
  [textureKeys.keyWrong]: 'keypad_key_wrong.png',
  [textureKeys.needle]: 'keypad_vu_needle.png',
  [textureKeys.lampUnlit]: 'keypad_lamp_unlit.png',
  [textureKeys.lampGreen]: 'keypad_lamp_lit_green.png',
  [textureKeys.close]: 'btn_close.png',
};

const LABEL_FONT = 'Inter, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const DISPLAY_FONT = '"Courier New", Courier, monospace';
const AMBER = '#f5a54a';
const CORAL = '#e8574a';
const PLUM = '#2a1e35';
const CREAM = '#f4e6c8';

/** One key on the panel: the number it stands for and the objects that draw it. */
interface KeypadKey {
  number: number;
  image: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  /** The key image's normal scale, so the press bounce always returns to the same size. */
  scale: number;
}

export default class UnlockManifoldsTask {
  /** Map object used to identify Unlock Manifolds task */
  public readonly objectName = 'UnlockManifolds';

  /** Tracks whether the player has completed the task */
  private _isCompleted = false;

  private readonly _scene: Phaser.Scene;

  private readonly _engine = new UnlockManifoldsEngine();

  private _closeTimer?: Phaser.Time.TimerEvent;

  /** Turns a red (wrong) key back to idle; cancelled when the panel closes. */
  private _wrongFlashTimer?: Phaser.Time.TimerEvent;

  private _panel?: Phaser.GameObjects.Container;

  private _onComplete?: () => void;

  constructor(scene: Phaser.Scene, onComplete?: () => void) {
    this._scene = scene;
    this._onComplete = onComplete;
  }

  /**
   * Loads the keypad panel art. Call it from the scene's preload().
   *
   * @param scene the scene that will open the task
   */
  public static preload(scene: Phaser.Scene): void {
    Object.entries(textureFiles).forEach(([key, file]) => {
      scene.load.image(key, `${ASSET_PATH}/${file}`);
    });
  }

  public get isOpen(): boolean {
    return this._panel !== undefined;
  }

  /** Opens the Unlock Manifolds Task and initializes puzzle */
  public open(): void {
    if (this._panel || this._isCompleted) return;

    this._engine.reset();

    const scene = this._scene;
    // The game renders with pixelArt: true (nearest-neighbour sampling). This art is smooth and
    // drawn smaller than its texture, so sample it linearly or it looks jagged.
    Object.values(textureKeys).forEach(key => {
      if (scene.textures.exists(key)) {
        scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
      }
    });

    const camera = scene.cameras.main;
    const centre = { x: camera.width / 2, y: camera.height / 2 };
    const scale = PANEL_WIDTH / KEYPAD_PANEL_WIDTH;
    const panelHeight = KEYPAD_PANEL_HEIGHT * scale;
    const onScreen = (point: PanelPoint) => panelPointOnScreen(point, centre, PANEL_WIDTH);

    const panel = scene.add.container(0, 0).setDepth(1000).setScrollFactor(0);
    this._panel = panel;

    panel.add(
      scene.add
        .image(centre.x, centre.y, textureKeys.panel)
        .setDisplaySize(PANEL_WIDTH, panelHeight),
    );

    panel.add(
      scene.add
        .text(centre.x, centre.y - panelHeight / 2 - 45, 'UNLOCK MANIFOLDS', {
          fontFamily: LABEL_FONT,
          fontSize: '56px',
          fontStyle: 'bold',
          color: CREAM,
          stroke: PLUM,
          strokeThickness: 10,
        })
        .setOrigin(0.5),
    );

    const displayAt = onScreen(keypadDisplay);
    const display = scene.add
      .text(displayAt.x, displayAt.y, '', {
        fontFamily: DISPLAY_FONT,
        fontSize: '32px',
        fontStyle: 'bold',
        color: AMBER,
        align: 'center',
        wordWrap: { width: keypadDisplay.width * scale - 24 },
      })
      .setOrigin(0.5);
    const showOnDisplay = (message: string, color = AMBER) =>
      display.setColor(color).setText(message);
    showOnDisplay('PRESS 1 TO 10\nIN ORDER');

    const pivot = onScreen(keypadNeedle.pivot);
    const needle = scene.add
      .image(pivot.x, pivot.y, textureKeys.needle)
      .setOrigin(keypadNeedle.originX, keypadNeedle.originY)
      .setDisplaySize(keypadNeedle.width * scale, keypadNeedle.height * scale)
      .setAngle(needleAngle(0, TOTAL_NUMBERS));
    const swingNeedle = () => {
      scene.tweens.add({
        targets: needle,
        angle: needleAngle(this._engine.progress, TOTAL_NUMBERS),
        duration: NEEDLE_SWING_TIME,
        ease: 'Back.Out',
      });
    };

    const lampAt = onScreen(keypadLamp);
    const lamp = scene.add
      .image(lampAt.x, lampAt.y, textureKeys.lampUnlit)
      .setDisplaySize(keypadLamp.size * scale, keypadLamp.size * scale);

    panel.add([display, needle, lamp]);

    const numbers = Array.from({ length: TOTAL_NUMBERS }, (_, i) => i + 1);
    Phaser.Utils.Array.Shuffle(numbers);
    const keySize = KEYPAD_KEY_SIZE * scale;

    const keys: KeypadKey[] = numbers.map((number, index) => {
      const at = onScreen(KEYPAD_KEY_SOCKETS[index]);
      const image = scene.add
        .image(at.x, at.y, textureKeys.keyIdle)
        .setDisplaySize(keySize, keySize)
        .setDepth(1001)
        .setScrollFactor(0)
        .setInteractive({ useHandCursor: true });
      const label = scene.add
        .text(at.x, at.y, String(number), {
          fontFamily: LABEL_FONT,
          fontSize: '52px',
          fontStyle: 'bold',
          color: PLUM,
        })
        .setOrigin(0.5)
        .setDepth(1002)
        .setScrollFactor(0);
      panel.add([image, label]);
      return { number, image, label, scale: image.scaleX };
    });

    keys.forEach(key => {
      key.image.on('pointerdown', () => {
        // A key already lit green stays lit: pressing it again does nothing (the art demo's rule).
        if (this._engine.isComplete() || key.image.texture.key === textureKeys.keyCorrect) return;

        const accepted = this._engine.selectNumber(key.number);
        scene.tweens.killTweensOf(key.image);
        key.image.setScale(key.scale * 0.92);
        scene.tweens.add({ targets: key.image, scale: key.scale, duration: 160, ease: 'Back.Out' });
        swingNeedle();

        if (this._engine.isComplete()) {
          this._isCompleted = true;
          this._onComplete?.();
          key.image.setTexture(textureKeys.keyCorrect);
          lamp.setTexture(textureKeys.lampGreen);
          showOnDisplay('ACCESS\nGRANTED');

          this._closeTimer = scene.time.delayedCall(CLOSE_TIME, () => {
            this.close();
          });
        } else if (accepted) {
          key.image.setTexture(textureKeys.keyCorrect);
          showOnDisplay(`OK\nPRESS ${this._engine.nextNumber}`);
        } else {
          // The engine starts over on a wrong key, so every key goes back to idle.
          keys.forEach(other => other.image.setTexture(textureKeys.keyIdle));
          key.image.setTexture(textureKeys.keyWrong);
          showOnDisplay('WRONG KEY\nRESET', CORAL);
          this._wrongFlashTimer?.remove(false);
          this._wrongFlashTimer = scene.time.delayedCall(WRONG_FLASH_TIME, () => {
            if (key.image.texture.key === textureKeys.keyWrong) {
              key.image.setTexture(textureKeys.keyIdle);
            }
            if (this._engine.progress === 0) {
              showOnDisplay('PRESS 1 TO 10\nIN ORDER');
            }
          });
        }
      });
    });

    const closeSize = 90;
    const closeButton = scene.add
      .image(centre.x + PANEL_WIDTH / 2 - 8, centre.y - panelHeight / 2 + 8, textureKeys.close)
      .setDisplaySize(closeSize, closeSize)
      .setDepth(1001)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });
    panel.add(closeButton);

    closeButton.on('pointerdown', () => {
      this.close();
    });

    // The panel is drawn at "full size" and shrunk by the ship camera's zoom, so its text is drawn
    // at the scene's on-screen text resolution instead of the default 1, which would be resampled
    // and look blurry.
    const textResolution = this._scene.registry.get('textResolution') as number | undefined;
    if (textResolution !== undefined) {
      panel.list.forEach(child => {
        if (child instanceof Phaser.GameObjects.Text) {
          child.setResolution(textResolution);
        }
      });
    }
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
    this._wrongFlashTimer?.remove(false);
    this._wrongFlashTimer = undefined;
    this._scene.tweens.killTweensOf(this._panel.list);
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
