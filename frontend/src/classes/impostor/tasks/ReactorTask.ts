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
import ReactorEngine, { REACTOR_STAGES } from './ReactorEngine';
import {
  cornerPowerLamp,
  REACTOR_BUTTONS,
  REACTOR_LAMPS,
  REACTOR_STAGE_LAMPS,
  reactorParts,
  standardPanel,
} from './MorePanelLayouts';
// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. Sounds.
import { playShipSound } from '../audio/SoundBoard';
import { cellSemitones } from '../audio/TaskSounds';

const ASSETS = '/assets/ui/tasks/';
const PANEL = 'task-memory-panel';
const LAMP_OFF = 'task-round-lamp-off';
const LAMP_ON = 'task-round-lamp-on';
const BUTTON_IDLE = 'task-square-idle';
const BUTTON_CORRECT = 'task-square-correct';
const BUTTON_WRONG = 'task-square-wrong';
const SMALL_OFF = 'task-small-lamp-off';
const SMALL_SEAFOAM = 'task-small-lamp-seafoam';
const SMALL_AMBER = 'task-small-lamp-amber';
const TEXTURE_FILES: ReadonlyArray<[string, string]> = [
  [PANEL, 'memory_panel.png'],
  [LAMP_OFF, 'lamp_round_unlit.png'],
  [LAMP_ON, 'lamp_round_lit.png'],
  [BUTTON_IDLE, 'btn_square_idle.png'],
  [BUTTON_CORRECT, 'btn_square_correct.png'],
  [BUTTON_WRONG, 'btn_square_wrong.png'],
  [SMALL_OFF, 'lamp_small_unlit.png'],
  [SMALL_SEAFOAM, 'lamp_small_lit_seafoam.png'],
  [SMALL_AMBER, 'lamp_small_lit_amber.png'],
];

/** How long each lamp of the pattern stays lit, and the gap after it, in milliseconds. */
const FLASH_ON_MS = 450;
const FLASH_GAP_MS = 220;

/** Pause before a pattern starts, and before the next stage, in milliseconds. */
const LEAD_IN_MS = 450;
const NEXT_STAGE_MS = 700;

/** How long a wrong button stays red before the pattern is shown again, in milliseconds. */
const WRONG_MS = 900;

/** How long a pressed button flashes green, in milliseconds. */
const PRESS_FLASH_MS = 200;

/** How long the panel stays after the reactor starts, in milliseconds. */
const CLOSE_TIME = 1000;

/** The objects of an open panel that change while playing. */
interface ReactorParts {
  lamps: Phaser.GameObjects.Image[];
  buttons: Phaser.GameObjects.Image[];
  stageLamps: Phaser.GameObjects.Image[];
  power: Phaser.GameObjects.Image;
}

/**
 * The Start Reactor task (memory panel, art kit Job D): the left lamps flash a pattern and the
 * player repeats it on the right buttons, one more step each of five stages.
 */
export default class ReactorTask implements ShipTask {
  public readonly objectName: string;

  private _isCompleted = false;

  private readonly _scene: Phaser.Scene;

  private _frame?: TaskPanelFrame;

  private _timers: Phaser.Time.TimerEvent[] = [];

  private _stopListening?: () => void;

  private readonly _engine = new ReactorEngine();

  private _parts?: ReactorParts;

  private _acceptingInput = false;

  /**
   * @param scene the ship scene
   * @param stationName the map station this task belongs to
   */
  constructor(scene: Phaser.Scene, stationName: string) {
    this._scene = scene;
    this.objectName = stationName;
  }

  /**
   * Loads the memory panel art. Call it once from the scene's preload().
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
      title: 'START REACTOR',
      onClose: () => this.close(),
    });
    this._frame = frame;
    const lamps = REACTOR_LAMPS.map(at => this._place(frame, at, LAMP_OFF, reactorParts.lamp));
    const stageLamps = REACTOR_STAGE_LAMPS.map(at =>
      this._place(frame, at, SMALL_OFF, reactorParts.stageLamp),
    );
    const power = this._place(frame, cornerPowerLamp, SMALL_OFF, cornerPowerLamp.size);
    const buttons = REACTOR_BUTTONS.map((at, cell) => {
      const button = this._place(frame, at, BUTTON_IDLE, reactorParts.button)
        .setScrollFactor(0)
        .setInteractive({ useHandCursor: true });
      button.on('pointerdown', () => this._press(cell));
      return button;
    });
    this._parts = { lamps, buttons, stageLamps, power };
    sharpenPanelText(scene, frame.container);
    this._showStage();
  }

  /** Flashes the current stage's pattern, then lets the player repeat it. */
  private _showStage(): void {
    const parts = this._parts;
    const frame = this._frame;
    if (!parts || !frame) return;
    this._acceptingInput = false;
    frame.showStatus('WATCH THE LIGHTS');
    const pattern = this._engine.stagePattern;
    pattern.forEach((cell, step) => {
      const start = LEAD_IN_MS + step * (FLASH_ON_MS + FLASH_GAP_MS);
      this._later(start, () => {
        parts.lamps[cell].setTexture(LAMP_ON);
        playShipSound(this._scene, 'beep', { semitones: cellSemitones(cell) });
      });
      this._later(start + FLASH_ON_MS, () => parts.lamps[cell].setTexture(LAMP_OFF));
    });
    this._later(LEAD_IN_MS + pattern.length * (FLASH_ON_MS + FLASH_GAP_MS), () => {
      this._acceptingInput = true;
      frame.showStatus('REPEAT THE PATTERN');
    });
  }

  private _press(cell: number): void {
    const parts = this._parts;
    const frame = this._frame;
    if (!this._acceptingInput || !parts || !frame) return;
    const button = parts.buttons[cell];
    const result = this._engine.press(cell);
    if (result === 'wrong') {
      this._acceptingInput = false;
      button.setTexture(BUTTON_WRONG);
      frame.showStatus('WRONG. WATCH AGAIN', panelColours.coral);
      this._later(WRONG_MS, () => {
        button.setTexture(BUTTON_IDLE);
        this._showStage();
      });
      return;
    }
    button.setTexture(BUTTON_CORRECT);
    playShipSound(this._scene, 'beep', { semitones: cellSemitones(cell) });
    this._later(PRESS_FLASH_MS, () => button.setTexture(BUTTON_IDLE));
    if (result === 'correct') return;

    this._acceptingInput = false;
    const stagesDone = this._engine.stage - 1;
    parts.stageLamps.forEach((lamp, i) =>
      lamp.setTexture(i < stagesDone ? SMALL_SEAFOAM : SMALL_OFF),
    );
    if (result === 'complete') {
      this._isCompleted = true;
      parts.power.setTexture(SMALL_AMBER);
      frame.showStatus('REACTOR STARTED', panelColours.amber);
      this._later(CLOSE_TIME, () => this.close());
      return;
    }
    frame.showStatus('STAGE ' + stagesDone + ' OF ' + REACTOR_STAGES + ' DONE');
    this._later(NEXT_STAGE_MS, () => this._showStage());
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
