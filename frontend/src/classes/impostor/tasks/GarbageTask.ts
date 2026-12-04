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
import HoldEngine from './HoldEngine';
import { cornerPowerLamp, garbageChute, garbageLever, standardPanel } from './MorePanelLayouts';
// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. Sounds.
import { playShipSound } from '../audio/SoundBoard';

const ASSETS = '/assets/ui/tasks/';
const PANEL = 'task-garbage-panel';
const HANDLE = 'task-lever-handle';
const SMALL_OFF = 'task-small-lamp-off';
const SMALL_AMBER = 'task-small-lamp-amber';

/** How many garbage pieces the art has (garbage_0.png to garbage_8.png). */
export const GARBAGE_PIECES = 9;

/**
 * The texture key of one garbage piece; the ship scene uses them too, for the float-out.
 *
 * @param piece which piece, any whole number (it wraps round)
 * @returns the texture key
 */
export function garbageTexture(piece: number): string {
  return 'task-garbage-' + (piece % GARBAGE_PIECES);
}

const TEXTURE_FILES: ReadonlyArray<[string, string]> = [
  [PANEL, 'garbage_panel.png'],
  [HANDLE, 'lever_handle.png'],
  [SMALL_OFF, 'lamp_small_unlit.png'],
  [SMALL_AMBER, 'lamp_small_lit_amber.png'],
  ...Array.from({ length: GARBAGE_PIECES }, (_, i): [string, string] => [
    garbageTexture(i),
    'garbage_' + i + '.png',
  ]),
];

/** How long the lever must be held down to empty the chute, in milliseconds. */
const EMPTY_TIME_MS = 2000;

/** How many bits of debris lie in the chute. */
const DEBRIS_COUNT = 14;

/** How fast debris falls while the hatch is open, in panel pixels per millisecond. */
const FALL_SPEED = 0.9;

/** How long the panel stays after the chute is empty, in milliseconds. */
const CLOSE_TIME = 900;

/** One bit of debris: where it is (panel pixels), its size and the image that draws it. */
interface Debris extends PanelPoint {
  size: number;
  image: Phaser.GameObjects.Image;
}

/**
 * The Empty Garbage task (garbage chute panel, art kit Job AA): pull the lever down and hold it;
 * the hatch opens and the garbage falls out. Used for the Cafeteria and O2 chutes (step 1) and
 * the Storage hatch (step 2).
 */
export default class GarbageTask implements ShipTask {
  public readonly objectName: string;

  private _isCompleted = false;

  private readonly _scene: Phaser.Scene;

  private _frame?: TaskPanelFrame;

  private _timers: Phaser.Time.TimerEvent[] = [];

  private _stopListening?: () => void;

  private readonly _engine = new HoldEngine(EMPTY_TIME_MS);

  private readonly _title: string;

  private readonly _onEmptied?: () => void;

  /**
   * @param scene the ship scene
   * @param stationName the map station this task belongs to
   * @param title the panel title (the O2 chute says EMPTY CHUTE)
   * @param onEmptied called once when the chute is emptied (the Storage hatch uses it to throw the
   *   garbage out of the ship)
   */
  constructor(
    scene: Phaser.Scene,
    stationName: string,
    title = 'EMPTY GARBAGE',
    onEmptied?: () => void,
  ) {
    this._scene = scene;
    this.objectName = stationName;
    this._title = title;
    this._onEmptied = onEmptied;
  }

  /**
   * Loads the garbage panel art and the garbage pieces. Call it once from the scene's preload().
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
      title: this._title,
      onClose: () => this.close(),
    });
    this._frame = frame;
    const { container, scale } = frame;

    const debris: Debris[] = Array.from({ length: DEBRIS_COUNT }, (_, i) => {
      const bit = {
        x: Phaser.Math.Between(garbageChute.left + 40, garbageChute.right - 40),
        y: Phaser.Math.Between(garbageChute.pileTop, garbageChute.hatchY - 40),
        size: Phaser.Math.Between(80, 120),
      };
      const at = frame.onScreen(bit);
      const image = scene.add
        .image(at.x, at.y, garbageTexture(i))
        .setRotation(Math.random() * Math.PI * 2);
      image.setScale((bit.size * scale) / Math.max(image.width, image.height));
      container.add(image);
      return { ...bit, image };
    });
    const hatchCover = scene.add.graphics();
    const hatchTop = frame.onScreen({ x: garbageChute.left - 40, y: garbageChute.hatchY });
    const hatchWidth = (garbageChute.right - garbageChute.left + 80) * scale;
    const showDebris = (hatchOpen: boolean) => {
      debris.forEach(bit => {
        const at = frame.onScreen(bit);
        bit.image
          .setPosition(at.x, at.y)
          .setVisible(bit.y <= garbageChute.hatchY + garbageChute.hatchHeight);
      });
      hatchCover.clear();
      if (hatchOpen) {
        hatchCover.fillStyle(0x1b1830, 1);
        hatchCover.fillRect(hatchTop.x, hatchTop.y, hatchWidth, garbageChute.hatchHeight * scale);
      }
    };

    const top = frame.onScreen({ x: garbageLever.x, y: garbageLever.topY });
    const bottom = frame.onScreen({ x: garbageLever.x, y: garbageLever.bottomY });
    const handle = scene.add
      .image(top.x, top.y, HANDLE)
      .setDisplaySize(garbageLever.size * scale, garbageLever.size * scale)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });
    const powerPoint = frame.onScreen(cornerPowerLamp);
    const power = scene.add
      .image(powerPoint.x, powerPoint.y, SMALL_OFF)
      .setDisplaySize(cornerPowerLamp.size * scale, cornerPowerLamp.size * scale);
    container.add([hatchCover, handle, power]);
    showDebris(false);

    let dragging = false;
    let finished = false;
    const atBottom = () => handle.y >= bottom.y - 6 * scale;
    handle.on('pointerdown', () => {
      if (!finished) dragging = true;
      if (!finished) playShipSound(scene, 'lever');
    });
    const onMove = (pointer: Phaser.Input.Pointer) => {
      if (!dragging) return;
      const at = pointerOnPanel(scene.cameras.main, pointer);
      handle.y = Phaser.Math.Clamp(at.y, top.y, bottom.y);
      if (atBottom()) {
        if (!this._engine.isHeld) playShipSound(scene, 'garbageDump');
        this._engine.hold();
      } else {
        this._engine.release();
      }
    };
    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      this._engine.release();
      if (!finished) {
        scene.tweens.add({ targets: handle, y: top.y, duration: 220, ease: 'Back.Out' });
      }
    };
    const onUpdate = (_time: number, delta: number) => {
      // close() can run earlier in the same update step, after which this still fires once.
      if (finished || !this._frame) return;
      const open = this._engine.isHeld;
      if (open) {
        debris.forEach(bit => {
          bit.y += delta * FALL_SPEED * (0.7 + (bit.x % 7) / 10);
          bit.image.rotation += delta * 0.004;
        });
      }
      showDebris(open);
      if (this._engine.isComplete()) {
        finished = true;
        this._isCompleted = true;
        debris.forEach(bit => {
          bit.y = garbageChute.hatchY + garbageChute.hatchHeight + 100;
        });
        showDebris(false);
        handle.disableInteractive();
        scene.tweens.add({ targets: handle, y: top.y, duration: 220, ease: 'Back.Out' });
        power.setTexture(SMALL_AMBER);
        frame.showStatus('CHUTE EMPTIED', panelColours.amber);
        this._onEmptied?.();
        this._timers.push(scene.time.delayedCall(CLOSE_TIME, () => this.close()));
      }
    };
    scene.input.on('pointermove', onMove);
    scene.input.on('pointerup', onUp);
    scene.input.on('pointerupoutside', onUp);
    scene.events.on(Phaser.Scenes.Events.UPDATE, onUpdate);
    this._stopListening = () => {
      scene.input.off('pointermove', onMove);
      scene.input.off('pointerup', onUp);
      scene.input.off('pointerupoutside', onUp);
      scene.events.off(Phaser.Scenes.Events.UPDATE, onUpdate);
    };
    frame.showStatus('PULL THE LEVER DOWN AND HOLD IT');
    sharpenPanelText(scene, container);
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
}
