// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import Phaser from 'phaser';
import { PanelPoint } from './PanelGeometry';
import { ShipTask } from './ShipTask';
import {
  createTaskPanelFrame,
  panelColours,
  pointerOnPanel,
  sharpenPanelText,
  smoothTextures,
  TaskPanelFrame,
} from './TaskPanelFrame';
import ShieldsEngine from './ShieldsEngine';
import { standardPanel } from './MorePanelLayouts';
import { SHIELD_HEX_RADIUS, SHIELD_HEXES } from './RemainingPanelLayouts';
// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. Sounds.
import { playShipSound } from '../audio/SoundBoard';
import { cellSemitones } from '../audio/TaskSounds';
const ASSETS = '/assets/ui/tasks/';
const PANEL = 'task-shields-panel';
const TEXTURE_FILES: ReadonlyArray<[string, string]> = [[PANEL, 'shields_panel.png']];

/** How long the panel stays after the task is done, in milliseconds. */
const CLOSE_TIME = 900;

/**
 * Prime Shields (shields panel, art kit Job AB): tap every red hexagon until all of them glow.
 */
export default class ShieldsTask implements ShipTask {
  public readonly objectName: string;

  private _isCompleted = false;

  private readonly _scene: Phaser.Scene;

  private _frame?: TaskPanelFrame;

  private _timers: Phaser.Time.TimerEvent[] = [];

  private _stopListening?: () => void;

  private readonly _engine = new ShieldsEngine();

  /**
   * @param scene the ship scene
   * @param stationName the map station this task belongs to
   */
  constructor(scene: Phaser.Scene, stationName: string) {
    this._scene = scene;
    this.objectName = stationName;
  }

  /**
   * Loads the shields panel art. Call it once from the scene's preload().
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
      title: 'PRIME SHIELDS',
      onClose: () => this.close(),
    });
    this._frame = frame;
    const { container, scale } = frame;

    this._engine.reset();
    const centres = SHIELD_HEXES.map(hex => frame.onScreen(hex));
    const radius = (SHIELD_HEX_RADIUS - 14) * scale;
    const cells = scene.add.graphics();
    container.add(cells);
    const draw = () => {
      cells.clear();
      centres.forEach((at, cell) => {
        const points = [0, 1, 2, 3, 4, 5].map(k => ({
          x: at.x + radius * Math.cos((Math.PI / 3) * k - Math.PI / 2),
          y: at.y + radius * Math.sin((Math.PI / 3) * k - Math.PI / 2),
        }));
        cells.fillStyle(this._engine.isPrimed(cell) ? 0x7fc8b8 : 0xe8574a, 0.9);
        cells.fillPoints(points, true);
      });
    };
    draw();
    const onDown = (pointer: Phaser.Input.Pointer) => {
      if (this._isCompleted) return;
      const at = pointerOnPanel(scene.cameras.main, pointer);
      const cell = centres.findIndex(c => Math.hypot(c.x - at.x, c.y - at.y) <= radius * 0.9);
      if (cell < 0) return;
      playShipSound(scene, 'boop', { semitones: cellSemitones(cell) });
      this._engine.prime(cell);
      draw();
      if (this._engine.isComplete()) {
        this._finish(frame, 'SHIELDS PRIMED');
      }
    };
    scene.input.on('pointerdown', onDown);
    this._stopListening = () => scene.input.off('pointerdown', onDown);
    frame.showStatus('TAP EVERY RED CELL');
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
