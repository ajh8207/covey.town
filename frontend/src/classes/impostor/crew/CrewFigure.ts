// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The ship crew figure: frames rendered from the Blender rig. Two stacked sprites show the same
// frame: the full inked character, and on top a suit mask tinted to the player's colour and
// multiplied in, so the visor, glass, badge and ink lines never take the colour. A third sprite
// shows the visor shut over the same frame when the figure blinks.
import Phaser from 'phaser';
import { CrewBlink, blinkFrameName } from './CrewBlink';
import { CrewClock, CrewTuning, facesLeft, frameName } from './CrewLook';

/** Texture key of the full-character atlas. */
export const CREW_FIGURE_KEY = 'crew3d';

/** Texture key of the suit-only atlas. */
export const CREW_SUIT_KEY = 'crew3d_suit';

/** Texture key of the blink atlas: only the visor, half shut and shut, for every frame. */
export const CREW_BLINK_KEY = 'crew3d_blink';

const CREW_FIGURE_PATH = '/assets/ui/crew3d';

/** The figure's height in atlas pixels if the atlas does not say (feet to antenna tip). */
const FALLBACK_FIGURE_PX = 292;

/**
 * Queues the crew atlases for loading.
 *
 * @param scene the scene that is preloading
 */
export function preloadCrewFigure(scene: Phaser.Scene): void {
  scene.load.atlas(
    CREW_FIGURE_KEY,
    `${CREW_FIGURE_PATH}/crew3d.png`,
    `${CREW_FIGURE_PATH}/crew3d.json`,
  );
  scene.load.atlas(
    CREW_SUIT_KEY,
    `${CREW_FIGURE_PATH}/crew3d_suit.png`,
    `${CREW_FIGURE_PATH}/crew3d_suit.json`,
  );
  scene.load.atlas(
    CREW_BLINK_KEY,
    `${CREW_FIGURE_PATH}/crew3d_blink.png`,
    `${CREW_FIGURE_PATH}/crew3d_blink.json`,
  );
}

/** One crew member drawn from the rendered frames. */
export default class CrewFigure {
  private readonly _root: Phaser.GameObjects.Container;

  private readonly _base: Phaser.GameObjects.Sprite;

  private readonly _suit: Phaser.GameObjects.Sprite;

  private readonly _blinkSprite?: Phaser.GameObjects.Sprite;

  private readonly _clock = new CrewClock();

  private readonly _blink = new CrewBlink();

  private readonly _figurePx: number;

  private _flipped = false;

  /**
   * Builds the figure. The atlases must already be loaded.
   *
   * @param scene the scene to draw in
   * @param colour the suit colour
   */
  constructor(scene: Phaser.Scene, colour: number) {
    const hasBlink = scene.textures.exists(CREW_BLINK_KEY);
    [CREW_FIGURE_KEY, CREW_SUIT_KEY, ...(hasBlink ? [CREW_BLINK_KEY] : [])].forEach(key =>
      scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR),
    );
    this._base = new Phaser.GameObjects.Sprite(scene, 0, 0, CREW_FIGURE_KEY, 'idle_00');
    this._suit = new Phaser.GameObjects.Sprite(scene, 0, 0, CREW_SUIT_KEY, 'idle_00');
    // The suit layer is a white mask: tinted and multiplied over the full character, it colours
    // the grey suit but leaves the black ink lines black.
    this._suit.setTint(colour);
    this._suit.setBlendMode(Phaser.BlendModes.MULTIPLY);
    const sprites = [this._base, this._suit];
    if (hasBlink) {
      // Blink frames are trimmed to the visor but keep the full frame's size and foot anchor, so
      // they sit exactly over the open visor. Hidden until the figure blinks.
      this._blinkSprite = new Phaser.GameObjects.Sprite(
        scene,
        0,
        0,
        CREW_BLINK_KEY,
        blinkFrameName('idle_00', 1),
      ).setVisible(false);
      sprites.push(this._blinkSprite);
    }
    sprites.forEach(sprite => {
      const { frame } = sprite;
      if (frame.customPivot) {
        sprite.setOrigin(frame.pivotX, frame.pivotY);
      }
    });
    this._root = scene.add.container(0, 0, sprites);
    const meta = (
      scene.textures.get(CREW_FIGURE_KEY).customData as {
        meta?: { figureHeightPx?: number };
      }
    ).meta;
    this._figurePx = meta?.figureHeightPx ?? FALLBACK_FIGURE_PX;
  }

  /**
   * Draws this frame.
   *
   * @param x the point between the feet, in map pixels
   * @param y the point between the feet, in map pixels
   * @param dtMs milliseconds since the last frame
   * @param intentX the horizontal direction pressed (only the sign counts)
   * @param walking true while the player is walking
   * @param tuning the live tuning
   */
  public update(
    x: number,
    y: number,
    dtMs: number,
    intentX: number,
    walking: boolean,
    tuning: CrewTuning,
  ): void {
    this._flipped = facesLeft(intentX, this._flipped);
    const name = frameName(this._clock.advance(dtMs, walking, tuning.walkCycleS));
    this._base.setFrame(name, false, false);
    this._suit.setFrame(name, false, false);
    const blink = this._blink.advance(dtMs);
    if (this._blinkSprite) {
      this._blinkSprite.setVisible(blink !== 0);
      if (blink !== 0) {
        this._blinkSprite.setFrame(blinkFrameName(name, blink), false, false);
      }
    }
    const scale = tuning.figureHeightMapPx / this._figurePx;
    this._root.setPosition(x, y);
    this._root.setScale(this._flipped ? -scale : scale, scale);
    this._root.setDepth(0.5 + y / 100000);
  }

  /** True while the figure faces left. */
  get facingLeft(): boolean {
    return this._flipped;
  }

  /**
   * Shows or hides the figure (it is hidden while a kill animation draws the player).
   *
   * @param visible whether to draw it
   */
  public setVisible(visible: boolean): void {
    this._root.setVisible(visible);
  }

  /** Removes the figure from the scene. */
  public destroy(): void {
    this._root.destroy();
  }
}
