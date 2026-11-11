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
import DivertEngine, { POWER_ROOMS } from './DivertEngine';
import { standardPanel } from './MorePanelLayouts';
import { divertPanel } from './RemainingPanelLayouts';
const ASSETS = '/assets/ui/tasks/';
const DISPLAY_FONT = '"Courier New", Courier, monospace';
const PANEL = 'task-divert-panel';
const KNOB = 'task-slider-knob';
const TEXTURE_FILES: ReadonlyArray<[string, string]> = [
  [PANEL, 'divert_panel.png'],
  [KNOB, 'slider_knob.png'],
];

/** How long the panel stays after the task is done, in milliseconds. */
const CLOSE_TIME = 900;

/**
 * Divert Power, step 1 (power sliders, art kit Job AB): push the live room's slider to the top.
 * In a match the room is the one the server picked for this player; in the lobby it is random.
 * Only that room's outlet (step 2, AcceptPowerTask) becomes ready.
 */
export default class DivertPowerTask implements ShipTask {
  public readonly objectName: string;

  private _isCompleted = false;

  private readonly _scene: Phaser.Scene;

  private _frame?: TaskPanelFrame;

  private _timers: Phaser.Time.TimerEvent[] = [];

  private _stopListening?: () => void;

  private _madeEngine?: DivertEngine;

  private readonly _chosenRoom?: () => string | undefined;

  /** The room the power goes to; its outlet is step 2. */
  public get targetRoom(): string {
    return this._engine.targetRoom;
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * @param scene the ship scene
   * @param stationName the map station this task belongs to
   * @param chosenRoom optional: the room the server picked for this player (in a match), read
   * the first time the room is needed. Left out, or giving no room, the room is random (the
   * lobby's practice tasks).
   */
  constructor(scene: Phaser.Scene, stationName: string, chosenRoom?: () => string | undefined) {
    this._scene = scene;
    this.objectName = stationName;
    this._chosenRoom = chosenRoom;
  }

  /** The slider rules, made on first use so a room picked by the server has arrived by then. */
  private get _engine(): DivertEngine {
    if (!this._madeEngine) {
      const wanted = POWER_ROOMS.indexOf(this._chosenRoom?.() ?? '');
      const target = wanted >= 0 ? wanted : Math.floor(Math.random() * POWER_ROOMS.length);
      this._madeEngine = new DivertEngine(target);
    }
    return this._madeEngine;
  }

  /**
   * Loads the power slider panel art. Call it once from the scene's preload().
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
      title: 'DIVERT POWER',
      onClose: () => this.close(),
    });
    this._frame = frame;
    const { container } = frame;

    const displayAt = frame.onScreen(divertPanel.display);
    const display = scene.add
      .text(displayAt.x, displayAt.y, 'DIVERT POWER TO ' + this.targetRoom.toUpperCase(), {
        fontFamily: DISPLAY_FONT,
        fontSize: '40px',
        fontStyle: 'bold',
        color: panelColours.amber,
      })
      .setOrigin(0.5);
    container.add(display);
    const top = frame.onScreen({ x: 0, y: divertPanel.topY }).y;
    const bottom = frame.onScreen({ x: 0, y: divertPanel.bottomY }).y;
    const knobs = divertPanel.trackX.map((x, slider) => {
      const label = frame.onScreen({ x, y: divertPanel.labelY });
      container.add(
        scene.add
          .text(label.x, label.y, POWER_ROOMS[slider].toUpperCase(), {
            fontFamily: DISPLAY_FONT,
            fontSize: '30px',
            fontStyle: 'bold',
            color: slider === this._engine.target ? '#2a1e35' : '#8a7a6a',
          })
          .setOrigin(0.5),
      );
      return this._place(
        frame,
        { x, y: divertPanel.bottomY },
        KNOB,
        divertPanel.knob.width,
        divertPanel.knob.height,
      )
        .setScrollFactor(0)
        .setInteractive({ useHandCursor: true });
    });

    let dragging: number | undefined;
    knobs.forEach((knob, slider) => {
      knob.on('pointerdown', () => {
        if (this._isCompleted) return;
        if (slider !== this._engine.target) {
          frame.showStatus('THAT ROOM DOES NOT NEED POWER', panelColours.coral);
          return;
        }
        dragging = slider;
      });
    });
    const onMove = (pointer: Phaser.Input.Pointer) => {
      if (dragging === undefined) return;
      const at = pointerOnPanel(scene.cameras.main, pointer);
      const level = (bottom - at.y) / (bottom - top);
      this._engine.push(dragging, level);
      knobs[dragging].y = bottom - this._engine.level * (bottom - top);
      if (this._engine.isComplete()) {
        dragging = undefined;
        this._finish(frame, 'POWER SENT. ACCEPT IT IN ' + this.targetRoom.toUpperCase());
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
    frame.showStatus('PUSH THE ' + this.targetRoom.toUpperCase() + ' SLIDER ALL THE WAY UP');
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
