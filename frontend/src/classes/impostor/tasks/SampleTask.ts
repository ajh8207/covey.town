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
import SampleEngine, { SAMPLE_TUBES } from './SampleEngine';
import { standardPanel } from './MorePanelLayouts';
import { samplePanel } from './RemainingPanelLayouts';
const ASSETS = '/assets/ui/tasks/';
const DISPLAY_FONT = '"Courier New", Courier, monospace';
const PANEL = 'task-sample-panel';
const BUTTON = 'task-round-button';
const BUTTON_PRESSED = 'task-round-button-pressed';
const LAMP_OFF = 'task-small-lamp-off';
const LAMP_ON = 'task-small-lamp-amber';
const TEXTURE_FILES: ReadonlyArray<[string, string]> = [
  [PANEL, 'sample_panel.png'],
  [BUTTON, 'btn_big_round_idle.png'],
  [BUTTON_PRESSED, 'btn_big_round_pressed.png'],
  [LAMP_OFF, 'lamp_small_unlit.png'],
  [LAMP_ON, 'lamp_small_lit_amber.png'],
];

/** How long the panel stays after the task is done, in milliseconds. */
const CLOSE_TIME = 900;

/**
 * Inspect Sample (sample tray, art kit Job AB): start the analysis, wait 20 seconds (it keeps
 * running if the player walks away), then pick the tube that looks different.
 */
export default class SampleTask implements ShipTask {
  public readonly objectName: string;

  private _isCompleted = false;

  private readonly _scene: Phaser.Scene;

  private _frame?: TaskPanelFrame;

  private _timers: Phaser.Time.TimerEvent[] = [];

  private _stopListening?: () => void;

  private readonly _engine = new SampleEngine();

  /**
   * @param scene the ship scene
   * @param stationName the map station this task belongs to
   */
  constructor(scene: Phaser.Scene, stationName: string) {
    this._scene = scene;
    this.objectName = stationName;
  }

  /**
   * Loads the sample tray art. Call it once from the scene's preload().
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
      title: 'INSPECT SAMPLE',
      onClose: () => this.close(),
    });
    this._frame = frame;
    const { container, scale } = frame;

    const p = samplePanel;
    const displayAt = frame.onScreen(p.display);
    const display = scene.add
      .text(displayAt.x, displayAt.y, '', {
        fontFamily: DISPLAY_FONT,
        fontSize: '40px',
        fontStyle: 'bold',
        color: panelColours.amber,
      })
      .setOrigin(0.5);
    const fluid = scene.add.graphics();
    container.add([fluid, display]);
    const lamps = p.tubeX.map(x =>
      this._place(frame, { x, y: p.tubeLampY }, LAMP_OFF, p.tubeLampSize),
    );
    const button = this._place(frame, p.button, BUTTON, p.button.size)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });
    button.on('pointerdown', () => {
      if (this._engine.phase !== 'idle') return;
      button.setTexture(BUTTON_PRESSED);
      this._later(150, () => button.setTexture(BUTTON));
      this._engine.start();
    });
    let shown = '';
    const draw = () => {
      const phase = this._engine.phase;
      const key = phase + this._engine.secondsLeft;
      if (key === shown) return;
      shown = key;
      fluid.clear();
      if (phase === 'idle') display.setText('PRESS THE BUTTON TO START');
      if (phase === 'running') display.setText('ANALYSING... ' + this._engine.secondsLeft + 'S');
      if (phase === 'ready') display.setText('PICK THE ODD SAMPLE');
      const lit = phase === 'ready' || phase === 'done';
      p.tubeX.forEach((x, tube) => {
        lamps[tube].setTexture(lit ? LAMP_ON : LAMP_OFF);
        if (phase === 'idle') return;
        const fill = phase === 'running' ? 0.35 : 0.8;
        const odd = lit && tube === this._engine.oddTube;
        const level = p.tubeBottom - (p.tubeBottom - p.tubeTop) * fill;
        const top = frame.onScreen({ x: x - p.tubeWidth / 2 + 14, y: level });
        const bottom = frame.onScreen({ x: x + p.tubeWidth / 2 - 14, y: p.tubeBottom - 14 });
        fluid.fillStyle(odd ? 0xe8574a : 0x7fc8b8, 1);
        fluid.fillRoundedRect(top.x, top.y, bottom.x - top.x, bottom.y - top.y, 20 * scale);
      });
    };
    const onDown = (pointer: Phaser.Input.Pointer) => {
      if (this._engine.phase !== 'ready') return;
      const at = pointerOnPanel(scene.cameras.main, pointer);
      const tube = p.tubeX.findIndex(x => {
        const a = frame.onScreen({ x: x - p.tubeWidth / 2, y: p.tubeTop });
        const b = frame.onScreen({ x: x + p.tubeWidth / 2, y: p.tubeBottom });
        return at.x >= a.x && at.x <= b.x && at.y >= a.y && at.y <= b.y;
      });
      if (tube < 0 || tube >= SAMPLE_TUBES) return;
      if (this._engine.pick(tube)) {
        button.disableInteractive();
        draw();
        this._finish(frame, 'SAMPLE CHECKED');
      } else {
        frame.showStatus('WRONG SAMPLE. START AGAIN', panelColours.coral);
        draw();
      }
    };
    // close() can run earlier in the same update step, after which this still fires once.
    const onUpdate = () => {
      if (this._frame) draw();
    };
    draw();
    scene.input.on('pointerdown', onDown);
    scene.events.on(Phaser.Scenes.Events.UPDATE, onUpdate);
    this._stopListening = () => {
      scene.input.off('pointerdown', onDown);
      scene.events.off(Phaser.Scenes.Events.UPDATE, onUpdate);
    };
    frame.showStatus('THE ANALYSIS KEEPS RUNNING IF YOU WALK AWAY');
    sharpenPanelText(scene, container);
  }

  public get isOpen(): boolean {
    return this._frame !== undefined;
  }

  public get isCompleted(): boolean {
    return this._isCompleted;
  }

  /** Hides the panel; the task keeps its progress. */
  public close(): void {
    if (!this._frame) return;
    this._timers.forEach(timer => timer.remove(false));
    this._timers = [];
    this._stopListening?.();
    this._stopListening = undefined;
    this._scene.tweens.killTweensOf(this._frame.container.list);
    this._frame.container.destroy();
    this._frame = undefined;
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
