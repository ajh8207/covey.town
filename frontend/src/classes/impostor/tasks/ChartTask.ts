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
import { CHART_ROWS, closestOnLine, courseRows } from './ChartCourse';
import CountEngine from './CountEngine';
import { standardPanel } from './MorePanelLayouts';
import { bigScreen } from './RemainingPanelLayouts';
const ASSETS = '/assets/ui/tasks/';
const PANEL = 'task-chart-panel';
const TEXTURE_FILES: ReadonlyArray<[string, string]> = [[PANEL, 'chart_panel.png']];

/** How many waypoints the course has after the start. */
const WAYPOINTS = 4;

/** How far along a leg of the course (0 to 1) counts as reaching its waypoint. */
const REACH = 0.97;

/** How long the panel stays after the task is done, in milliseconds. */
const CLOSE_TIME = 900;

/**
 * Chart Course (star chart, art kit Job AB): drag the ship along the course through every
 * waypoint in order. The line is the boundary: the ship cannot leave it.
 */
export default class ChartTask implements ShipTask {
  public readonly objectName: string;

  private _isCompleted = false;

  private readonly _scene: Phaser.Scene;

  private _frame?: TaskPanelFrame;

  private _timers: Phaser.Time.TimerEvent[] = [];

  private _stopListening?: () => void;

  private readonly _engine = new CountEngine(WAYPOINTS);

  /**
   * @param scene the ship scene
   * @param stationName the map station this task belongs to
   */
  constructor(scene: Phaser.Scene, stationName: string) {
    this._scene = scene;
    this.objectName = stationName;
  }

  /**
   * Loads the star chart art. Call it once from the scene's preload().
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
      title: 'CHART COURSE',
      onClose: () => this.close(),
    });
    this._frame = frame;
    const { container, scale } = frame;

    this._engine.reset();
    const left = bigScreen.x + 140;
    const step = (bigScreen.width - 280) / WAYPOINTS;
    const rowHeight = (bigScreen.height - 320) / (CHART_ROWS - 1);
    const course: PanelPoint[] = courseRows(WAYPOINTS + 1).map((row, i) => ({
      x: left + i * step,
      y: bigScreen.y + 160 + row * rowHeight,
    }));
    const route = scene.add.graphics();
    const ship = scene.add.graphics();
    container.add([route, ship]);
    let shipAt = course[0];
    const draw = () => {
      route.clear();
      course.forEach((point, i) => {
        const at = frame.onScreen(point);
        if (i > 0) {
          const from = frame.onScreen(course[i - 1]);
          const done = i <= this._engine.count;
          route.lineStyle(10 * scale, done ? 0xf5a54a : 0x7fc8b8, done ? 1 : 0.45);
          route.lineBetween(from.x, from.y, at.x, at.y);
        }
        route.fillStyle(i <= this._engine.count ? 0xf5a54a : 0x7fc8b8, 1);
        route.fillCircle(at.x, at.y, 22 * scale);
      });
      ship.clear();
      const s = frame.onScreen(shipAt);
      const r = 46 * scale;
      ship.fillStyle(0x2a1e35, 1);
      ship.fillTriangle(s.x + r + 6, s.y, s.x - r, s.y - r * 0.8, s.x - r, s.y + r * 0.8);
      ship.fillStyle(0xf4e6c8, 1);
      ship.fillTriangle(s.x + r, s.y, s.x - r * 0.8, s.y - r * 0.6, s.x - r * 0.8, s.y + r * 0.6);
    };
    draw();

    const origin = frame.onScreen({ x: 0, y: 0 });
    let dragging = false;
    const onDown = (pointer: Phaser.Input.Pointer) => {
      if (this._isCompleted) return;
      const at = pointerOnPanel(scene.cameras.main, pointer);
      const s = frame.onScreen(shipAt);
      dragging = Math.hypot(s.x - at.x, s.y - at.y) <= 80 * scale;
    };
    const onMove = (pointer: Phaser.Input.Pointer) => {
      if (!dragging) return;
      const at = pointerOnPanel(scene.cameras.main, pointer);
      const wanted = { x: (at.x - origin.x) / scale, y: (at.y - origin.y) / scale };
      const leg = this._engine.count;
      const onLine = closestOnLine(wanted, course[leg], course[leg + 1]);
      shipAt = onLine.at;
      if (onLine.along >= REACH) {
        this._engine.add();
        shipAt = course[leg + 1];
        if (this._engine.isComplete()) {
          dragging = false;
          this._finish(frame, 'COURSE CHARTED');
        }
      }
      draw();
    };
    const onUp = () => {
      dragging = false;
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
    frame.showStatus('DRAG THE SHIP THROUGH EACH WAYPOINT');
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
