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
import AlignEngine from './AlignEngine';
import { standardPanel } from './MorePanelLayouts';
import { thrusters } from './RemainingPanelLayouts';
const ASSETS = '/assets/ui/tasks/';
const PANEL = 'task-thrusters-panel';
const KNOB = 'task-slider-knob';
const MARKER = 'task-thrust-marker';
const TEXTURE_FILES: ReadonlyArray<[string, string]> = [
  [PANEL, 'thrusters_panel.png'],
  [KNOB, 'slider_knob.png'],
  [MARKER, 'thrust_marker.png'],
];

/** How long the panel stays after the task is done, in milliseconds. */
const CLOSE_TIME = 900;

/**
 * Align Engine Output (thrusters panel, art kit Job D): drag the slider until the engine's output
 * marker sits on the dashed target line, then let go.
 */
export default class AlignTask implements ShipTask {
  public readonly objectName: string;

  private _isCompleted = false;

  private readonly _scene: Phaser.Scene;

  private _frame?: TaskPanelFrame;

  private _timers: Phaser.Time.TimerEvent[] = [];

  private _stopListening?: () => void;

  private readonly _engine = new AlignEngine();

  /**
   * @param scene the ship scene
   * @param stationName the map station this task belongs to
   */
  constructor(scene: Phaser.Scene, stationName: string) {
    this._scene = scene;
    this.objectName = stationName;
  }

  /**
   * Loads the thrusters panel art. Call it once from the scene's preload().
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
      title: 'ALIGN ENGINE OUTPUT',
      onClose: () => this.close(),
    });
    this._frame = frame;
    const { container, scale } = frame;

    this._engine.reset();
    const marker = this._place(
      frame,
      { x: thrusters.marker.x, y: thrusters.targetY },
      MARKER,
      thrusters.markerSize.width,
      thrusters.markerSize.height,
    );
    const knob = this._place(
      frame,
      { x: thrusters.knobX, y: thrusters.targetY },
      KNOB,
      thrusters.knob.width,
      thrusters.knob.height,
    )
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });
    const lineY = frame.onScreen({ x: 0, y: thrusters.targetY }).y;
    const show = () => {
      marker.y = lineY + this._engine.offset * thrusters.markerTravel * scale;
      knob.y = lineY + this._engine.offset * thrusters.knobTravel * scale;
    };
    show();
    container.bringToTop(knob);

    let dragging = false;
    knob.on('pointerdown', () => {
      dragging = !this._isCompleted;
    });
    const onMove = (pointer: Phaser.Input.Pointer) => {
      if (!dragging) return;
      const at = pointerOnPanel(scene.cameras.main, pointer);
      this._engine.move((at.y - lineY) / (thrusters.knobTravel * scale));
      show();
    };
    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      if (this._engine.release()) {
        knob.disableInteractive();
        this._finish(frame, 'OUTPUT ALIGNED');
      } else {
        frame.showStatus('NOT YET: PUT THE MARKER ON THE DASHED LINE', panelColours.coral);
      }
    };
    scene.input.on('pointermove', onMove);
    scene.input.on('pointerup', onUp);
    scene.input.on('pointerupoutside', onUp);
    this._stopListening = () => {
      scene.input.off('pointermove', onMove);
      scene.input.off('pointerup', onUp);
      scene.input.off('pointerupoutside', onUp);
    };
    frame.showStatus('SLIDE THE LEVER UNTIL THE MARKER MEETS THE LINE');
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
