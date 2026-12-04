// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. The art is the
// tape transfer panel from the Graveyard Shift art repo (Job C).
import Phaser from 'phaser';
import DownloadDataEngine from './DownloadDataEngine';
import { ShipTask } from './ShipTask';
import {
  TAPE_NEEDLE_PEAK_DEGREES,
  TAPE_NEEDLE_REST_DEGREES,
  tapeBigButton,
  tapeNeedle,
  tapePanel,
  tapePowerLamp,
  tapeProgressBar,
  tapeReels,
} from './TapePanelLayout';
import {
  createTaskPanelFrame,
  panelColours,
  sharpenPanelText,
  smoothTextures,
  TaskPanelFrame,
} from './TaskPanelFrame';
// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. Sounds.
import { playShipSound } from '../audio/SoundBoard';
import { ProgressTicks } from '../audio/TaskSounds';

const ASSET_PATH = '/assets/ui/tasks';
const PANEL_TEXTURE = 'task-tape-panel';
const REEL_FULL_TEXTURE = 'task-tape-reel-full';
const REEL_EMPTY_TEXTURE = 'task-tape-reel-empty';
const BUTTON_TEXTURE = 'task-tape-button';
const BUTTON_PRESSED_TEXTURE = 'task-tape-button-pressed';
const NEEDLE_TEXTURE = 'task-tape-needle';
const LAMP_UNLIT_TEXTURE = 'task-lamp-unlit';
const LAMP_AMBER_TEXTURE = 'task-lamp-amber';
const LAMP_GREEN_TEXTURE = 'task-lamp-green';

/** How fast the reels turn while the tape runs, in degrees per millisecond. */
const REEL_SPEED = 0.36;

/** How long the panel stays after the transfer finishes, in milliseconds. */
const CLOSE_TIME = 1000;

/** The station whose console is an upload panel (Admin); every other one downloads. */
const UPLOAD_STATION = 'DownloadData3';

/**
 * The Download Data task: press the big button and wait while the tape winds from one reel to the
 * other. One instance per DownloadData station on the map; the Admin one is labelled as an upload.
 */
export default class DownloadDataTask implements ShipTask {
  /** The map station this task belongs to, e.g. DownloadData2. */
  public readonly objectName: string;

  private _isCompleted = false;

  private readonly _scene: Phaser.Scene;

  private readonly _engine = new DownloadDataEngine();

  private _frame?: TaskPanelFrame;

  private _timers: Phaser.Time.TimerEvent[] = [];

  private _stopListening?: () => void;

  /**
   * @param scene the ship scene
   * @param stationName the map station this task belongs to
   */
  constructor(scene: Phaser.Scene, stationName: string) {
    this._scene = scene;
    this.objectName = stationName;
  }

  /**
   * Loads the tape panel art. Call it once from the scene's preload().
   *
   * @param scene the scene that will open the task
   */
  public static preload(scene: Phaser.Scene): void {
    scene.load.image(PANEL_TEXTURE, `${ASSET_PATH}/tape_panel.png`);
    scene.load.image(REEL_FULL_TEXTURE, `${ASSET_PATH}/reel_full.png`);
    scene.load.image(REEL_EMPTY_TEXTURE, `${ASSET_PATH}/reel_empty.png`);
    scene.load.image(BUTTON_TEXTURE, `${ASSET_PATH}/btn_big_amber.png`);
    scene.load.image(BUTTON_PRESSED_TEXTURE, `${ASSET_PATH}/btn_big_amber_pressed.png`);
    scene.load.image(NEEDLE_TEXTURE, `${ASSET_PATH}/vu_needle.png`);
    scene.load.image(LAMP_UNLIT_TEXTURE, `${ASSET_PATH}/lamp_unlit.png`);
    scene.load.image(LAMP_AMBER_TEXTURE, `${ASSET_PATH}/lamp_lit_amber.png`);
    scene.load.image(LAMP_GREEN_TEXTURE, `${ASSET_PATH}/lamp_lit_green.png`);
  }

  public get isOpen(): boolean {
    return this._frame !== undefined;
  }

  public get isCompleted(): boolean {
    return this._isCompleted;
  }

  /** Whether this station is the upload half of the pair (it needs a finished download first). */
  public get isUpload(): boolean {
    return this.objectName === UPLOAD_STATION;
  }

  public open(): void {
    if (this._frame || this._isCompleted) return;
    this._engine.reset();

    const scene = this._scene;
    smoothTextures(scene, [
      PANEL_TEXTURE,
      REEL_FULL_TEXTURE,
      REEL_EMPTY_TEXTURE,
      BUTTON_TEXTURE,
      BUTTON_PRESSED_TEXTURE,
      NEEDLE_TEXTURE,
      LAMP_UNLIT_TEXTURE,
      LAMP_AMBER_TEXTURE,
      LAMP_GREEN_TEXTURE,
    ]);
    const verb = this.isUpload ? 'UPLOAD' : 'DOWNLOAD';
    const frame = createTaskPanelFrame(scene, {
      panelTexture: PANEL_TEXTURE,
      panel: tapePanel,
      title: `${verb} DATA`,
      onClose: () => this.close(),
    });
    this._frame = frame;
    const { container, scale } = frame;

    const reelSize = tapeReels.size * scale;
    const leftAt = frame.onScreen(tapeReels.left);
    const rightAt = frame.onScreen(tapeReels.right);
    const leftReel = scene.add
      .image(leftAt.x, leftAt.y, REEL_FULL_TEXTURE)
      .setDisplaySize(reelSize, reelSize);
    const rightReel = scene.add
      .image(rightAt.x, rightAt.y, REEL_EMPTY_TEXTURE)
      .setDisplaySize(reelSize, reelSize);

    const lampAt = frame.onScreen(tapePowerLamp);
    const lampSize = tapePowerLamp.size * scale;
    const powerLamp = scene.add
      .image(lampAt.x, lampAt.y, LAMP_UNLIT_TEXTURE)
      .setDisplaySize(lampSize, lampSize);

    const pivot = frame.onScreen(tapeNeedle.pivot);
    const needle = scene.add
      .image(pivot.x, pivot.y, NEEDLE_TEXTURE)
      .setOrigin(tapeNeedle.originX, tapeNeedle.originY)
      .setDisplaySize(tapeNeedle.width * scale, tapeNeedle.height * scale)
      .setAngle(TAPE_NEEDLE_REST_DEGREES);

    const bar = scene.add.graphics();
    const barTopLeft = frame.onScreen({
      x: tapeProgressBar.x - tapeProgressBar.width / 2,
      y: tapeProgressBar.y - tapeProgressBar.height / 2,
    });
    const barHeight = tapeProgressBar.height * scale;
    const drawBar = (progress: number) => {
      bar.clear();
      const width = tapeProgressBar.width * scale * progress;
      if (width <= 0) return;
      bar.fillStyle(0xf5a54a, 1);
      bar.fillRoundedRect(
        barTopLeft.x,
        barTopLeft.y,
        width,
        barHeight,
        Math.min(barHeight / 2, width / 2, 7),
      );
    };

    const buttonAt = frame.onScreen(tapeBigButton);
    const buttonSize = tapeBigButton.size * scale;
    const button = scene.add
      .image(buttonAt.x, buttonAt.y, BUTTON_TEXTURE)
      .setDisplaySize(buttonSize, buttonSize)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });
    button.on('pointerdown', () => {
      if (this._engine.start()) {
        playShipSound(scene, 'press');
        button.setTexture(BUTTON_PRESSED_TEXTURE);
        powerLamp.setTexture(LAMP_AMBER_TEXTURE);
      }
    });

    container.add([leftReel, rightReel, powerLamp, needle, bar, button]);
    frame.showStatus('PRESS THE BUTTON TO START');

    let finished = false;
    const ticks = new ProgressTicks(10);
    const onUpdate = (time: number, delta: number) => {
      if (finished || (!this._engine.isRunning && !this._engine.isComplete())) return;
      const progress = this._engine.progress();
      leftReel.angle += delta * REEL_SPEED;
      rightReel.angle += delta * REEL_SPEED;
      if (progress >= 0.5 && leftReel.texture.key === REEL_FULL_TEXTURE) {
        leftReel.setTexture(REEL_EMPTY_TEXTURE);
        rightReel.setTexture(REEL_FULL_TEXTURE);
      }
      // The VU needle jitters around the middle of the meter while data flows.
      const level = 0.4 + 0.22 * Math.sin(time / 90) + 0.1 * Math.sin(time / 37);
      needle.setAngle(
        TAPE_NEEDLE_REST_DEGREES + (TAPE_NEEDLE_PEAK_DEGREES - TAPE_NEEDLE_REST_DEGREES) * level,
      );
      drawBar(progress);
      if (ticks.crossed(progress)) playShipSound(scene, 'tick');
      frame.showStatus(`${verb}ING ${Math.floor(progress * 100)}%`);
      if (this._engine.isComplete()) {
        finished = true;
        this._isCompleted = true;
        needle.setAngle(TAPE_NEEDLE_REST_DEGREES);
        button.setTexture(BUTTON_TEXTURE).disableInteractive();
        powerLamp.setTexture(LAMP_GREEN_TEXTURE);
        frame.showStatus(`${verb} COMPLETE`, panelColours.amber);
        this._timers.push(scene.time.delayedCall(CLOSE_TIME, () => this.close()));
      }
    };
    scene.events.on(Phaser.Scenes.Events.UPDATE, onUpdate);
    this._stopListening = () => scene.events.off(Phaser.Scenes.Events.UPDATE, onUpdate);

    sharpenPanelText(scene, container);
  }

  /** Hides the panel; a transfer that did not finish is lost and starts over next time. */
  public close(): void {
    if (!this._frame) return;
    this._timers.forEach(timer => timer.remove(false));
    this._timers = [];
    this._stopListening?.();
    this._stopListening = undefined;
    this._engine.reset();
    this._scene.tweens.killTweensOf(this._frame.container.list);
    this._frame.container.destroy();
    this._frame = undefined;
  }
}
