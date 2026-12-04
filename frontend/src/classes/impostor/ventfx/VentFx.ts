// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Draws the ship's vents and everything that happens at them: the vent art from Kush's art repo
// (closed by default, open while someone goes in or comes out), the jump into and out of the hole
// with a puff of dust, the glide through the ducts to the next vent, and the arrows that pick it.
// It only draws: the server decides every vent move, and who is told about it. The motion and the
// timing are the pure rules in VentMotion.ts.
import Phaser from 'phaser';
import { PlayerID } from '../../../types/CoveyTownSocket';
import { CREW_FIGURE_KEY, CREW_SUIT_KEY } from '../crew/CrewFigure';
import { KIT_DISPLAY_FONT, bakeTexture } from '../hud/KitStyle';
import { SKELD_VENTS, VentNode } from '../VentNetwork';
import {
  ventArtAnchor,
  VENT_ART_WIDTH_PX,
  VENT_JUMP_MS,
  VENT_LID_CLOSE_AT_MS,
  VENT_LIP_BELOW_PX,
  ventOutlineOrigin,
  ventPuffAtMs,
  VENT_TRAVEL_MS,
  VENT_ARROW_BOB_HALF_MS,
  ventArrowMotion,
  VentPose,
  VentSpot,
  standsOnVent,
  ventEnterPose,
  ventExitPose,
} from './VentMotion';

/** Texture keys of the vent art. */
const VENT_CLOSED_KEY = 'vent-closed';
const VENT_OPEN_KEY = 'vent-open';
const VENT_PUFF_KEY = 'vent-puff';
/**
 * The coral glow outline that follows the vent's own shape, one for the closed vent and one for the
 * open one (made like the task consoles' outlines, see public/assets/ui/vents/README.md).
 */
const VENT_OUTLINE_KEY = 'vent-outline';
const VENT_OUTLINE_OPEN_KEY = 'vent-outline-open';
const VENT_ART_PATH = '/assets/ui/vents';

/** Colours from the art kit. */
const INK = 0x2a1e35;
const CREAM = 0xf4e6c8;
const CREAM_TEXT = '#f4e6c8';
const INK_TEXT = '#2a1e35';
const AMBER = 0xf5a54a;
const SEAFOAM = 0x7fc8b8;
const CORAL = 0xe8574a;
const NIGHT = 0x1b1830;

/** Depths on the ship: the vent lies on the floor, under every figure (they start at 0.5). */
const VENT_DEPTH = 0.2;
const OUTLINE_DEPTH = 0.21;
const ARROW_DEPTH = 30;
const DIM_DEPTH = 900;

/**
 * The box of the plain outline drawn if the outline image did not load, around the closed vent
 * relative to its spot, in map pixels.
 */
const fallbackOutlineBox = { x: -56, y: -27, width: 112, height: 54 };

/** How far from the vent the travel arrows sit, in map pixels. */
const ARROW_ORBIT_PX = 150;

/** The click target around each arrow (the size the old disc had), in map pixels. */
const ARROW_HIT_RADIUS_PX = 46;

/**
 * The chevron's outline, pointing along +x and centred on its own middle, in map pixels. It is
 * rotated to face the vent it leads to.
 */
const ARROW_SHAPE: ReadonlyArray<VentSpot> = [
  { x: 22, y: 0 },
  { x: -6, y: -28 },
  { x: -22, y: -28 },
  { x: 4, y: 0 },
  { x: -22, y: 28 },
  { x: -6, y: 28 },
];

/** How far behind the arrow's middle the number key sits, and how far ahead its name plate. */
const ARROW_CAP_BEHIND_PX = 52;
const ARROW_LABEL_AT_PX = 64;

/** The arrow's glow at rest, and how much bigger the arrow gets under the pointer. */
const ARROW_GLOW_ALPHA = 0.7;
const ARROW_HOVER_SCALE = 1.18;

/** How dark the view gets while gliding through the ducts (0 is not at all). */
const TRAVEL_DIM = 0.32;

/** The figure's height in atlas pixels if the atlas does not say (as in CrewFigure). */
const FALLBACK_FIGURE_PX = 292;

/** Who to draw jumping in or out of a vent. */
export interface VentJumper {
  /** The suit colour */
  colour: number;
  /** How tall a figure is drawn, in map pixels */
  figureHeightPx: number;
  /** Where the feet stand before going in, or land after coming out, in map pixels */
  feet: VentSpot;
}

/**
 * Where a travel arrow's name plate is anchored: its near end points at the arrow, so a plate to
 * the left of the vent grows leftwards and one to the right grows rightwards.
 *
 * @param across the arrow's direction across the screen, from -1 (left) to 1 (right)
 * @returns the plate's horizontal origin
 */
function labelOriginX(across: number): number {
  if (across < -0.3) {
    return 1;
  }
  return across > 0.3 ? 0 : 0.5;
}

/**
 * Queues the vent art for loading.
 *
 * @param scene the scene that is preloading
 */
export function preloadVentArt(scene: Phaser.Scene): void {
  scene.load.image(VENT_CLOSED_KEY, `${VENT_ART_PATH}/vent_closed.png`);
  scene.load.image(VENT_OPEN_KEY, `${VENT_ART_PATH}/vent_open.png`);
  scene.load.image(VENT_OUTLINE_KEY, `${VENT_ART_PATH}/vent_outline.png`);
  scene.load.image(VENT_OUTLINE_OPEN_KEY, `${VENT_ART_PATH}/vent_outline_open.png`);
}

/**
 * One vent on the map: its art (or a drawn stand-in) and the outline shown when it is in reach.
 */
class VentProp {
  private readonly _scene: Phaser.Scene;

  private readonly _vent: VentNode;

  /** The vent art, if it loaded */
  private readonly _art?: Phaser.GameObjects.Image;

  /** The drawn lid used when the art did not load */
  private readonly _fallbackLid?: Phaser.GameObjects.Graphics;

  /**
   * The outline shown when this vent is in reach: the coral glow image that follows the vent's
   * shape, or a plain rounded box if that image did not load.
   */
  private readonly _outline: Phaser.GameObjects.Image | Phaser.GameObjects.Graphics;

  private _closeTimer?: Phaser.Time.TimerEvent;

  private _artScale = 1;

  public constructor(scene: Phaser.Scene, vent: VentNode) {
    this._scene = scene;
    this._vent = vent;
    if (scene.textures.exists(VENT_CLOSED_KEY) && scene.textures.exists(VENT_OPEN_KEY)) {
      [VENT_CLOSED_KEY, VENT_OPEN_KEY].forEach(key =>
        scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR),
      );
      this._art = scene.add
        .image(vent.x, vent.y, VENT_CLOSED_KEY)
        .setOrigin(ventArtAnchor.x, ventArtAnchor.y)
        .setDepth(VENT_DEPTH);
      this._artScale = VENT_ART_WIDTH_PX / this._art.width;
      this._art.setScale(this._artScale);
    } else {
      // The look from before the vent art: a dark shaft under a grey grate that slides aside.
      scene.add
        .graphics()
        .setDepth(VENT_DEPTH - 0.01)
        .fillStyle(0x090d14, 0.98)
        .fillRoundedRect(vent.x - 36, vent.y - 24, 72, 48, 8);
      const lid = scene.add.graphics({ x: vent.x, y: vent.y }).setDepth(VENT_DEPTH);
      lid.fillStyle(0x374151, 0.98).fillRoundedRect(-36, -24, 72, 48, 8);
      lid.lineStyle(3, 0x9ca3af, 0.95).strokeRoundedRect(-36, -24, 72, 48, 8);
      for (let i = -20; i <= 20; i += 10) {
        lid.lineBetween(i, -16, i, 16);
      }
      this._fallbackLid = lid;
    }
    this._outline = scene.textures.exists(VENT_OUTLINE_KEY)
      ? this._outlineImage()
      : this._outlineBox();
    // The same pulse as the task consoles' outlines.
    scene.tweens.add({
      targets: this._outline,
      alpha: { from: 1, to: 0.45 },
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
  }

  /** Shows or hides the outline that says this vent is in reach. */
  public setHighlighted(highlighted: boolean): void {
    if (this._outline.visible !== highlighted) {
      this._outline.setVisible(highlighted);
    }
  }

  /**
   * Pops the lid open, then snaps it shut a moment later.
   *
   * @param closeAfterMs how long it stays open, in ms
   */
  public openBriefly(closeAfterMs: number): void {
    this._closeTimer?.remove(false);
    if (this._art) {
      this._scene.tweens.killTweensOf(this._art);
      this._art.setTexture(VENT_OPEN_KEY).setX(this._vent.x);
      this._followArt(VENT_OUTLINE_OPEN_KEY);
      this._art.setScale(this._artScale * 1.04, this._artScale * 0.8);
      this._scene.tweens.add({
        targets: this._art,
        scaleX: this._artScale,
        scaleY: this._artScale,
        duration: 170,
        ease: 'Back.Out',
      });
    } else if (this._fallbackLid) {
      this._scene.tweens.killTweensOf(this._fallbackLid);
      this._scene.tweens.add({
        targets: this._fallbackLid,
        x: this._vent.x + 38,
        y: this._vent.y - 10,
        duration: 130,
        ease: 'Cubic.Out',
      });
    }
    this._closeTimer = this._scene.time.delayedCall(closeAfterMs, () => this._close());
  }

  /** A quick shake of the closed lid, as air or a body rushes through underneath. */
  public rattle(): void {
    if (!this._art || this._art.texture.key !== VENT_CLOSED_KEY) {
      return;
    }
    this._scene.tweens.killTweensOf(this._art);
    this._art.setX(this._vent.x);
    this._scene.tweens.add({
      targets: this._art,
      x: this._vent.x + 3,
      duration: 40,
      yoyo: true,
      repeat: 2,
      ease: 'Sine.InOut',
      onComplete: () => this._art?.setX(this._vent.x),
    });
  }

  /**
   * The glow outline image of this vent, sitting exactly on the closed art. It is made at one image
   * pixel per map pixel, so no scaling is needed.
   */
  private _outlineImage(): Phaser.GameObjects.Image {
    this._scene.textures.get(VENT_OUTLINE_KEY).setFilter(Phaser.Textures.FilterMode.LINEAR);
    const image = this._scene.add
      .image(this._vent.x, this._vent.y, VENT_OUTLINE_KEY)
      .setDepth(OUTLINE_DEPTH)
      .setVisible(false);
    this._originOf(image);
    return image;
  }

  /** The stand-in outline: a coral glow, a coral line and a thin cream line around the vent. */
  private _outlineBox(): Phaser.GameObjects.Graphics {
    const { x, y, width, height } = fallbackOutlineBox;
    const box = this._scene.add
      .graphics({ x: this._vent.x, y: this._vent.y })
      .setDepth(OUTLINE_DEPTH)
      .setVisible(false);
    box.lineStyle(20, CORAL, 0.28).strokeRoundedRect(x, y, width, height, 16);
    box.lineStyle(7, CORAL, 1).strokeRoundedRect(x, y, width, height, 14);
    box.lineStyle(2, CREAM, 1).strokeRoundedRect(x + 5, y + 5, width - 10, height - 10, 10);
    return box;
  }

  /** Puts an outline image's origin on the vent's spot, wherever that is inside the image. */
  private _originOf(image: Phaser.GameObjects.Image): void {
    const origin = ventOutlineOrigin(image.width, image.height);
    image.setOrigin(origin.x, origin.y);
  }

  /**
   * Gives the outline the shape of the art that was just swapped in (open or closed), if the
   * outline image for it loaded.
   *
   * @param key the texture key of the outline to show
   */
  private _followArt(key: string): void {
    if (this._outline instanceof Phaser.GameObjects.Image && this._scene.textures.exists(key)) {
      this._outline.setTexture(key);
      this._originOf(this._outline);
    }
  }

  private _close(): void {
    this._closeTimer = undefined;
    if (this._art) {
      this._scene.tweens.killTweensOf(this._art);
      this._art.setTexture(VENT_CLOSED_KEY).setX(this._vent.x);
      this._followArt(VENT_OUTLINE_KEY);
      this._art.setScale(this._artScale * 1.07, this._artScale * 0.9);
      this._scene.tweens.add({
        targets: this._art,
        scaleX: this._artScale,
        scaleY: this._artScale,
        duration: 150,
        ease: 'Back.Out',
        onComplete: () => this.rattle(),
      });
    } else if (this._fallbackLid) {
      this._scene.tweens.killTweensOf(this._fallbackLid);
      this._scene.tweens.add({
        targets: this._fallbackLid,
        x: this._vent.x,
        y: this._vent.y,
        duration: 140,
        ease: 'Cubic.In',
      });
    }
  }
}

/**
 * The ship's vents and their animations. The scene tells it what happened (the server said so);
 * it draws it.
 */
export default class VentFx {
  private readonly _scene: Phaser.Scene;

  private readonly _textResolution: number;

  private readonly _props = new Map<string, VentProp>();

  private readonly _arrows: Phaser.GameObjects.Container;

  /** The vents the arrows lead to, in the order they are numbered */
  private _arrowTargets: VentNode[] = [];

  /** Other players whose figure is not drawn while their vent jump plays: until when, scene ms */
  private readonly _hidden = new Map<PlayerID, number>();

  /** When the glide through the ducts ends, in scene ms */
  private _travelUntil = 0;

  private _dim?: Phaser.GameObjects.Rectangle;

  /**
   * Draws every vent, closed.
   *
   * @param scene the ship scene (the vent art must already be loaded, or it falls back)
   * @param textResolution the text resolution, so the arrow labels stay sharp at the ship's zoom
   */
  public constructor(scene: Phaser.Scene, textResolution: number) {
    this._scene = scene;
    this._textResolution = textResolution;
    SKELD_VENTS.forEach(vent => this._props.set(vent.id, new VentProp(scene, vent)));
    this._arrows = scene.add.container(0, 0).setDepth(ARROW_DEPTH).setVisible(false);
    bakeTexture(scene, VENT_PUFF_KEY, 40, 40, Phaser.Textures.FilterMode.LINEAR, pen => {
      pen.fillStyle(CREAM, 0.9).fillCircle(20, 20, 17);
      pen.fillStyle(0xd9c7a3, 0.8).fillCircle(24, 24, 10);
    });
  }

  /** True while the camera glides through the ducts to the next vent. */
  public get travelling(): boolean {
    return this._scene.time.now < this._travelUntil;
  }

  /** The vents the arrows lead to, numbered from 1 in this order. */
  public get arrowTargets(): ReadonlyArray<VentNode> {
    return this._arrowTargets;
  }

  /**
   * Outlines the vent in reach, and no other.
   *
   * @param ventID the vent in reach, if any
   */
  public highlight(ventID: string | undefined): void {
    this._props.forEach((prop, id) => prop.setHighlighted(id === ventID));
  }

  /**
   * Plays someone going into a vent, or coming out: the lid pops open, the figure (if this viewer
   * may see it) hops in and sinks, or springs out and lands, a puff of dust leaves the hole, and
   * the lid snaps shut.
   *
   * @param vent the vent
   * @param mode going in or coming out
   * @param jumper who to draw jumping, or undefined to show only the lid and the puff
   */
  public playJump(vent: VentNode, mode: 'enter' | 'exit', jumper?: VentJumper): void {
    this._props.get(vent.id)?.openBriefly(VENT_LID_CLOSE_AT_MS);
    this._scene.time.delayedCall(ventPuffAtMs[mode], () => this._puff(vent));
    if (jumper) {
      this._jumpFigure(vent, mode, jumper);
    }
  }

  /**
   * Glides the camera through the ducts from one vent to the next, while the view dims a little and
   * a duct path pulses between them, then follows the player again.
   *
   * @param from the vent left
   * @param to the vent arrived at
   * @param follow what the camera follows afterwards (the player)
   */
  public playTravel(from: VentSpot, to: VentSpot, follow: Phaser.GameObjects.GameObject): void {
    const scene = this._scene;
    const camera = scene.cameras.main;
    this._travelUntil = scene.time.now + VENT_TRAVEL_MS;
    camera.stopFollow();
    camera.centerOn(from.x, from.y);
    camera.pan(to.x, to.y, VENT_TRAVEL_MS, 'Sine.easeInOut', true, (_cam, progress) => {
      if (progress >= 1) {
        camera.startFollow(follow, false);
      }
    });
    this._dimView();
    this._ductPath(from, to);
    this._propAt(from)?.rattle();
    scene.time.delayedCall(VENT_TRAVEL_MS, () => this._propAt(to)?.rattle());
  }

  /**
   * Stops a glide at once and follows the player again (for example when a meeting starts).
   *
   * @param follow what the camera follows (the player)
   */
  public stopTravel(follow: Phaser.GameObjects.GameObject): void {
    if (!this.travelling) {
      return;
    }
    this._travelUntil = 0;
    const camera = this._scene.cameras.main;
    camera.panEffect.reset();
    camera.startFollow(follow, false);
  }

  /**
   * Puts the travel arrows around the vent this player is in, one per connected vent, each with
   * its number key; or takes them away.
   *
   * @param current the vent this player is in, or undefined to remove the arrows
   * @param targets the vents connected to it
   * @param onPick called with the vent whose arrow is clicked
   * @param showAfterMs how long to wait before they fade in (the end of a glide)
   */
  public showArrows(
    current: VentNode | undefined,
    targets: ReadonlyArray<VentNode>,
    onPick: (target: VentNode) => void,
    showAfterMs: number,
  ): void {
    const arrows = this._arrows;
    this._scene.tweens.killTweensOf(arrows);
    // Each arrow slides forever: stop that before its objects go.
    arrows.list.forEach(button =>
      this._scene.tweens.killTweensOf((button as Phaser.GameObjects.Container).list),
    );
    arrows.removeAll(true);
    this._arrowTargets = current ? [...targets] : [];
    if (!current || targets.length === 0) {
      arrows.setVisible(false);
      return;
    }
    arrows.setPosition(current.x, current.y).setVisible(true).setAlpha(0);
    targets.forEach((target, index) =>
      arrows.add(this._arrow(current, target, index + 1, () => onPick(target))),
    );
    this._scene.tweens.add({
      targets: arrows,
      alpha: 1,
      delay: showAfterMs,
      duration: 160,
      ease: 'Sine.Out',
    });
  }

  /**
   * Stops drawing another player's figure while their jump into or out of a vent plays, so the
   * jumping figure is the only one on screen.
   *
   * @param playerID who
   * @param forMs for how long, in ms
   */
  public hideFigure(playerID: PlayerID, forMs: number): void {
    this._hidden.set(playerID, this._scene.time.now + forMs);
  }

  /**
   * Whether another player's figure is hidden by a vent jump this frame.
   *
   * @param playerID who
   * @returns true to leave them out
   */
  public hides(playerID: PlayerID): boolean {
    const until = this._hidden.get(playerID);
    if (until !== undefined && this._scene.time.now >= until) {
      this._hidden.delete(playerID);
      return false;
    }
    return until !== undefined;
  }

  /** Shows every hidden figure again (the match ended, or a meeting pulled everyone out). */
  public showAllFigures(): void {
    this._hidden.clear();
  }

  private _propAt(spot: VentSpot): VentProp | undefined {
    const vent = SKELD_VENTS.find(each => standsOnVent(spot, [each]));
    return vent ? this._props.get(vent.id) : undefined;
  }

  /** A few soft cream puffs that burst out of the hole and fade. */
  private _puff(vent: VentNode): void {
    const count = 7;
    for (let i = 0; i < count; i += 1) {
      const angle = Math.PI + (Math.PI * i) / (count - 1);
      const puff = this._scene.add
        .image(vent.x + Math.cos(angle) * 20, vent.y + 6, VENT_PUFF_KEY)
        .setDepth(0.5 + (vent.y + VENT_LIP_BELOW_PX + 40) / 100000)
        .setScale(0.6)
        .setAlpha(0.9);
      this._scene.tweens.add({
        targets: puff,
        x: vent.x + Math.cos(angle) * 78,
        y: vent.y + Math.sin(angle) * 30 - 18,
        scale: 1.5,
        alpha: 0,
        duration: 420,
        ease: 'Quad.Out',
        onComplete: () => puff.destroy(),
      });
    }
  }

  /**
   * The figure hopping into the hole and sinking, or springing out. It is cut off along the
   * vent's front lip, and it also fades at the hidden end, so it never floats if the cut fails.
   */
  private _jumpFigure(vent: VentNode, mode: 'enter' | 'exit', jumper: VentJumper): void {
    const scene = this._scene;
    const figure = this._figure(jumper.colour);
    const baseScale = jumper.figureHeightPx / figure.atlasHeightPx;
    const lipY = vent.y + VENT_LIP_BELOW_PX;
    const maskShape = scene.make.graphics({}, false);
    maskShape.fillStyle(0xffffff).fillRect(vent.x - 400, lipY - 1200, 800, 1200);
    const mask = maskShape.createGeometryMask();
    const fadeFrom = jumper.figureHeightPx * 0.55;
    const pose = (progress: number): void => {
      const at: VentPose =
        mode === 'enter'
          ? ventEnterPose(progress, jumper.figureHeightPx)
          : ventExitPose(progress, jumper.figureHeightPx);
      const x = jumper.feet.x + (vent.x - jumper.feet.x) * at.toHole;
      const feetY = jumper.feet.y + (vent.y - jumper.feet.y) * at.toHole + at.sink;
      figure.root
        .setPosition(x, feetY - at.lift)
        .setScale(baseScale * at.scaleX, baseScale * at.scaleY)
        .setDepth(0.5 + Math.min(feetY, lipY) / 100000)
        .setAlpha(at.sink > fadeFrom ? Math.max(0, 1 - (at.sink - fadeFrom) / fadeFrom) : 1);
      if (at.sink > 0 && !figure.root.mask) {
        figure.root.setMask(mask);
      } else if (at.sink === 0 && figure.root.mask) {
        figure.root.clearMask();
      }
    };
    const progress = { value: 0 };
    pose(0);
    scene.tweens.add({
      targets: progress,
      value: 1,
      duration: VENT_JUMP_MS,
      onUpdate: () => pose(progress.value),
      onComplete: () => {
        figure.root.destroy();
        mask.destroy();
        maskShape.destroy();
      },
    });
  }

  /**
   * A standing crew figure in a suit colour, from the same rendered frames as CrewFigure (the inked
   * picture with the tinted suit mask multiplied in), or a plain silhouette in the art kit's style
   * if the frames did not load.
   */
  private _figure(colour: number): { root: Phaser.GameObjects.Container; atlasHeightPx: number } {
    const scene = this._scene;
    if (scene.textures.exists(CREW_FIGURE_KEY) && scene.textures.exists(CREW_SUIT_KEY)) {
      const base = scene.add.sprite(0, 0, CREW_FIGURE_KEY, 'idle_00');
      const suit = scene.add.sprite(0, 0, CREW_SUIT_KEY, 'idle_00').setTint(colour);
      suit.setBlendMode(Phaser.BlendModes.MULTIPLY);
      [base, suit].forEach(sprite => {
        if (sprite.frame.customPivot) {
          sprite.setOrigin(sprite.frame.pivotX, sprite.frame.pivotY);
        }
      });
      const meta = (
        scene.textures.get(CREW_FIGURE_KEY).customData as { meta?: { figureHeightPx?: number } }
      ).meta;
      return {
        root: scene.add.container(0, 0, [base, suit]),
        atlasHeightPx: meta?.figureHeightPx ?? FALLBACK_FIGURE_PX,
      };
    }
    const silhouette = scene.add.graphics();
    silhouette.fillStyle(INK, 1).fillRoundedRect(-52, -150, 104, 150, 44);
    silhouette.fillStyle(colour, 1).fillRoundedRect(-46, -144, 92, 138, 40);
    silhouette.fillStyle(AMBER, 1).fillRoundedRect(-10, -120, 50, 30, 14);
    return { root: scene.add.container(0, 0, [silhouette]), atlasHeightPx: 150 };
  }

  /** Dims the whole view for the glide, and brings it back. */
  private _dimView(): void {
    const scene = this._scene;
    const camera = scene.cameras.main;
    const { zoom } = camera;
    this._dim?.destroy();
    // Objects that ignore scrolling are still scaled by the zoom about the view's centre.
    const dim = scene.add
      .rectangle(
        camera.width / 2,
        camera.height / 2,
        (camera.width / zoom) * 1.2,
        (camera.height / zoom) * 1.2,
        NIGHT,
        1,
      )
      .setScrollFactor(0)
      .setDepth(DIM_DEPTH)
      .setAlpha(0);
    this._dim = dim;
    scene.tweens.add({
      targets: dim,
      alpha: TRAVEL_DIM,
      duration: VENT_TRAVEL_MS / 2,
      yoyo: true,
      ease: 'Sine.InOut',
      onComplete: () => {
        dim.destroy();
        if (this._dim === dim) {
          this._dim = undefined;
        }
      },
    });
  }

  /** A glowing duct from one vent to the other, with chevrons along it, that pulses once. */
  private _ductPath(from: VentSpot, to: VentSpot): void {
    const scene = this._scene;
    const path = scene.add
      .graphics()
      .setDepth(DIM_DEPTH + 1)
      .setAlpha(0);
    path.lineStyle(34, SEAFOAM, 0.18).lineBetween(from.x, from.y, to.x, to.y);
    path.lineStyle(14, INK, 0.85).lineBetween(from.x, from.y, to.x, to.y);
    path.lineStyle(6, SEAFOAM, 1).lineBetween(from.x, from.y, to.x, to.y);
    const angle = Math.atan2(to.y - from.y, to.x - from.x);
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    const count = Math.max(2, Math.floor(length / 260));
    path.fillStyle(AMBER, 1);
    for (let i = 1; i <= count; i += 1) {
      const share = i / (count + 1);
      const cx = from.x + (to.x - from.x) * share;
      const cy = from.y + (to.y - from.y) * share;
      const point = (ahead: number, side: number) => ({
        x: cx + Math.cos(angle) * ahead - Math.sin(angle) * side,
        y: cy + Math.sin(angle) * ahead + Math.cos(angle) * side,
      });
      const [tip, left, right] = [point(18, 0), point(-12, -16), point(-12, 16)];
      path.fillTriangle(tip.x, tip.y, left.x, left.y, right.x, right.y);
    }
    scene.tweens.add({
      targets: path,
      alpha: 0.9,
      duration: VENT_TRAVEL_MS * 0.4,
      yoyo: true,
      hold: VENT_TRAVEL_MS * 0.2,
      ease: 'Sine.InOut',
      onComplete: () => path.destroy(),
    });
  }

  /**
   * One travel arrow in the art kit's style: just a bold amber chevron with an ink outline and a
   * soft seafoam glow that hugs its shape (no disc behind it). It slides gently towards the vent it
   * leads to and back, forever. The room's name plate and the number key stay still beside it, so
   * they stay easy to read.
   */
  private _arrow(
    current: VentNode,
    target: VentNode,
    index: number,
    onPick: () => void,
  ): Phaser.GameObjects.Container {
    const scene = this._scene;
    const motion = ventArrowMotion(current, target, index);
    const { angle } = motion;
    const button = scene.add.container(
      Math.cos(angle) * ARROW_ORBIT_PX,
      Math.sin(angle) * ARROW_ORBIT_PX,
    );
    // Nothing is drawn for the hit area: it only keeps the click target the size the disc had.
    const hitZone = scene.add
      .circle(0, 0, ARROW_HIT_RADIUS_PX, INK, 0)
      .setInteractive({ useHandCursor: true });
    const shape = ARROW_SHAPE.map(point => new Phaser.Geom.Point(point.x, point.y));
    const glow = scene.add.graphics().setRotation(angle).setAlpha(ARROW_GLOW_ALPHA);
    glow.lineStyle(20, SEAFOAM, 0.14).strokePoints(shape, true, true);
    glow.lineStyle(12, SEAFOAM, 0.22).strokePoints(shape, true, true);
    const chevron = scene.add.graphics().setRotation(angle);
    chevron.fillStyle(AMBER, 1).fillPoints(shape, true, true);
    chevron.lineStyle(5, INK, 1).strokePoints(shape, true, true);
    const arrow = scene.add.container(0, 0, [glow, chevron]);
    // The number key sits behind the arrow's tail (towards the vent), where the slide never goes.
    const capAt = -ARROW_CAP_BEHIND_PX;
    const capX = Math.cos(angle) * capAt;
    const capY = Math.sin(angle) * capAt;
    const cap = scene.add.circle(capX, capY, 16, CREAM, 1).setStrokeStyle(3, INK, 1);
    const capText = scene.add
      .text(capX, capY, String(index + 1), {
        fontFamily: KIT_DISPLAY_FONT,
        fontSize: '20px',
        color: INK_TEXT,
        resolution: this._textResolution,
      })
      .setOrigin(0.5);
    const label = scene.add
      .text(
        Math.cos(angle) * ARROW_LABEL_AT_PX,
        Math.sin(angle) * ARROW_LABEL_AT_PX + 4,
        target.label.toUpperCase(),
        {
          fontFamily: KIT_DISPLAY_FONT,
          fontSize: '22px',
          color: CREAM_TEXT,
          backgroundColor: 'rgba(42, 30, 53, 0.9)',
          padding: { x: 10, y: 5 },
          resolution: this._textResolution,
        },
      )
      .setOrigin(labelOriginX(Math.cos(angle)), 0.5);
    hitZone.on('pointerover', () => {
      arrow.setScale(ARROW_HOVER_SCALE);
      glow.setAlpha(1);
    });
    hitZone.on('pointerout', () => {
      arrow.setScale(1);
      glow.setAlpha(ARROW_GLOW_ALPHA);
    });
    hitZone.on('pointerdown', onPick);
    scene.tweens.add({
      targets: arrow,
      x: motion.slideX,
      y: motion.slideY,
      delay: motion.delayMs,
      duration: VENT_ARROW_BOB_HALF_MS,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    button.add([hitZone, arrow, cap, capText, label]);
    return button;
  }
}
