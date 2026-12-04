// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The speaker button in the ship's HUD, next to the leave button: click it, or press N, to mute
// or unmute every ship sound. The choice is remembered in this browser (SoundSettings). Its
// picture always follows the board's own mute state (SoundBoard.muted), never the sound manager's.
import Phaser from 'phaser';
import { KIT_DISPLAY_FONT } from '../hud/KitStyle';
import { haveMuteBadges } from './MuteBadges';
import { badgeKey, muteLabel } from './MuteLook';
import SoundBoard from './SoundBoard';
import { MUTE_KEY } from './SoundSettings';

/** The button's size, in its own drawing pixels (scaled like the leave button). */
const BUTTON_SIZE = 64;

/** How big the badge is inside the round plate, in the same pixels. */
const BADGE_DISPLAY_SIZE = 46;

/** How much the button grows under the pointer, and shrinks while pressed. */
const HOVER_SCALE = 1.1;
const PRESS_SCALE = 0.92;

/** How long a size change takes, in ms. */
const SCALE_MS = 90;

const PLUM = 0x2a1e35;
const CREAM = 0xf4e6c8;
const CORAL = 0xe8574a;

/** Where the button sits, in base view pixels. */
export interface MuteButtonPlace {
  /** From the view's left edge to the button's left edge */
  left: number;
  /** From the view's bottom edge to the button's bottom edge */
  bottom: number;
}

/** The speaker button that mutes the ship. */
export default class MuteButton {
  private readonly _scene: Phaser.Scene;

  private readonly _board: SoundBoard;

  /** The plain drawn speaker, used only when the badge textures are missing. */
  private readonly _icon: Phaser.GameObjects.Graphics;

  /** The art-kit badge, drawn from the board's state. */
  private readonly _badge: Phaser.GameObjects.Image;

  /** Plate and picture, centred on the button so hover and press scale around the middle. */
  private readonly _face: Phaser.GameObjects.Container;

  /** The small "Sound on (N)" / "Muted (N)" label above the button, shown on hover. */
  private readonly _label: Phaser.GameObjects.Text;

  private readonly _root: Phaser.GameObjects.Container;

  private _hovered = false;

  private _pressed = false;

  /**
   * Draws the button and listens for clicks and the N key.
   *
   * @param scene the ship scene
   * @param board the scene's sound board
   * @param renderScale how many times more pixels than the base view the scene has
   * @param place where it sits, in base view pixels
   * @param blocked true while keys belong to something else (typing in chat, a paused town)
   */
  constructor(
    scene: Phaser.Scene,
    board: SoundBoard,
    renderScale: number,
    place: MuteButtonPlace,
    blocked: () => boolean,
  ) {
    this._scene = scene;
    this._board = board;
    const plate = scene.add.graphics();
    plate.fillStyle(PLUM, 0.9).fillCircle(0, 0, BUTTON_SIZE / 2 - 2);
    plate.lineStyle(4, CREAM, 1).strokeCircle(0, 0, BUTTON_SIZE / 2 - 2);
    this._icon = scene.add.graphics();
    this._badge = scene.add
      .image(0, 0, badgeKey(false))
      .setDisplaySize(BADGE_DISPLAY_SIZE, BADGE_DISPLAY_SIZE)
      .setVisible(false);
    this._face = scene.add.container(BUTTON_SIZE / 2, BUTTON_SIZE / 2, [
      plate,
      this._icon,
      this._badge,
    ]);
    this._label = scene.add
      .text(BUTTON_SIZE / 2, -6, '', {
        fontFamily: KIT_DISPLAY_FONT,
        fontSize: '22px',
        color: '#f4e6c8',
        backgroundColor: '#2a1e35',
        padding: { x: 10, y: 4 },
        resolution: 2,
      })
      .setOrigin(0.5, 1)
      .setVisible(false);
    const hit = scene.add
      .zone(BUTTON_SIZE / 2, BUTTON_SIZE / 2, BUTTON_SIZE, BUTTON_SIZE)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });
    hit.on('pointerdown', () => {
      this._pressed = true;
      this._scaleFace();
      this.toggle();
    });
    hit.on('pointerup', () => {
      this._pressed = false;
      this._scaleFace();
    });
    hit.on('pointerover', () => {
      this._hovered = true;
      this._scaleFace();
      this._label.setVisible(true);
    });
    hit.on('pointerout', () => {
      this._hovered = false;
      this._pressed = false;
      this._scaleFace();
      this._label.setVisible(false);
    });
    this._root = scene.add
      .container(0, 0, [this._face, this._label, hit])
      .setScrollFactor(0)
      .setDepth(890);
    this.refresh();

    const onKey = () => {
      const active = typeof document === 'undefined' ? null : document.activeElement;
      const typing = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement;
      if (!typing && !blocked()) {
        this.toggle();
      }
    };
    // Kept on screen at a fixed size against the camera zoom, like the leave button.
    const placeButton = () => {
      const camera = scene.cameras.main;
      const scale = 0.5 * renderScale;
      const screenX = place.left * renderScale;
      const screenY = camera.height - place.bottom * renderScale - BUTTON_SIZE * scale;
      const middleX = camera.width / 2;
      const middleY = camera.height / 2;
      this._root
        .setPosition(
          middleX + (screenX - middleX) / camera.zoom,
          middleY + (screenY - middleY) / camera.zoom,
        )
        .setScale(scale / camera.zoom);
    };
    scene.input.keyboard?.on(`keydown-${MUTE_KEY}`, onKey);
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, placeButton);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.input.keyboard?.off(`keydown-${MUTE_KEY}`, onKey);
      scene.events.off(Phaser.Scenes.Events.POST_UPDATE, placeButton);
      scene.tweens.killTweensOf(this._face);
      this._root.destroy();
    });
  }

  /** Mutes the ship if it plays, or unmutes it, and redraws the picture and the label. */
  public toggle(): void {
    this._board.setMuted(!this._board.muted);
    this.refresh();
  }

  /**
   * Shows the board's current state: the matching badge (or the drawn speaker if the badges did
   * not load) and the hover label. Every change, from the button or the N key, ends here.
   */
  public refresh(): void {
    const muted = this._board.muted;
    if (haveMuteBadges(this._scene)) {
      this._icon.clear();
      this._badge.setTexture(badgeKey(muted)).setVisible(true);
    } else {
      this._badge.setVisible(false);
      this._drawIcon(muted);
    }
    this._label.setText(muteLabel(muted)).setColor(muted ? '#e8574a' : '#f4e6c8');
  }

  /** Eases the button to its size for now: bigger under the pointer, smaller while pressed. */
  private _scaleFace(): void {
    let target = 1;
    if (this._pressed) {
      target = PRESS_SCALE;
    } else if (this._hovered) {
      target = HOVER_SCALE;
    }
    this._scene.tweens.killTweensOf(this._face);
    this._scene.tweens.add({ targets: this._face, scale: target, duration: SCALE_MS });
  }

  /**
   * Draws the plain speaker, with sound waves while it plays or a red cross while muted.
   *
   * @param muted true while the ship is muted
   */
  private _drawIcon(muted: boolean): void {
    const icon = this._icon.clear();
    icon.fillStyle(CREAM, 1);
    icon.fillRect(-16, -6, 9, 12);
    icon.fillTriangle(-9, -6, 2, -15, 2, 15);
    icon.fillTriangle(-9, -6, -9, 6, 2, 15);
    if (muted) {
      icon.lineStyle(4, CORAL, 1);
      icon.lineBetween(7, -7, 17, 7);
      icon.lineBetween(17, -7, 7, 7);
      return;
    }
    icon.lineStyle(3, CREAM, 1);
    [8, 15].forEach(radius => {
      icon.beginPath();
      icon.arc(2, 0, radius, -0.8, 0.8);
      icon.strokePath();
    });
  }
}
