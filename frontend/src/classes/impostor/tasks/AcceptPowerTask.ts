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
import CountEngine from './CountEngine';
import { standardPanel } from './MorePanelLayouts';
import { outletPanel } from './RemainingPanelLayouts';
// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. Sounds.
import { playShipSound } from '../audio/SoundBoard';
const ASSETS = '/assets/ui/tasks/';
const PANEL = 'task-outlet-panel';
const SWITCH_UP = 'task-switch-up';
const SWITCH_DOWN = 'task-switch-down';
const LAMP_OFF = 'task-lamp-unlit';
const LAMP_ON = 'task-lamp-green';
const TEXTURE_FILES: ReadonlyArray<[string, string]> = [
  [PANEL, 'outlet_panel.png'],
  [SWITCH_UP, 'switch_up.png'],
  [SWITCH_DOWN, 'switch_down.png'],
  [LAMP_OFF, 'lamp_unlit.png'],
  [LAMP_ON, 'lamp_lit_green.png'],
];

/** How long each meter bar takes to light, in milliseconds. */
const BAR_MS = 90;

/** How long the panel stays after the task is done, in milliseconds. */
const CLOSE_TIME = 900;

/**
 * Accept Diverted Power, step 2 (power outlet, art kit Job AB): flip the switch to take the power
 * sent from Electrical. Only the outlet in the room the switchboard picked is ready.
 */
export default class AcceptPowerTask implements ShipTask {
  public readonly objectName: string;

  private _isCompleted = false;

  private readonly _scene: Phaser.Scene;

  private _frame?: TaskPanelFrame;

  private _timers: Phaser.Time.TimerEvent[] = [];

  private _stopListening?: () => void;

  /** The room this outlet is in (Weapons, Shields or Security). */
  public readonly room: string;

  private readonly _engine = new CountEngine(1);

  /**
   * @param scene the ship scene
   * @param stationName the map station this task belongs to
   * @param room the room this outlet is in
   */
  constructor(scene: Phaser.Scene, stationName: string, room: string) {
    this._scene = scene;
    this.objectName = stationName;
    this.room = room;
  }

  /**
   * Loads the power outlet panel art. Call it once from the scene's preload().
   *
   * @param scene the scene that will open the task
   */
  public static preload(scene: Phaser.Scene): void {
    TEXTURE_FILES.forEach(([key, file]) => scene.load.image(key, ASSETS + file));
  }

  public open(): void {
    if (this._frame || this._isCompleted) return;
    const scene = this._scene;
    smoothTextures(
      scene,
      TEXTURE_FILES.map(([key]) => key),
    );
    const frame = createTaskPanelFrame(scene, {
      panelTexture: PANEL,
      panel: standardPanel,
      title: 'ACCEPT DIVERTED POWER',
      onClose: () => this.close(),
    });
    this._frame = frame;
    const { container, scale } = frame;

    const meter = scene.add.graphics();
    container.add(meter);
    const lamp = this._place(frame, outletPanel.lamp, LAMP_OFF, outletPanel.lamp.size);
    const lever = this._place(
      frame,
      outletPanel.switchAt,
      SWITCH_DOWN,
      outletPanel.switchAt.width,
      outletPanel.switchAt.height,
    )
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });
    const m = outletPanel.meter;
    lever.on('pointerdown', () => {
      if (this._engine.isComplete()) return;
      playShipSound(scene, 'lever');
      this._engine.add();
      lever.setTexture(SWITCH_UP).disableInteractive();
      for (let bar = 0; bar < m.count; bar += 1) {
        this._later(BAR_MS * (bar + 1), () => {
          const at = frame.onScreen({ x: m.x, y: m.y + (m.count - 1 - bar) * m.step });
          meter.fillStyle(0xf5a54a, 1);
          meter.fillRoundedRect(at.x, at.y, m.width * scale, m.barHeight * scale, 8 * scale);
        });
      }
      this._later(BAR_MS * (m.count + 1), () => {
        lamp.setTexture(LAMP_ON);
        this._finish(frame, 'POWER ACCEPTED IN ' + this.room.toUpperCase());
      });
    });
    frame.showStatus('FLIP THE SWITCH TO ACCEPT THE POWER');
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
    this._scene.tweens.killTweensOf(this._frame.container.list);
    this._frame.container.destroy();
    this._frame = undefined;
    this._engine.reset();
  }

  private _later(delayMs: number, callback: () => void): void {
    this._timers.push(this._scene.time.delayedCall(delayMs, callback));
  }

  private _place(
    frame: TaskPanelFrame,
    at: PanelPoint,
    texture: string,
    width: number,
    height = width,
  ): Phaser.GameObjects.Image {
    const point = frame.onScreen(at);
    const image = this._scene.add
      .image(point.x, point.y, texture)
      .setDisplaySize(width * frame.scale, height * frame.scale);
    frame.container.add(image);
    return image;
  }

  private _finish(frame: TaskPanelFrame, message: string): void {
    this._isCompleted = true;
    frame.showStatus(message, panelColours.amber);
    this._later(CLOSE_TIME, () => this.close());
  }
}
