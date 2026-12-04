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
import CountEngine from './CountEngine';
import { standardPanel } from './MorePanelLayouts';
import { bigScreen, o2Vent } from './RemainingPanelLayouts';
// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. Sounds.
import { playShipSound } from '../audio/SoundBoard';
const ASSETS = '/assets/ui/tasks/';
const PANEL = 'task-o2-panel';
const TEXTURE_FILES: ReadonlyArray<[string, string]> = [[PANEL, 'o2_panel.png']];

/** How many leaves clog the filter. */
const LEAVES = 6;

const LEAF_COLOURS = [0x8fbf5a, 0x6f9a44, 0xb5c95a];

/** How long the panel stays after the task is done, in milliseconds. */
const CLOSE_TIME = 900;

/** One leaf, in panel pixels. */
interface Leaf {
  x: number;
  y: number;
  colour: number;
  gone: boolean;
}

/**
 * Clean O2 Filter (O2 filter, art kit Job AB): drag every leaf off the filter into the vent.
 */
export default class O2FilterTask implements ShipTask {
  public readonly objectName: string;

  private _isCompleted = false;

  private readonly _scene: Phaser.Scene;

  private _frame?: TaskPanelFrame;

  private _timers: Phaser.Time.TimerEvent[] = [];

  private _stopListening?: () => void;

  private readonly _engine = new CountEngine(LEAVES);

  /**
   * @param scene the ship scene
   * @param stationName the map station this task belongs to
   */
  constructor(scene: Phaser.Scene, stationName: string) {
    this._scene = scene;
    this.objectName = stationName;
  }

  /**
   * Loads the O2 filter art. Call it once from the scene's preload().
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
      title: 'CLEAN O2 FILTER',
      onClose: () => this.close(),
    });
    this._frame = frame;
    const { container, scale } = frame;

    this._engine.reset();
    const leaves: Leaf[] = Array.from({ length: LEAVES }, () => ({
      x: bigScreen.x + 520 + Math.random() * (bigScreen.width - 700),
      y: bigScreen.y + 140 + Math.random() * (bigScreen.height - 280),
      colour: Phaser.Utils.Array.GetRandom(LEAF_COLOURS),
      gone: false,
    }));
    const art = scene.add.graphics();
    container.add(art);
    const draw = () => {
      art.clear();
      leaves.forEach(leaf => {
        if (leaf.gone) return;
        const at = frame.onScreen(leaf);
        const w = 120 * scale;
        const h = 60 * scale;
        art.fillStyle(0x2a1e35, 1);
        art.fillEllipse(at.x, at.y, w + 10 * scale, h + 10 * scale);
        art.fillStyle(leaf.colour, 1);
        art.fillEllipse(at.x, at.y, w, h);
        art.lineStyle(4 * scale, 0x2a1e35, 0.6);
        art.lineBetween(at.x - w / 2.4, at.y, at.x + w / 2.4, at.y);
      });
    };
    draw();
    const origin = frame.onScreen({ x: 0, y: 0 });
    const toPanel = (pointer: Phaser.Input.Pointer) => {
      const at = pointerOnPanel(scene.cameras.main, pointer);
      return { x: (at.x - origin.x) / scale, y: (at.y - origin.y) / scale };
    };
    let dragging: Leaf | undefined;
    const onDown = (pointer: Phaser.Input.Pointer) => {
      if (this._isCompleted) return;
      const at = toPanel(pointer);
      dragging = leaves.find(leaf => !leaf.gone && Math.hypot(leaf.x - at.x, leaf.y - at.y) < 80);
    };
    const onMove = (pointer: Phaser.Input.Pointer) => {
      if (!dragging) return;
      const at = toPanel(pointer);
      dragging.x = at.x;
      dragging.y = at.y;
      draw();
    };
    const onUp = () => {
      const leaf = dragging;
      dragging = undefined;
      if (!leaf) return;
      const inVent =
        leaf.x >= o2Vent.x - 40 &&
        leaf.x <= o2Vent.x + o2Vent.width + 40 &&
        leaf.y >= o2Vent.y &&
        leaf.y <= o2Vent.y + o2Vent.height;
      if (inVent) {
        playShipSound(scene, 'leafSuck');
        leaf.gone = true;
        this._engine.add();
        draw();
        if (this._engine.isComplete()) {
          this._finish(frame, 'FILTER CLEAN');
        }
      }
    };
    scene.input.on('pointerdown', onDown);
    scene.input.on('pointermove', onMove);
    scene.input.on('pointerup', onUp);
    scene.input.on('pointerupoutside', onUp);
    this._stopListening = () => {
      scene.input.off('pointerdown', onDown);
      scene.input.off('pointermove', onMove);
      scene.input.off('pointerup', onUp);
      scene.input.off('pointerupoutside', onUp);
    };
    frame.showStatus('DRAG EVERY LEAF INTO THE VENT ON THE LEFT');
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
