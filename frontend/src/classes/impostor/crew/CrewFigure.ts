// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The ship crew figure: frames rendered from the Blender rig. Two stacked sprites show the same
// frame: the full inked character, and on top a suit mask tinted to the player's colour and
// multiplied in, so the visor, glass, badge and ink lines never take the colour. A third sprite
// shows the visor shut over the same frame when the figure blinks.
import Phaser from 'phaser';
import { applySightMask } from '../vision/SightMask';
import { CrewBlink, blinkFrameName } from './CrewBlink';
import {
  CrewClock,
  CrewTuning,
  facesLeft,
  frameName,
  ghostFloatPx,
  ghostFrameName,
  StepHop,
  stepHop,
} from './CrewLook';

/** No hop: the ghost floats on its own bob instead */
const noStepHop: StepHop = { liftPx: 0, scaleX: 1, scaleY: 1 };

/** Texture key of the full-character atlas. */
export const CREW_FIGURE_KEY = 'crew3d';

/** Texture key of the suit-only atlas. */
export const CREW_SUIT_KEY = 'crew3d_suit';

/** Texture key of the blink atlas: only the visor, half shut and shut, for every frame. */
export const CREW_BLINK_KEY = 'crew3d_blink';

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/** Texture key of the floating ghost atlas (no legs, a tail; rendered from the same rig). */
export const CREW_GHOST_KEY = 'crew3d_ghost';

/** Texture key of the ghost's suit-only atlas, tinted like the living figure's. */
export const CREW_GHOST_SUIT_KEY = 'crew3d_ghost_suit';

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
    CREW_GHOST_KEY,
    `${CREW_FIGURE_PATH}/crew3d_ghost.png`,
    `${CREW_FIGURE_PATH}/crew3d_ghost.json`,
  );
  scene.load.atlas(
    CREW_GHOST_SUIT_KEY,
    `${CREW_FIGURE_PATH}/crew3d_ghost_suit.png`,
    `${CREW_FIGURE_PATH}/crew3d_ghost_suit.json`,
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

  private readonly _scene: Phaser.Scene;

  /** Whether the figure is drawn as the floating ghost, and how long it has floated. */
  private _ghost = false;

  private _ghostS = 0;

  /** Where the figure stood last frame, to measure how far it walked */
  private _lastSpot?: { x: number; y: number };

  /**
   * Builds the figure. The atlases must already be loaded.
   *
   * @param scene the scene to draw in
   * @param colour the suit colour
   */
  constructor(scene: Phaser.Scene, colour: number) {
    this._scene = scene;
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
    if (this._ghost) {
      // The ghost floats the same way whether it drifts or not: its loop has no walk.
      this._ghostS += dtMs / 1000;
      const ghostName = ghostFrameName(this._ghostS);
      this._base.setFrame(ghostName, false, false);
      this._suit.setFrame(ghostName, false, false);
    } else {
      // The legs follow the ground covered since the last frame, so the steps match the pace.
      // AI assistance: Claude Code, prompted by Kush. The move keeps its direction, so a body
      // rocking in a corner while the key is held adds up to no progress, and the figure stands.
      const moved = this._lastSpot
        ? { x: x - this._lastSpot.x, y: y - this._lastSpot.y }
        : { x: 0, y: 0 };
      const name = frameName(
        this._clock.advance(dtMs, walking, tuning.walkCycleS, moved, tuning.speedPxPerS),
      );
      this._base.setFrame(name, false, false);
      this._suit.setFrame(name, false, false);
      this._showBlink(name, dtMs);
    }
    const scale = tuning.figureHeightMapPx / this._figurePx;
    // A ghost hovers above where it stands, bobbing up and down; a walking crewmate hops a little
    // on each step (AI assistance: Claude Code, prompted by Kush). The figure scales about its
    // feet, so the squash presses it into the floor; its depth stays at its feet.
    const hop = this._ghost
      ? noStepHop
      : stepHop(this._clock.walkPhase, this._clock.hopWeight, tuning.figureHeightMapPx);
    const lift = this._ghost ? ghostFloatPx(this._ghostS) : hop.liftPx;
    this._root.setPosition(x, y - lift);
    this._root.setScale((this._flipped ? -scale : scale) * hop.scaleX, scale * hop.scaleY);
    this._root.setDepth(0.5 + y / 100000);
    this._lastSpot = { x, y };
  }

  /**
   * Draws the visor shut over the frame while the figure blinks.
   *
   * @param name the frame shown
   * @param dtMs milliseconds since the last frame
   */
  private _showBlink(name: string, dtMs: number): void {
    const blink = this._blink.advance(dtMs);
    if (this._blinkSprite) {
      this._blinkSprite.setVisible(blink !== 0);
      if (blink !== 0) {
        this._blinkSprite.setFrame(blinkFrameName(name, blink), false, false);
      }
    }
  }

  /**
   * Turns the figure into the floating ghost (no legs, a swaying tail, bobbing), or back into the
   * walking crewmate. The suit keeps its colour either way. Without the ghost atlas loaded the
   * figure stays as it is.
   *
   * @param ghost true for the ghost
   */
  public setGhost(ghost: boolean): void {
    if (ghost === this._ghost || (ghost && !this._scene.textures.exists(CREW_GHOST_KEY))) {
      return;
    }
    this._ghost = ghost;
    this._ghostS = 0;
    const [baseKey, suitKey, first] = ghost
      ? [CREW_GHOST_KEY, CREW_GHOST_SUIT_KEY, ghostFrameName(0)]
      : [CREW_FIGURE_KEY, CREW_SUIT_KEY, 'idle_00'];
    [
      [this._base, baseKey],
      [this._suit, suitKey],
    ].forEach(([sprite, key]) => {
      const each = sprite as Phaser.GameObjects.Sprite;
      this._scene.textures.get(key as string).setFilter(Phaser.Textures.FilterMode.LINEAR);
      each.setTexture(key as string, first);
      if (each.frame.customPivot) {
        each.setOrigin(each.frame.pivotX, each.frame.pivotY);
      }
    });
    this._blinkSprite?.setVisible(false);
  }

  /** True while the figure is drawn as the floating ghost. */
  get isGhost(): boolean {
    return this._ghost;
  }

  /** True while the figure faces left. */
  get facingLeft(): boolean {
    return this._flipped;
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /** How many feet have landed since the figure was made (see CrewClock.stepCount). */
  get stepCount(): number {
    return this._clock.stepCount;
  }

  /**
   * Shows or hides the figure (it is hidden while a kill animation draws the player).
   *
   * @param visible whether to draw it
   */
  public setVisible(visible: boolean): void {
    this._root.setVisible(visible);
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Draws the figure through the local player's sight mask (EX-13), or without one.
   *
   * @param mask the mask, or undefined for none
   */
  public setSightMask(mask: Phaser.Display.Masks.BitmapMask | undefined): void {
    applySightMask(this._root, mask);
  }

  /**
   * Makes the figure see-through (a ghost) or solid again.
   *
   * @param alpha from 0 (invisible) to 1 (solid)
   */
  public setAlpha(alpha: number): void {
    this._root.setAlpha(alpha);
  }

  /**
   * Changes the suit colour, at once.
   *
   * @param colour the new suit colour
   */
  public setColour(colour: number): void {
    this._suit.setTint(colour);
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /** The figure's object in the scene, which the security monitor's pictures are told to show. */
  get displayObject(): Phaser.GameObjects.Container {
    return this._root;
  }

  /** Removes the figure from the scene. */
  public destroy(): void {
    this._root.destroy();
  }
}
