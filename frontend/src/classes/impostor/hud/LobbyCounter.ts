// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import Phaser from 'phaser';
import { KIT_BODY_FONT, KIT_DISPLAY_FONT, bakeTexture } from './KitStyle';
import { rosterChange } from './LobbyUi';

/** The chip's size. Everything in it is drawn in these pixels, then scaled. */
const CHIP_WIDTH = 400;
const CHIP_HEIGHT = 116;

/** How much the drawing is scaled to on-screen pixels at the base window size. */
const DRAW_SCALE = 0.5;

/** Space from the screen's top left corner to the chip, at the base window size. */
const SCREEN_MARGIN = 16;

/** Where the helmet sits in the chip. */
const HELMET_X = 58;
const HELMET_Y = 58;

/** Where the ready lamp sits in the chip. */
const LAMP_X = CHIP_WIDTH - 50;
const LAMP_Y = 58;

/** Colours from the art kit (Job A and B). */
const INK = 0x2a1e35;
const NIGHT = 0x1b1730;
const GLASS = 0x2e6a6e;
const AMBER = 0xf5a54a;
const SEAFOAM = 0x7fc8b8;
const CREAM_TEXT = '#f4e6c8';
const SEAFOAM_TEXT = '#7fc8b8';
const CORAL_TEXT = '#e8574a';
const INK_TEXT = '#2a1e35';

/** Text is drawn large and scaled down with the chip, so this stays sharp on any screen. */
const TEXT_RESOLUTION = 2;

/** The longest name shown in a floating "+1" line. */
const FLOAT_NAME_MAX = 14;

/** One player in the lobby, as the counter shows them. */
export interface LobbyCrewMember {
  id: string;
  name: string;
}

/**
 * The crew counter in the top left corner of the ship while in the lobby: how many players are
 * aboard, a lamp that turns green when the match can start, and a "+1" or "-1" that floats away
 * each time someone joins or leaves. Clicking it opens the lobby screen.
 */
export default class LobbyCounter {
  private readonly _scene: Phaser.Scene;

  private readonly _renderScale: number;

  private readonly _root: Phaser.GameObjects.Container;

  private readonly _count: Phaser.GameObjects.Text;

  private readonly _lamp: Phaser.GameObjects.Image;

  /** The small growth while the pointer is over the chip. */
  private readonly _hover = { value: 1 };

  /** A short size kick of the number when it changes. */
  private readonly _punch = { value: 1 };

  private _crew?: ReadonlyArray<LobbyCrewMember>;

  private _ready?: boolean;

  /** How many floating lines are in the air, so new ones start below them. */
  private _floating = 0;

  /**
   * Creates the counter.
   *
   * @param scene the scene to draw in
   * @param renderScale how much larger than the base size the scene draws on this screen
   * @param onPress what to call when the chip is clicked
   */
  public constructor(scene: Phaser.Scene, renderScale: number, onPress: () => void) {
    this._scene = scene;
    this._renderScale = renderScale;

    // The plate and the lamp are drawn once into textures: a Graphics shape would be rebuilt on
    // every frame, and this chip is on screen for the whole wait in the lobby.
    const linear = Phaser.Textures.FilterMode.LINEAR;
    const edge = 4;
    const plateKey = bakeTexture(
      scene,
      'lobby-counter-plate',
      CHIP_WIDTH + edge * 2,
      CHIP_HEIGHT + edge * 2,
      linear,
      pen => {
        pen.fillStyle(INK, 0.94);
        pen.fillRoundedRect(edge, edge, CHIP_WIDTH, CHIP_HEIGHT, CHIP_HEIGHT / 2);
        pen.lineStyle(5, AMBER, 1);
        pen.strokeRoundedRect(edge, edge, CHIP_WIDTH, CHIP_HEIGHT, CHIP_HEIGHT / 2);
        pen.fillStyle(NIGHT, 1);
        pen.fillCircle(edge + HELMET_X, edge + HELMET_Y, 44);
        pen.lineStyle(4, GLASS, 1);
        pen.strokeCircle(edge + HELMET_X, edge + HELMET_Y, 44);
      },
    );
    const plate = scene.add.image(-edge, -edge, plateKey).setOrigin(0, 0);
    // A white dot with a dark rim: tinted, the dot takes the colour and the rim stays dark.
    const lampKey = bakeTexture(scene, 'lobby-counter-lamp', 36, 36, linear, pen => {
      pen.fillStyle(0xffffff, 1);
      pen.fillCircle(18, 18, 13);
      pen.lineStyle(4, NIGHT, 1);
      pen.strokeCircle(18, 18, 13);
    });

    const helmet = scene.add.image(HELMET_X, HELMET_Y, 'kit-helmet').setDisplaySize(72, 72);
    const label = scene.add.text(118, 15, 'CREW ABOARD', {
      fontFamily: KIT_DISPLAY_FONT,
      fontSize: '20px',
      color: SEAFOAM_TEXT,
      resolution: TEXT_RESOLUTION,
    });
    this._count = scene.add
      .text(118, 70, '', {
        fontFamily: KIT_DISPLAY_FONT,
        fontSize: '50px',
        color: CREAM_TEXT,
        resolution: TEXT_RESOLUTION,
      })
      .setOrigin(0, 0.5);
    this._lamp = scene.add.image(LAMP_X, LAMP_Y, lampKey);
    scene.tweens.add({
      targets: this._lamp,
      alpha: { from: 1, to: 0.35 },
      duration: 800,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    const hint = scene.add.text(26, CHIP_HEIGHT + 10, 'CLICK TO OPEN THE LOBBY', {
      fontFamily: KIT_BODY_FONT,
      fontSize: '24px',
      fontStyle: 'bold',
      color: CREAM_TEXT,
      stroke: INK_TEXT,
      strokeThickness: 8,
      resolution: TEXT_RESOLUTION,
    });
    const hitArea = scene.add
      .zone(CHIP_WIDTH / 2, CHIP_HEIGHT / 2, CHIP_WIDTH, CHIP_HEIGHT)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });
    hitArea.on('pointerdown', onPress);
    hitArea.on('pointerover', () => this._tweenHover(1.05));
    hitArea.on('pointerout', () => this._tweenHover(1));

    this._root = scene.add
      .container(0, 0, [plate, helmet, label, this._count, this._lamp, hint, hitArea])
      .setScrollFactor(0)
      .setDepth(900);
  }

  /** The container that holds the chip. It is visible exactly while the lobby is showing. */
  public get root(): Phaser.GameObjects.Container {
    return this._root;
  }

  /**
   * Shows the players now in the lobby, and floats a line for each one who joined or left since
   * the last call.
   *
   * @param crew the players in the lobby
   * @param max the most players the lobby holds
   * @param ready whether the match can start
   */
  public setRoster(crew: ReadonlyArray<LobbyCrewMember>, max: number, ready: boolean): void {
    if (!this._root.scene) {
      return;
    }
    const before = this._crew;
    this._crew = crew;
    this._count.setText(`${crew.length}/${max}`);
    if (ready !== this._ready) {
      this._ready = ready;
      this._lamp.setTint(ready ? SEAFOAM : AMBER);
    }
    if (!before) {
      return;
    }
    const { joined, left } = rosterChange(
      before.map(member => member.id),
      crew.map(member => member.id),
    );
    const nameOf = (list: ReadonlyArray<LobbyCrewMember>, id: string) =>
      (list.find(member => member.id === id)?.name ?? '').slice(0, FLOAT_NAME_MAX).toUpperCase();
    joined.forEach(id => this._float(`+1  ${nameOf(crew, id)}`, SEAFOAM_TEXT));
    left.forEach(id => this._float(`-1  ${nameOf(before, id)}`, CORAL_TEXT));
    if (joined.length + left.length > 0) {
      this._scene.tweens.killTweensOf(this._punch);
      this._punch.value = 1.25;
      this._scene.tweens.add({ targets: this._punch, value: 1, duration: 320, ease: 'Back.Out' });
    }
  }

  /**
   * Keeps the chip in the view's top left corner at a fixed on-screen size. Objects that ignore
   * scrolling are still scaled by the camera zoom around the view's centre, so the wanted screen
   * position and size are converted back by the zoom.
   */
  public place(): void {
    if (!this._root.scene) {
      return;
    }
    const camera = this._scene.cameras.main;
    const { zoom } = camera;
    const middleX = camera.width / 2;
    const middleY = camera.height / 2;
    const corner = SCREEN_MARGIN * this._renderScale;
    this._root
      .setPosition(middleX + (corner - middleX) / zoom, middleY + (corner - middleY) / zoom)
      .setScale((DRAW_SCALE * this._renderScale * this._hover.value) / zoom);
    this._count.setScale(this._punch.value);
  }

  /** Sends one line floating up from beside the chip, fading as it goes. */
  private _float(text: string, colour: string): void {
    const row = this._floating;
    this._floating += 1;
    const line = this._scene.add
      .text(CHIP_WIDTH + 22, 30 + row * 46, text, {
        fontFamily: KIT_DISPLAY_FONT,
        fontSize: '34px',
        color: colour,
        stroke: INK_TEXT,
        strokeThickness: 9,
        resolution: TEXT_RESOLUTION,
      })
      .setAlpha(0);
    this._root.add(line);
    this._scene.tweens.add({
      targets: line,
      y: line.y - 64,
      alpha: { from: 1, to: 0 },
      duration: 2200,
      delay: row * 140,
      ease: 'Cubic.In',
      onComplete: () => {
        line.destroy();
        this._floating = Math.max(0, this._floating - 1);
      },
    });
  }

  private _tweenHover(size: number): void {
    this._scene.tweens.killTweensOf(this._hover);
    this._scene.tweens.add({ targets: this._hover, value: size, duration: 120, ease: 'Sine.Out' });
  }
}
