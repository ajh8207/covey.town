// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import Phaser from 'phaser';
import { PanelPoint } from './PanelGeometry';
import { ShipTask } from './ShipTask';
import {
  createTaskPanelFrame,
  panelColours,
  sharpenPanelText,
  smoothTextures,
  TaskPanelFrame,
} from './TaskPanelFrame';
import HoldEngine from './HoldEngine';
import {
  cornerPowerLamp,
  fuelButton,
  fuelDisplay,
  fuelTank,
  standardPanel,
} from './MorePanelLayouts';

const ASSETS = '/assets/ui/tasks/';
const PANEL = 'task-fuel-panel';
const BUTTON = 'task-fuel-button';
const BUTTON_PRESSED = 'task-fuel-button-pressed';
const SMALL_OFF = 'task-small-lamp-off';
const SMALL_AMBER = 'task-small-lamp-amber';
const TEXTURE_FILES: ReadonlyArray<[string, string]> = [
  [PANEL, 'fuel_panel.png'],
  [BUTTON, 'btn_big_amber.png'],
  [BUTTON_PRESSED, 'btn_big_amber_pressed.png'],
  [SMALL_OFF, 'lamp_small_unlit.png'],
  [SMALL_AMBER, 'lamp_small_lit_amber.png'],
];
const DISPLAY_FONT = '"Courier New", Courier, monospace';

/** How long the button must be held to fill up, in milliseconds. */
const FILL_TIME_MS = 3000;

/** How long the panel stays after it is full, in milliseconds. */
const CLOSE_TIME = 900;

/** Which half of the fuel pair a station is: fill the can in Storage, or fuel an engine. */
export type FuelStep = 'can' | 'engine';

/**
 * The Fuel tasks (fuel panel, art kit Job AA): hold the big button until the tank is full. In
 * Storage it fills the fuel can; at an engine it fuels the engine, which needs a full can first.
 */
export default class FuelTask implements ShipTask {
  public readonly objectName: string;

  private _isCompleted = false;

  private readonly _scene: Phaser.Scene;

  private _frame?: TaskPanelFrame;

  private _timers: Phaser.Time.TimerEvent[] = [];

  private _stopListening?: () => void;

  /** Which half of the fuel pair this station is. */
  public readonly step: FuelStep;

  private readonly _engine = new HoldEngine(FILL_TIME_MS);

  /**
   * @param scene the ship scene
   * @param stationName the map station this task belongs to
   * @param step 'can' for the Storage station, 'engine' for an engine
   */
  constructor(scene: Phaser.Scene, stationName: string, step: FuelStep) {
    this._scene = scene;
    this.objectName = stationName;
    this.step = step;
  }

  /**
   * Loads the fuel panel art. Call it once from the scene's preload().
   *
   * @param scene the scene that will open the task
   */
  public static preload(scene: Phaser.Scene): void {
    TEXTURE_FILES.forEach(([key, file]) => scene.load.image(key, ASSETS + file));
  }

  public open(): void {
    if (this._frame || this._isCompleted) return;
    this._engine.reset();
    const scene = this._scene;
    smoothTextures(
      scene,
      TEXTURE_FILES.map(([key]) => key),
    );
    const isCan = this.step === 'can';
    const frame = createTaskPanelFrame(scene, {
      panelTexture: PANEL,
      panel: standardPanel,
      title: isCan ? 'FILL FUEL CAN' : 'FUEL ENGINE',
      onClose: () => this.close(),
    });
    this._frame = frame;
    const { container, scale } = frame;

    const fuel = scene.add.graphics();
    const tankBottom = frame.onScreen({ x: fuelTank.x, y: fuelTank.y + fuelTank.height });
    const fullHeight = (fuelTank.y + fuelTank.height - fuelTank.fullY) * scale;
    const tankWidth = fuelTank.width * scale;
    const drawFuel = (progress: number) => {
      fuel.clear();
      const height = fullHeight * progress;
      if (height <= 0) return;
      fuel.fillStyle(0xf5a54a, 1);
      fuel.fillRect(tankBottom.x, tankBottom.y - height, tankWidth, height);
      fuel.fillStyle(0xffd28a, 1);
      fuel.fillRect(
        tankBottom.x,
        tankBottom.y - height,
        tankWidth,
        Math.min(height, 8 * scale + 2),
      );
    };

    const displayAt = frame.onScreen(fuelDisplay);
    const display = scene.add
      .text(displayAt.x, displayAt.y, '', {
        fontFamily: DISPLAY_FONT,
        fontSize: '40px',
        fontStyle: 'bold',
        color: panelColours.amber,
        align: 'center',
      })
      .setOrigin(0.5);
    display.setText(isCan ? 'HOLD TO FILL' : 'HOLD TO FUEL');

    const power = this._place(frame, cornerPowerLamp, SMALL_OFF, cornerPowerLamp.size);
    const button = this._place(frame, fuelButton, BUTTON, fuelButton.size)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });
    container.add([fuel, display]);
    container.bringToTop(button);

    let finished = false;
    button.on('pointerdown', () => {
      if (finished) return;
      this._engine.hold();
      button.setTexture(BUTTON_PRESSED);
    });
    const letGo = () => {
      this._engine.release();
      if (!finished) button.setTexture(BUTTON);
    };
    const onUpdate = () => {
      if (finished) return;
      const progress = this._engine.progress();
      drawFuel(progress);
      if (this._engine.isHeld) {
        display.setText((isCan ? 'FILLING ' : 'FUELING ') + Math.floor(progress * 100) + '%');
      }
      if (this._engine.isComplete()) {
        finished = true;
        this._isCompleted = true;
        this._engine.release();
        button.setTexture(BUTTON).disableInteractive();
        power.setTexture(SMALL_AMBER);
        display.setText(isCan ? 'CAN FULL' : 'ENGINE FUELED');
        frame.showStatus(isCan ? 'NOW FUEL THE ENGINES' : 'ENGINE FUELED', panelColours.amber);
        this._later(CLOSE_TIME, () => this.close());
      }
    };
    scene.input.on('pointerup', letGo);
    scene.input.on('pointerupoutside', letGo);
    scene.events.on(Phaser.Scenes.Events.UPDATE, onUpdate);
    this._stopListening = () => {
      scene.input.off('pointerup', letGo);
      scene.input.off('pointerupoutside', letGo);
      scene.events.off(Phaser.Scenes.Events.UPDATE, onUpdate);
    };
    frame.showStatus('HOLD THE BUTTON UNTIL THE TANK IS FULL');
    sharpenPanelText(scene, container);
  }

  public get isOpen(): boolean {
    return this._frame !== undefined;
  }

  public get isCompleted(): boolean {
    return this._isCompleted;
  }

  /** Hides the panel and starts the task over. */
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

  private _later(delayMs: number, callback: () => void): void {
    this._timers.push(this._scene.time.delayedCall(delayMs, callback));
  }

  private _place(frame: TaskPanelFrame, at: PanelPoint, texture: string, size: number) {
    const point = frame.onScreen(at);
    const image = this._scene.add
      .image(point.x, point.y, texture)
      .setDisplaySize(size * frame.scale, size * frame.scale);
    frame.container.add(image);
    return image;
  }
}
