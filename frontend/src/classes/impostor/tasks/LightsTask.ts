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
import LightsEngine, { LIGHT_SWITCH_COUNT } from './LightsEngine';
import {
  cornerPowerLamp,
  LIGHT_LAMPS,
  LIGHT_SWITCHES,
  lightParts,
  standardPanel,
} from './MorePanelLayouts';
// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. Sounds.
import { playShipSound } from '../audio/SoundBoard';

const ASSETS = '/assets/ui/tasks/';
const PANEL = 'task-lights-panel';
const SWITCH_UP = 'task-switch-up';
const SWITCH_DOWN = 'task-switch-down';
const LAMP_OFF = 'task-lights-lamp-off';
const LAMP_ON = 'task-lights-lamp-on';
const SMALL_OFF = 'task-small-lamp-off';
const SMALL_AMBER = 'task-small-lamp-amber';
const TEXTURE_FILES: ReadonlyArray<[string, string]> = [
  [PANEL, 'lights_panel.png'],
  [SWITCH_UP, 'switch_up.png'],
  [SWITCH_DOWN, 'switch_down.png'],
  [LAMP_OFF, 'lamp_unlit.png'],
  [LAMP_ON, 'lamp_lit_amber.png'],
  [SMALL_OFF, 'lamp_small_unlit.png'],
  [SMALL_AMBER, 'lamp_small_lit_amber.png'],
];

/** How long the panel stays after the lights are back, in milliseconds. */
const CLOSE_TIME = 900;

/**
 * The Fix Lights panel (light switches, art kit Job AA): flip the switches until every one is up
 * and every lamp is lit. It is a sabotage fix; until sabotage exists it can be played like a task.
 */
export default class LightsTask implements ShipTask {
  public readonly objectName: string;

  private _isCompleted = false;

  private readonly _scene: Phaser.Scene;

  private _frame?: TaskPanelFrame;

  private _timers: Phaser.Time.TimerEvent[] = [];

  private _stopListening?: () => void;

  private readonly _engine = new LightsEngine();

  /**
   * @param scene the ship scene
   * @param stationName the map station this task belongs to
   */
  constructor(scene: Phaser.Scene, stationName: string) {
    this._scene = scene;
    this.objectName = stationName;
  }

  /**
   * Loads the light switch panel art. Call it once from the scene's preload().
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
    const frame = createTaskPanelFrame(scene, {
      panelTexture: PANEL,
      panel: standardPanel,
      title: 'FIX LIGHTS',
      onClose: () => this.close(),
    });
    this._frame = frame;
    const { scale } = frame;
    const lamps = LIGHT_LAMPS.map(at => this._place(frame, at, LAMP_OFF, lightParts.lamp));
    const power = this._place(frame, cornerPowerLamp, SMALL_OFF, cornerPowerLamp.size);
    const switches: Phaser.GameObjects.Image[] = [];
    const refresh = () => {
      for (let i = 0; i < LIGHT_SWITCH_COUNT; i += 1) {
        const up = this._engine.isUp(i);
        switches[i].setTexture(up ? SWITCH_UP : SWITCH_DOWN);
        lamps[i].setTexture(up ? LAMP_ON : LAMP_OFF);
      }
    };
    LIGHT_SWITCHES.forEach((at, index) => {
      const point = frame.onScreen(at);
      const image = scene.add
        .image(point.x, point.y, SWITCH_DOWN)
        .setDisplaySize(lightParts.switchWidth * scale, lightParts.switchHeight * scale)
        .setScrollFactor(0)
        .setInteractive({ useHandCursor: true });
      frame.container.add(image);
      switches.push(image);
      image.on('pointerdown', () => {
        playShipSound(scene, 'toggle');
        this._engine.toggle(index);
        refresh();
        if (this._engine.isComplete() && !this._isCompleted) {
          this._isCompleted = true;
          switches.forEach(each => each.disableInteractive());
          power.setTexture(SMALL_AMBER);
          frame.showStatus('LIGHTS FIXED', panelColours.amber);
          this._later(CLOSE_TIME, () => this.close());
        }
      });
    });
    refresh();
    frame.showStatus('FLIP EVERY SWITCH UP');
    sharpenPanelText(scene, frame.container);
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
