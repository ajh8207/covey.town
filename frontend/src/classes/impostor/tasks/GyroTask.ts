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
import GyroEngine from './GyroEngine';
import { standardPanel } from './MorePanelLayouts';
import { gyro } from './RemainingPanelLayouts';
const ASSETS = '/assets/ui/tasks/';
const PANEL = 'task-gyro-panel';
const BEAD = 'task-gyro-bead';
const BEAD_LOCKED = 'task-gyro-bead-locked';
const TEXTURE_FILES: ReadonlyArray<[string, string]> = [
  [PANEL, 'gyro_panel.png'],
  [BEAD, 'gyro_bead.png'],
  [BEAD_LOCKED, 'gyro_bead_locked.png'],
];

/** How long the panel stays after the task is done, in milliseconds. */
const CLOSE_TIME = 900;

/**
 * Stabilize Steering (gyro panel, art kit Job D): drag each ring's bead round to that ring's notch,
 * where it locks.
 */
export default class GyroTask implements ShipTask {
  public readonly objectName: string;

  private _isCompleted = false;

  private readonly _scene: Phaser.Scene;

  private _frame?: TaskPanelFrame;

  private _timers: Phaser.Time.TimerEvent[] = [];

  private _stopListening?: () => void;

  private readonly _engine = new GyroEngine(gyro.notches);

  /**
   * @param scene the ship scene
   * @param stationName the map station this task belongs to
   */
  constructor(scene: Phaser.Scene, stationName: string) {
    this._scene = scene;
    this.objectName = stationName;
  }

  /**
   * Loads the gyro panel art. Call it once from the scene's preload().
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
      title: 'STABILIZE STEERING',
      onClose: () => this.close(),
    });
    this._frame = frame;
    const { container, scale } = frame;

    this._engine.reset();
    const centre = frame.onScreen(gyro.centre);
    const beadAt = (ring: number) => {
      const radians = (this._engine.angle(ring) * Math.PI) / 180;
      const r = gyro.radii[ring] * scale;
      return { x: centre.x + r * Math.sin(radians), y: centre.y - r * Math.cos(radians) };
    };
    const beads = gyro.radii.map((_, ring) => {
      const at = beadAt(ring);
      const bead = scene.add
        .image(at.x, at.y, BEAD)
        .setDisplaySize(gyro.bead * scale, gyro.bead * scale)
        .setScrollFactor(0)
        .setInteractive({ useHandCursor: true });
      container.add(bead);
      return bead;
    });

    let dragging: number | undefined;
    beads.forEach((bead, ring) => {
      bead.on('pointerdown', () => {
        if (!this._engine.isLocked(ring)) dragging = ring;
      });
    });
    const onMove = (pointer: Phaser.Input.Pointer) => {
      if (dragging === undefined) return;
      const ring = dragging;
      const at = pointerOnPanel(scene.cameras.main, pointer);
      const degrees = (Math.atan2(at.x - centre.x, centre.y - at.y) * 180) / Math.PI;
      this._engine.turn(ring, degrees);
      const placed = beadAt(ring);
      beads[ring].setPosition(placed.x, placed.y);
      if (this._engine.isLocked(ring)) {
        dragging = undefined;
        beads[ring].setTexture(BEAD_LOCKED).disableInteractive();
        if (this._engine.isComplete()) {
          this._finish(frame, 'STEERING STABLE');
        }
      }
    };
    const onUp = () => {
      dragging = undefined;
    };
    scene.input.on('pointermove', onMove);
    scene.input.on('pointerup', onUp);
    scene.input.on('pointerupoutside', onUp);
    this._stopListening = () => {
      scene.input.off('pointermove', onMove);
      scene.input.off('pointerup', onUp);
      scene.input.off('pointerupoutside', onUp);
    };
    frame.showStatus('DRAG EACH BEAD ROUND TO THE NOTCH IN ITS RING');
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
