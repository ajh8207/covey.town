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
import SwipeCardEngine from './SwipeCardEngine';
import {
  cardDisplay,
  cardInWallet,
  cardLamps,
  cardSlot,
  cornerPowerLamp,
  standardPanel,
} from './MorePanelLayouts';
// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. Sounds.
import { playShipSound } from '../audio/SoundBoard';

const ASSETS = '/assets/ui/tasks/';
const PANEL = 'task-card-panel';
const CARD = 'task-id-card';
const LAMP_OFF = 'task-card-lamp-off';
const LAMP_RED = 'task-card-lamp-red';
const LAMP_GREEN = 'task-card-lamp-green';
const SMALL_OFF = 'task-small-lamp-off';
const SMALL_AMBER = 'task-small-lamp-amber';
const TEXTURE_FILES: ReadonlyArray<[string, string]> = [
  [PANEL, 'card_panel.png'],
  [CARD, 'id_card.png'],
  [LAMP_OFF, 'lamp_unlit.png'],
  [LAMP_RED, 'lamp_lit_red.png'],
  [LAMP_GREEN, 'lamp_lit_green.png'],
  [SMALL_OFF, 'lamp_small_unlit.png'],
  [SMALL_AMBER, 'lamp_small_lit_amber.png'],
];
const DISPLAY_FONT = '"Courier New", Courier, monospace';

/** How long the red lamp stays lit after a bad swipe, in milliseconds. */
const RED_LAMP_MS = 700;

/** How long the panel stays after the card is accepted, in milliseconds. */
const CLOSE_TIME = 1000;

/**
 * The Swipe Card task (card reader panel, art kit Job AA): drag the card from the wallet into the
 * reader, then drag it through the slot at a steady speed.
 */
export default class SwipeCardTask implements ShipTask {
  public readonly objectName: string;

  private _isCompleted = false;

  private readonly _scene: Phaser.Scene;

  private _frame?: TaskPanelFrame;

  private _timers: Phaser.Time.TimerEvent[] = [];

  private _stopListening?: () => void;

  private readonly _engine = new SwipeCardEngine();

  /**
   * @param scene the ship scene
   * @param stationName the map station this task belongs to
   */
  constructor(scene: Phaser.Scene, stationName: string) {
    this._scene = scene;
    this.objectName = stationName;
  }

  /**
   * Loads the card reader art. Call it once from the scene's preload().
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
      title: 'SWIPE CARD',
      onClose: () => this.close(),
    });
    this._frame = frame;
    const { container, scale } = frame;

    const displayAt = frame.onScreen(cardDisplay);
    const display = scene.add
      .text(displayAt.x, displayAt.y, 'PLEASE INSERT CARD', {
        fontFamily: DISPLAY_FONT,
        fontSize: '34px',
        fontStyle: 'bold',
        color: panelColours.amber,
      })
      .setOrigin(0.5);
    const showOnDisplay = (message: string, colour = panelColours.amber) =>
      display.setColor(colour).setText(message);
    const redLamp = this._place(frame, cardLamps.red, LAMP_OFF, cardLamps.size);
    const greenLamp = this._place(frame, cardLamps.green, LAMP_OFF, cardLamps.size);
    const power = this._place(frame, cornerPowerLamp, SMALL_OFF, cornerPowerLamp.size);

    const wallet = frame.onScreen(cardInWallet);
    const slotY = cardSlot.top + cardInWallet.height / 2;
    const slotStart = frame.onScreen({ x: cardSlot.startX, y: slotY });
    const slotEnd = frame.onScreen({ x: cardSlot.endX, y: slotY });
    const card = scene.add
      .image(wallet.x, wallet.y, CARD)
      .setDisplaySize(cardInWallet.width * scale, cardInWallet.height * scale)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });
    container.add([display, card]);

    let inSlot = false;
    let dragging = false;
    let finished = false;
    let swipeStartedAt = 0;
    let grabOffset = { x: 0, y: 0 };
    card.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (finished) return;
      const at = pointerOnPanel(scene.cameras.main, pointer);
      grabOffset = { x: card.x - at.x, y: card.y - at.y };
      dragging = true;
      if (inSlot) {
        swipeStartedAt = scene.time.now;
      }
    });
    const onMove = (pointer: Phaser.Input.Pointer) => {
      if (!dragging) return;
      const at = pointerOnPanel(scene.cameras.main, pointer);
      if (inSlot) {
        card.x = Phaser.Math.Clamp(at.x + grabOffset.x, slotStart.x, slotEnd.x);
      } else {
        card.setPosition(at.x + grabOffset.x, at.y + grabOffset.y);
      }
    };
    const flashRed = () => {
      playShipSound(scene, 'taskFail');
      redLamp.setTexture(LAMP_RED);
      this._later(RED_LAMP_MS, () => redLamp.setTexture(LAMP_OFF));
    };
    const backToSlotStart = () => {
      scene.tweens.add({ targets: card, x: slotStart.x, duration: 200, ease: 'Quad.Out' });
    };
    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      if (!inSlot) {
        // Dropped near the reader: the card goes into the slot, ready to swipe.
        if (card.y < (wallet.y + slotStart.y) / 2) {
          inSlot = true;
          scene.tweens.add({
            targets: card,
            x: slotStart.x,
            y: slotStart.y,
            duration: 180,
            ease: 'Quad.Out',
          });
          showOnDisplay('PLEASE SWIPE CARD');
        } else {
          scene.tweens.add({ targets: card, x: wallet.x, y: wallet.y, duration: 200 });
        }
        return;
      }
      playShipSound(scene, 'cardSwipe');
      if (card.x < slotEnd.x - 4) {
        showOnDisplay('BAD READ. TRY AGAIN', panelColours.coral);
        flashRed();
        backToSlotStart();
        return;
      }
      const result = this._engine.swipe(scene.time.now - swipeStartedAt);
      if (result === 'accepted') {
        finished = true;
        this._isCompleted = true;
        card.disableInteractive();
        greenLamp.setTexture(LAMP_GREEN);
        power.setTexture(SMALL_AMBER);
        showOnDisplay('ACCEPTED. THANK YOU');
        frame.showStatus('CARD ACCEPTED', panelColours.amber);
        this._later(CLOSE_TIME, () => this.close());
        return;
      }
      const message = result === 'tooFast' ? 'TOO FAST. TRY AGAIN' : 'TOO SLOW. TRY AGAIN';
      showOnDisplay(message, panelColours.coral);
      flashRed();
      backToSlotStart();
    };
    scene.input.on('pointermove', onMove);
    scene.input.on('pointerup', onUp);
    scene.input.on('pointerupoutside', onUp);
    this._stopListening = () => {
      scene.input.off('pointermove', onMove);
      scene.input.off('pointerup', onUp);
      scene.input.off('pointerupoutside', onUp);
    };
    frame.showStatus('DRAG THE CARD INTO THE READER, THEN SWIPE IT STEADILY');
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
