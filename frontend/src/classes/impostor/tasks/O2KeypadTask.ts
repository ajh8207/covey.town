// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import Phaser from 'phaser';
import O2KeypadEngine, { O2_CODE_LENGTH } from './O2KeypadEngine';
import { standardPanel } from './MorePanelLayouts';
import { ShipTask } from './ShipTask';
import {
  createTaskPanelFrame,
  panelColours,
  sharpenPanelText,
  smoothTextures,
  TaskPanelFrame,
} from './TaskPanelFrame';
// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. Sounds.
import { playShipSound } from '../audio/SoundBoard';
import { keySemitones } from '../audio/TaskSounds';

const ASSETS = '/assets/ui/tasks/';
const PANEL = 'task-o2keypad-panel';
const KEY_IDLE = 'task-square-idle';
const KEY_CORRECT = 'task-square-correct';
const KEY_WRONG = 'task-square-wrong';
const TEXTURE_FILES: ReadonlyArray<[string, string]> = [
  [PANEL, 'o2keypad_panel.png'],
  [KEY_IDLE, 'btn_square_idle.png'],
  [KEY_CORRECT, 'btn_square_correct.png'],
  [KEY_WRONG, 'btn_square_wrong.png'],
];
const DISPLAY_FONT = '"Courier New", Courier, monospace';
const NOTE_FONT = '"Comic Sans MS", "Segoe Print", "Courier New", cursive';

/** Key centres (panel pixels, panels5.json Job AC), the labels on them, and the key size. */
const KEY_X = [1290, 1500, 1710];
const KEY_Y = [600, 800, 1000, 1200];
const KEY_LABELS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'CLEAR', '0', 'OK'];
const KEY_SIZE = 170;

/** The code display and the paper note (panel pixels, panels5.json Job AC). */
const displayAt = { x: 1500, y: 410 };
const noteAt = { x: 560, y: 760, rotateDegrees: -4 };

/** How long the panel stays after the right code, and a wrong-code message, in milliseconds. */
const CLOSE_TIME = 900;
const WRONG_MS = 800;

/**
 * One O2 keypad (O2 sabotage fix; there is one in O2 and one in Admin): type the code written on
 * the note and press OK. Until Nick's sabotage system exists it can be played like a task.
 */
export default class O2KeypadTask implements ShipTask {
  /** The map station this keypad belongs to. */
  public readonly objectName: string;

  private _isCompleted = false;

  private readonly _scene: Phaser.Scene;

  private _frame?: TaskPanelFrame;

  private _timers: Phaser.Time.TimerEvent[] = [];

  private readonly _engine: O2KeypadEngine;

  /**
   * @param scene the ship scene
   * @param stationName the map station this keypad belongs to
   * @param code the current O2 sabotage's code, shared by both keypads
   */
  constructor(scene: Phaser.Scene, stationName: string, code: () => string) {
    this._scene = scene;
    this.objectName = stationName;
    this._engine = new O2KeypadEngine(code);
  }

  /**
   * Loads the O2 keypad art. Call it once from the scene's preload().
   *
   * @param scene the scene that will open the task
   */
  public static preload(scene: Phaser.Scene): void {
    TEXTURE_FILES.forEach(([key, file]) => scene.load.image(key, ASSETS + file));
  }

  public get isOpen(): boolean {
    return this._frame !== undefined;
  }

  public get isCompleted(): boolean {
    return this._isCompleted;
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
      title: 'O2: ENTER THE CODE',
      onClose: () => this.close(),
    });
    this._frame = frame;
    const { container, scale } = frame;

    const note = frame.onScreen(noteAt);
    const noteText = scene.add
      .text(note.x, note.y - 60 * scale, "TODAY'S CODE\n\n" + this._engine.code, {
        fontFamily: NOTE_FONT,
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#2a1e35',
        align: 'center',
      })
      .setOrigin(0.5)
      .setAngle(noteAt.rotateDegrees);
    const screenAt = frame.onScreen(displayAt);
    const display = scene.add
      .text(screenAt.x, screenAt.y, '', {
        fontFamily: DISPLAY_FONT,
        fontSize: '40px',
        fontStyle: 'bold',
        color: panelColours.amber,
      })
      .setOrigin(0.5);
    const showTyped = () =>
      display
        .setColor(panelColours.amber)
        .setText(this._engine.typed.padEnd(O2_CODE_LENGTH, '_').split('').join(' '));
    showTyped();
    container.add([noteText, display]);

    KEY_LABELS.forEach((label, index) => {
      const at = frame.onScreen({ x: KEY_X[index % 3], y: KEY_Y[Math.floor(index / 3)] });
      const key = scene.add
        .image(at.x, at.y, KEY_IDLE)
        .setDisplaySize(KEY_SIZE * scale, KEY_SIZE * scale)
        .setScrollFactor(0)
        .setInteractive({ useHandCursor: true });
      const text = scene.add
        .text(at.x, at.y, label, {
          fontFamily: DISPLAY_FONT,
          fontSize: label === 'CLEAR' ? '19px' : label === 'OK' ? '28px' : '46px',
          fontStyle: 'bold',
          color: '#2a1e35',
        })
        .setOrigin(0.5);
      container.add([key, text]);
      key.on('pointerdown', () => {
        if (this._isCompleted) return;
        playShipSound(scene, label === 'OK' ? 'boop' : 'beep', { semitones: keySemitones(label) });
        if (label === 'CLEAR') {
          this._engine.clear();
          showTyped();
          return;
        }
        if (label !== 'OK') {
          this._engine.press(label);
          showTyped();
          return;
        }
        if (this._engine.submit()) {
          this._isCompleted = true;
          key.setTexture(KEY_CORRECT);
          display.setText('O2 OK');
          frame.showStatus('O2 RESTORED HERE', panelColours.amber);
          this._timers.push(scene.time.delayedCall(CLOSE_TIME, () => this.close()));
        } else {
          key.setTexture(KEY_WRONG);
          playShipSound(scene, 'taskFail');
          display.setColor(panelColours.coral).setText('WRONG CODE');
          this._timers.push(
            scene.time.delayedCall(WRONG_MS, () => {
              key.setTexture(KEY_IDLE);
              if (this._frame) showTyped();
            }),
          );
        }
      });
    });

    frame.showStatus('TYPE THE CODE FROM THE NOTE, THEN PRESS OK');
    sharpenPanelText(scene, container);
  }

  /** Hides the panel; the keypad gets a new code next time. */
  public close(): void {
    if (!this._frame) return;
    this._timers.forEach(timer => timer.remove(false));
    this._timers = [];
    this._engine.reset();
    this._frame.container.destroy();
    this._frame = undefined;
  }
}
