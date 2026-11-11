// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. The data it
// shows (the crew's task count and each player's own tasks with their stations) is what Arthur's
// TaskManager hands out in #30; this draws it in the ship's art-kit style.
import Phaser from 'phaser';
import { KIT_BODY_FONT, KIT_DISPLAY_FONT, bakeTexture } from './KitStyle';
import { TaskLine } from './TaskHudState';

/** Everything is drawn in these pixels, then scaled to the screen (as the crew counter). */
const DRAW_SCALE = 0.5;

/** Space from the screen's edge, at the base window size. */
const SCREEN_MARGIN = 16;

/** Text is drawn large and scaled down, so it stays sharp. */
const TEXT_RESOLUTION = 2;

/** The crew's task bar, along the top of the screen. */
const BAR_WIDTH = 660;
const BAR_HEIGHT = 86;
const TRACK_X = 18;
const TRACK_Y = 46;
const TRACK_WIDTH = BAR_WIDTH - TRACK_X * 2;
const TRACK_HEIGHT = 26;

/** The task list, in the top left corner. */
const LIST_WIDTH = 580;
const LIST_PAD = 20;
const LIST_TITLE_HEIGHT = 46;
const LINE_HEIGHT = 40;

/** Colours from the art kit. */
const INK = 0x2a1e35;
const NIGHT = 0x1b1730;
const GLASS = 0x2e6a6e;
const AMBER = 0xf5a54a;
const BAR_GREEN = 0x44d17a;
const CREAM_TEXT = '#f4e6c8';
const SEAFOAM_TEXT = '#7fc8b8';
const CORAL_TEXT = '#e8574a';
const DONE_TEXT = '#5fe08a';

/** What the task HUD shows this frame. */
export interface TaskHudView {
  /** This player's task list */
  lines: ReadonlyArray<TaskLine>;
  /** Whether this player is an Impostor (their list is only for pretending) */
  impostor: boolean;
  /** How full the crew's task bar is, from 0 to 1 */
  share: number;
}

/**
 * The task HUD in a match: the crew's task bar along the top of the screen, which fills by one
 * task's share whenever anyone finishes a task, and this player's own task list floating in the
 * top left corner, each finished task turning green. Drawn only again when something changes.
 */
export default class TaskHud {
  private readonly _scene: Phaser.Scene;

  private readonly _renderScale: number;

  private readonly _bar: Phaser.GameObjects.Container;

  private readonly _fill: Phaser.GameObjects.Image;

  private readonly _percent: Phaser.GameObjects.Text;

  private readonly _list: Phaser.GameObjects.Container;

  /** How full the bar is drawn now; it slides to the real share. */
  private readonly _shown = { value: 0 };

  private _share = -1;

  private _listKey = '';

  /**
   * @param scene the ship scene
   * @param renderScale how much larger than the base size the scene draws on this screen
   */
  public constructor(scene: Phaser.Scene, renderScale: number) {
    this._scene = scene;
    this._renderScale = renderScale;
    const linear = Phaser.Textures.FilterMode.LINEAR;
    const edge = 4;
    const plate = bakeTexture(
      scene,
      'task-bar-plate',
      BAR_WIDTH + edge * 2,
      BAR_HEIGHT + edge * 2,
      linear,
      pen => {
        pen.fillStyle(INK, 0.94);
        pen.fillRoundedRect(edge, edge, BAR_WIDTH, BAR_HEIGHT, 20);
        pen.lineStyle(5, AMBER, 1);
        pen.strokeRoundedRect(edge, edge, BAR_WIDTH, BAR_HEIGHT, 20);
        pen.fillStyle(NIGHT, 1);
        pen.fillRoundedRect(edge + TRACK_X, edge + TRACK_Y, TRACK_WIDTH, TRACK_HEIGHT, 10);
      },
    );
    const fill = bakeTexture(scene, 'task-bar-fill', TRACK_WIDTH, TRACK_HEIGHT, linear, pen => {
      pen.fillStyle(0xffffff, 1);
      pen.fillRoundedRect(0, 0, TRACK_WIDTH, TRACK_HEIGHT, 10);
    });
    this._fill = scene.add
      .image(TRACK_X, TRACK_Y, fill)
      .setOrigin(0, 0)
      .setTint(BAR_GREEN)
      .setCrop(0, 0, 0, TRACK_HEIGHT);
    const label = scene.add.text(TRACK_X, 10, 'TOTAL TASKS COMPLETED', {
      fontFamily: KIT_DISPLAY_FONT,
      fontSize: '22px',
      color: CREAM_TEXT,
      resolution: TEXT_RESOLUTION,
    });
    this._percent = scene.add
      .text(BAR_WIDTH - TRACK_X, 10, '0%', {
        fontFamily: KIT_DISPLAY_FONT,
        fontSize: '22px',
        color: SEAFOAM_TEXT,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(1, 0);
    this._bar = scene.add
      .container(0, 0, [
        scene.add.image(-edge, -edge, plate).setOrigin(0, 0),
        this._fill,
        label,
        this._percent,
      ])
      .setScrollFactor(0)
      .setDepth(880)
      .setVisible(false);
    this._list = scene.add.container(0, 0).setScrollFactor(0).setDepth(880).setVisible(false);
  }

  /**
   * Shows what this frame needs, or hides the HUD outside a match.
   *
   * @param view what to show, or undefined to hide it
   */
  public update(view: TaskHudView | undefined): void {
    if (!this._bar.scene) {
      return;
    }
    this._bar.setVisible(view !== undefined);
    this._list.setVisible(view !== undefined);
    if (!view) {
      return;
    }
    if (view.share !== this._share) {
      this._slideBarTo(view.share, this._share >= 0);
      this._share = view.share;
    }
    const key = JSON.stringify([view.impostor, view.lines]);
    if (key !== this._listKey) {
      this._listKey = key;
      this._drawList(view);
    }
  }

  /**
   * Keeps the bar along the top middle of the view and the list in the top left corner, at a
   * fixed on-screen size (converted back by the camera zoom, as for the crew counter). On a narrow
   * window the bar moves right so it never covers the list.
   */
  public place(): void {
    if (!this._bar.scene || !this._bar.visible) {
      return;
    }
    const camera = this._scene.cameras.main;
    const { zoom } = camera;
    const middleX = camera.width / 2;
    const middleY = camera.height / 2;
    const scale = DRAW_SCALE * this._renderScale;
    const margin = SCREEN_MARGIN * this._renderScale;
    const toWorld = (screenX: number, screenY: number) => ({
      x: middleX + (screenX - middleX) / zoom,
      y: middleY + (screenY - middleY) / zoom,
    });
    const list = toWorld(margin, margin);
    this._list.setPosition(list.x, list.y).setScale(scale / zoom);
    const listRight = margin + LIST_WIDTH * scale + margin;
    const barX = Math.max((camera.width - BAR_WIDTH * scale) / 2, listRight);
    const bar = toWorld(barX, margin);
    this._bar.setPosition(bar.x, bar.y).setScale(scale / zoom);
  }

  /** Removes the HUD from the scene. */
  public destroy(): void {
    this._scene.tweens.killTweensOf(this._shown);
    this._bar.destroy();
    this._list.destroy();
  }

  /** Slides the bar to a new share; a rise flashes it, so a finished task is noticed. */
  private _slideBarTo(share: number, animate: boolean): void {
    const draw = () => {
      this._fill.setCrop(0, 0, TRACK_WIDTH * this._shown.value, TRACK_HEIGHT);
      this._percent.setText(`${Math.round(this._shown.value * 100)}%`);
    };
    this._scene.tweens.killTweensOf(this._shown);
    if (!animate) {
      this._shown.value = share;
      draw();
      return;
    }
    if (share > this._shown.value) {
      this._scene.tweens.add({
        targets: this._fill,
        alpha: { from: 0.45, to: 1 },
        duration: 260,
        yoyo: true,
        repeat: 1,
      });
    }
    this._scene.tweens.add({
      targets: this._shown,
      value: share,
      duration: 650,
      ease: 'Cubic.Out',
      onUpdate: draw,
      onComplete: draw,
    });
  }

  /** Draws the task list again: a panel sized to the lines, the title, and one text per line. */
  private _drawList(view: TaskHudView): void {
    this._list.removeAll(true);
    const rows = view.lines.length + (view.impostor ? 1 : 0);
    const height = LIST_PAD * 2 + LIST_TITLE_HEIGHT + Math.max(1, rows) * LINE_HEIGHT;
    const edge = 4;
    const panel = bakeTexture(
      this._scene,
      `task-list-panel-${rows}`,
      LIST_WIDTH + edge * 2,
      height + edge * 2,
      Phaser.Textures.FilterMode.LINEAR,
      pen => {
        pen.fillStyle(INK, 0.86);
        pen.fillRoundedRect(edge, edge, LIST_WIDTH, height, 18);
        pen.lineStyle(4, GLASS, 1);
        pen.strokeRoundedRect(edge, edge, LIST_WIDTH, height, 18);
      },
    );
    const text = (y: number, words: string, colour: string, display = false) =>
      this._scene.add.text(LIST_PAD, y, words, {
        fontFamily: display ? KIT_DISPLAY_FONT : KIT_BODY_FONT,
        fontSize: '24px',
        fontStyle: display ? 'normal' : 'bold',
        color: colour,
        resolution: TEXT_RESOLUTION,
        fixedWidth: LIST_WIDTH - LIST_PAD * 2,
      });
    const title = view.impostor ? 'FAKE TASKS' : 'TASKS';
    const items: Phaser.GameObjects.GameObject[] = [
      this._scene.add.image(-edge, -edge, panel).setOrigin(0, 0),
      text(LIST_PAD, title, view.impostor ? CORAL_TEXT : SEAFOAM_TEXT, true),
    ];
    let y = LIST_PAD + LIST_TITLE_HEIGHT;
    if (view.impostor) {
      items.push(text(y, 'Sabotage and kill the crew.', CORAL_TEXT));
      y += LINE_HEIGHT;
    }
    if (view.lines.length === 0 && !view.impostor) {
      items.push(text(y, 'No tasks yet', CREAM_TEXT));
    }
    view.lines.forEach(line => {
      const words = `${line.done ? '✓ ' : ''}${line.text}`;
      items.push(text(y, words, line.done ? DONE_TEXT : CREAM_TEXT));
      y += LINE_HEIGHT;
    });
    this._list.add(items);
  }
}
