// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The ship crew figure: frames rendered from the Blender rig. Two stacked sprites show the same
// frame: the full inked character, and on top a suit mask tinted to the player's colour and
// multiplied in, so the visor, glass, badge and ink lines never take the colour. A third sprite
// shows the visor shut over the same frame when the figure blinks.
import Phaser from 'phaser';
import { HAT_BASE_Y, hatFit, HAT_SIZE } from '../cosmetics/CosmeticArt';
import { CosmeticLook, sameLook, visorColour } from '../cosmetics/CosmeticsCatalogue';
import {
  ensureHatTextures,
  ensureItemTexture,
  ensureSkinTexture,
  ensureVisorMask,
  headSpotsOf,
  petRigTexture,
  petWalkTexture,
} from '../cosmetics/CosmeticTextures';
import CrewPet from '../cosmetics/CrewPet';
import { gaitOf } from '../cosmetics/PetMotion';
import { domeTop, hatPlacement, hatRise } from '../cosmetics/HeadAnchors';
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

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /** What the figure wears and carries: a hat, a visor colour, a suit pattern and a pet */
  private _look: CosmeticLook = {};

  /** The name of the frame shown now, which the hat is placed by */
  private _frameName = 'idle_00';

  private _hat?: Phaser.GameObjects.Image;

  /** The part of the hat behind the helmet, for a hat that wraps around the head */
  private _hatBack?: Phaser.GameObjects.Image;

  /** How far the hat reaches above the antenna, in frame pixels */
  private _hatRise = 0;

  private _visorSprite?: Phaser.GameObjects.Sprite;

  private _pet?: CrewPet;

  /** What the figure was last told, kept so a pet made later starts the same way */
  private _shown = { visible: true, alpha: 1 };

  private _mask?: Phaser.Display.Masks.BitmapMask;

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
      this._visorSprite?.setFrame(ghostName, false, false);
      this._frameName = ghostName;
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
      this._visorSprite?.setFrame(name, false, false);
      this._frameName = name;
      this._showBlink(name, dtMs);
    }
    this._placeHat();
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
    this._pet?.update(x, y, this._flipped, dtMs, tuning.figureHeightMapPx);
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
    this._applySuit();
    this._applyVisor();
    this._syncPet();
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
    this._shown.visible = visible;
    this._root.setVisible(visible);
    this._syncPet();
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Draws the figure through the local player's sight mask (EX-13), or without one.
   *
   * @param mask the mask, or undefined for none
   */
  public setSightMask(mask: Phaser.Display.Masks.BitmapMask | undefined): void {
    this._mask = mask;
    applySightMask(this._root, mask);
    this._pet?.setSightMask(mask);
  }

  /**
   * Makes the figure see-through (a ghost) or solid again.
   *
   * @param alpha from 0 (invisible) to 1 (solid)
   */
  public setAlpha(alpha: number): void {
    this._shown.alpha = alpha;
    this._root.setAlpha(alpha);
    this._pet?.setAlpha(alpha);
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
    this._pet?.destroy();
    this._pet = undefined;
    this._root.destroy();
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Dresses the figure: a hat on the helmet, a visor colour, a pattern on the suit and a pet that
   * follows it. Only what changed is redone, so this can be called every frame.
   *
   * @param look what to wear and carry; anything left out is taken off
   */
  public setLook(look: CosmeticLook): void {
    if (sameLook(look, this._look)) {
      return;
    }
    const before = this._look;
    this._look = look;
    if (look.skin !== before.skin) this._applySuit();
    if (look.visor !== before.visor) this._applyVisor();
    if (look.hat !== before.hat) this._applyHat();
    if (look.pet !== before.pet) this._applyPet();
  }

  /**
   * How far the figure's name must be raised so its hat does not cover it.
   *
   * @param figureHeightMapPx the figure's height on the map
   * @returns the extra height, in map pixels
   */
  public nameLiftPx(figureHeightMapPx: number): number {
    return (this._hatRise * figureHeightMapPx) / this._figurePx;
  }

  /** The atlas the frame being shown comes from. */
  private get _atlasKey(): string {
    return this._ghost ? CREW_GHOST_KEY : CREW_FIGURE_KEY;
  }

  /** Puts the suit mask with the chosen pattern on the suit layer (the plain one for a ghost). */
  private _applySuit(): void {
    const plain = this._ghost ? CREW_GHOST_SUIT_KEY : CREW_SUIT_KEY;
    const key =
      !this._ghost && this._look.skin
        ? ensureSkinTexture(this._scene, CREW_SUIT_KEY, this._look.skin) ?? plain
        : plain;
    if (this._suit.texture.key !== key) {
      this._suit.setTexture(key, this._frameName);
      this._suit.setOrigin(this._base.originX, this._base.originY);
    }
  }

  /** Lays the chosen visor colour over the glass, or takes it off. */
  private _applyVisor(): void {
    const colour = visorColour(this._look.visor);
    const key = colour === undefined ? undefined : ensureVisorMask(this._scene, this._atlasKey);
    if (colour === undefined || !key) {
      this._visorSprite?.setVisible(false);
      return;
    }
    if (!this._visorSprite) {
      this._visorSprite = new Phaser.GameObjects.Sprite(this._scene, 0, 0, key, this._frameName);
      // above the suit, below the blink, so a blink still closes the visor
      this._root.addAt(this._visorSprite, 2);
    } else if (this._visorSprite.texture.key !== key) {
      this._visorSprite.setTexture(key, this._frameName);
    }
    this._visorSprite
      .setOrigin(this._base.originX, this._base.originY)
      .setTint(colour)
      .setVisible(true);
  }

  /** Puts the chosen hat on the helmet, or takes it off. */
  private _applyHat(): void {
    const textures = this._look.hat ? ensureHatTextures(this._scene, this._look.hat) : undefined;
    if (this._hat?.texture.key === textures?.front) {
      return;
    }
    this._hat?.destroy();
    this._hatBack?.destroy();
    this._hat = undefined;
    this._hatBack = undefined;
    this._hatRise = 0;
    if (!textures) {
      return;
    }
    const make = (key: string) =>
      new Phaser.GameObjects.Image(this._scene, 0, 0, key).setOrigin(0.5, HAT_BASE_Y / HAT_SIZE);
    this._hat = make(textures.front);
    // the front last, so it is drawn over everything else on the figure; the back first, so the
    // helmet is drawn over it and the hat wraps around the head
    this._root.add(this._hat);
    if (textures.back) {
      this._hatBack = make(textures.back);
      this._root.addAt(this._hatBack, 0);
    }
    this._placeHat();
    this._measureHatRise();
  }

  /**
   * Puts the hat where the helmet is in the frame being shown. One scale for both directions, so a
   * hat is never stretched; it turns a little with the head, and moves with the figure's own
   * squash and flip because it is part of the figure.
   */
  private _placeHat(): void {
    const hat = this._hat;
    const fit = this._look.hat ? hatFit[this._look.hat] : undefined;
    const spot = headSpotsOf(this._scene, this._atlasKey).get(this._frameName);
    this._showAntenna(!(hat && fit?.hidesAntenna && spot), spot);
    if (!hat || !fit || !spot) {
      hat?.setVisible(false);
      this._hatBack?.setVisible(false);
      return;
    }
    const place = hatPlacement(spot, fit.fitWidth, fit.dy);
    const frame = this._base.frame;
    [hat, this._hatBack].forEach(layer =>
      layer
        ?.setVisible(true)
        .setPosition(
          place.x - this._base.originX * frame.realWidth,
          place.y - this._base.originY * frame.realHeight,
        )
        .setRotation(place.rotation)
        .setScale((place.scale * HAT_SIZE) / layer.height),
    );
  }

  /**
   * Draws the figure with or without its antenna: a hat worn over the whole helmet hides it. The
   * frame is cropped at the top of the dome, so nothing else changes.
   */
  private _showAntenna(show: boolean, spot: { baseY: number; width: number } | undefined): void {
    const layers = [this._base, this._suit, this._visorSprite];
    if (show || !spot) {
      layers.forEach(layer => layer?.isCropped && layer.setCrop());
      return;
    }
    const top = domeTop({ x: 0, tilt: 0, ...spot });
    const { frame } = this._base;
    layers.forEach(layer => layer?.setCrop(0, top, frame.realWidth, frame.realHeight - top));
  }

  /** Works out once per hat how far it reaches above the antenna, from the standing frame. */
  private _measureHatRise(): void {
    const fit = this._look.hat ? hatFit[this._look.hat] : undefined;
    const spot = headSpotsOf(this._scene, CREW_FIGURE_KEY).get('idle_00');
    const { frame } = this._base;
    this._hatRise =
      fit && spot
        ? hatRise(
            hatPlacement(spot, fit.fitWidth, fit.dy),
            HAT_BASE_Y - fit.topY,
            this._base.originY * frame.realHeight - this._figurePx,
          )
        : 0;
  }

  /** Gives the figure the chosen pet, or takes it away. */
  private _applyPet(): void {
    this._pet?.destroy();
    this._pet = undefined;
    const key = this._look.pet ? ensureItemTexture(this._scene, 'pet', this._look.pet) : undefined;
    if (!key) {
      return;
    }
    const id = this._look.pet ?? '';
    this._pet = new CrewPet(
      this._scene,
      key,
      gaitOf(id),
      petWalkTexture(this._scene, id),
      petRigTexture(this._scene, id),
    );
    this._pet.setAlpha(this._shown.alpha);
    this._pet.setSightMask(this._mask);
    this._syncPet();
  }

  /** A pet shows exactly when its owner does, and not while the owner is a ghost. */
  private _syncPet(): void {
    this._pet?.setVisible(this._shown.visible && !this._ghost && this._lastSpot !== undefined);
  }
}
