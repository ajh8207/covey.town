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
import DistributorEngine from './DistributorEngine';
import { standardPanel } from './MorePanelLayouts';
import { distributorPanel } from './RemainingPanelLayouts';
const ASSETS = '/assets/ui/tasks/';
const PANEL = 'task-distributor-panel';
const BUTTON = 'task-round-button';
const BUTTON_PRESSED = 'task-round-button-pressed';
const LAMP_OFF = 'task-small-lamp-off';
const LAMP_ON = 'task-small-lamp-seafoam';
const TEXTURE_FILES: ReadonlyArray<[string, string]> = [
  [PANEL, 'distributor_panel.png'],
  [BUTTON, 'btn_big_round_idle.png'],
  [BUTTON_PRESSED, 'btn_big_round_pressed.png'],
  [LAMP_OFF, 'lamp_small_unlit.png'],
  [LAMP_ON, 'lamp_small_lit_seafoam.png'],
];

/** How long the panel stays after the task is done, in milliseconds. */
const CLOSE_TIME = 900;

/**
 * Calibrate Distributor (distributor panel, art kit Job AB): each dial's mark spins; press the
 * dial's button as the mark passes the top.
 */
export default class DistributorTask implements ShipTask {
  public readonly objectName: string;

  private _isCompleted = false;

  private readonly _scene: Phaser.Scene;

  private _frame?: TaskPanelFrame;

  private _timers: Phaser.Time.TimerEvent[] = [];

  private _stopListening?: () => void;

  private readonly _engine = new DistributorEngine();

  /**
   * @param scene the ship scene
   * @param stationName the map station this task belongs to
   */
  constructor(scene: Phaser.Scene, stationName: string) {
    this._scene = scene;
    this.objectName = stationName;
  }

  /**
   * Loads the distributor panel art. Call it once from the scene's preload().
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
      title: 'CALIBRATE DISTRIBUTOR',
      onClose: () => this.close(),
    });
    this._frame = frame;
    const { container, scale } = frame;

    this._engine.reset();
    const startedAt = scene.time.now;
    const p = distributorPanel;
    const marks = scene.add.graphics();
    container.add(marks);
    const lamps = p.dialX.map(x =>
      this._place(frame, { x: x + p.lampOffsetX, y: p.lampY }, LAMP_OFF, p.lampSize),
    );
    const buttons = p.dialX.map((x, ring) => {
      const button = this._place(frame, { x, y: p.buttonY }, BUTTON, p.buttonSize)
        .setScrollFactor(0)
        .setInteractive({ useHandCursor: true });
      button.on('pointerdown', () => {
        if (this._isCompleted) return;
        button.setTexture(BUTTON_PRESSED);
        this._later(150, () => button.setTexture(BUTTON));
        if (this._engine.press(ring, scene.time.now - startedAt)) {
          lamps[ring].setTexture(LAMP_ON);
          button.disableInteractive();
          if (this._engine.isComplete()) {
            this._finish(frame, 'DISTRIBUTOR CALIBRATED');
          }
        } else {
          frame.showStatus('MISSED: PRESS WHEN THE MARK IS AT THE TOP', panelColours.coral);
        }
      });
      return button;
    });
    const draw = () => {
      marks.clear();
      p.dialX.forEach((x, ring) => {
        const centre = frame.onScreen({ x, y: p.dialY });
        const r = p.dialRadius * scale;
        const s = scale;
        marks.fillStyle(0x7fc8b8, 1);
        marks.fillTriangle(
          centre.x,
          centre.y - r - 34 * s,
          centre.x - 16 * s,
          centre.y - r - 60 * s,
          centre.x + 16 * s,
          centre.y - r - 60 * s,
        );
        const radians = (this._engine.angle(ring, scene.time.now - startedAt) * Math.PI) / 180;
        const tip = { x: centre.x + r * Math.sin(radians), y: centre.y - r * Math.cos(radians) };
        const colour = this._engine.isLocked(ring) ? 0x7fc8b8 : 0xf5a54a;
        marks.fillStyle(colour, 1);
        marks.fillCircle(tip.x, tip.y, 26 * s);
        marks.lineStyle(10 * s, colour, 1);
        marks.lineBetween(centre.x, centre.y, tip.x, tip.y);
      });
    };
    const onUpdate = () => {
      if (!this._isCompleted) draw();
    };
    draw();
    scene.events.on(Phaser.Scenes.Events.UPDATE, onUpdate);
    this._stopListening = () => scene.events.off(Phaser.Scenes.Events.UPDATE, onUpdate);
    container.bringToTop(marks);
    buttons.forEach(button => container.bringToTop(button));
    frame.showStatus('PRESS EACH BUTTON WHEN ITS MARK IS AT THE TOP');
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
