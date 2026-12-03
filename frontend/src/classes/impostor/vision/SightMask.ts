// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import Phaser from 'phaser';
import { keepMaskTargetsSized } from './MaskTargets';
import { lineOfSight, shadowQuads, visibilityPolygon } from './VisibilityPolygon';
import {
  MapSpot,
  SIGHT_BOUND_MARGIN_PX,
  SIGHT_REDRAW_DISTANCE_PX,
  SIGHT_TEXTURE_SIZE,
  SightRadii,
  SightShape,
  circleSight,
  intersectedSight,
  sightAlphaAt,
  sightTextureKeyOf,
} from './VisionFog';
import WallMap from './WallMap';

/** How one object (another crewmate, their name, a body) is drawn this frame. */
export interface SightDraw {
  /** Whether to draw it at all: false once it is wholly out of sight */
  visible: boolean;
  /** What to multiply its own alpha by (the fade, when there is no mask to do it per pixel) */
  alpha: number;
  /** The mask to draw it through, or undefined for none */
  mask: Phaser.Display.Masks.BitmapMask | undefined;
}

/** How everything is drawn when sight is not limited (ghosts, meetings, the lobby). */
export const fullSight: SightDraw = { visible: true, alpha: 1, mask: undefined };

/** Anything that can be drawn through a mask: a container, a text, a sprite, a graphics. */
type Maskable = Phaser.GameObjects.Components.Mask;

/**
 * Puts an object behind the sight mask, or takes it out, only when that changes.
 *
 * @param object the object to mask
 * @param mask the mask, or undefined for none
 */
export function applySightMask(object: Maskable, mask: SightDraw['mask']): void {
  if (mask && object.mask !== mask) {
    object.setMask(mask);
  } else if (!mask && object.mask) {
    object.clearMask();
  }
}

/** How many colour stops the soft edge of the mask is drawn with. */
const EDGE_STOPS = 16;

/**
 * What the local player can see of the other crewmates, bodies and their effects (EX-13 and
 * EX-9): inside the soft circle of sight AND not behind a wall. Others are drawn through it; the
 * fog tints the ship everywhere else.
 *
 * On WebGL the sight is a render texture used as a bitmap mask: the soft white disc of the circle
 * with the walls' shadows erased from it, so a crewmate half behind a corner shows only the half
 * in view, and one walking out of the circle fades pixel by pixel. It is redrawn only when the
 * player has moved a couple of pixels. On the Canvas renderer, which has no bitmap masks, each
 * object fades as a whole by how much of it is in view (`visibilityAt`). Either way an object
 * wholly out of view is not drawn at all.
 */
export default class SightMask {
  private readonly _scene: Phaser.Scene;

  private readonly _walls?: WallMap;

  /** The sight drawn as a texture; not on screen itself, only through the objects it masks */
  private readonly _canvas?: Phaser.GameObjects.RenderTexture;

  /** Paints the shadows into the canvas; not on screen */
  private readonly _shadowPen?: Phaser.GameObjects.Graphics;

  private readonly _mask?: Phaser.Display.Masks.BitmapMask;

  private readonly _invertedMask?: Phaser.Display.Masks.BitmapMask;

  /** The sight this frame, or undefined when it is not limited */
  private _shape?: SightShape;

  /** Where and with which circles the sight was last worked out */
  private _drawnAt?: { viewer: MapSpot; radii: SightRadii; lineOfSight: SightShape };

  /**
   * @param scene the ship scene; the mask is destroyed when the scene shuts down
   * @param walls the walls that block sight, or undefined for the circle alone
   */
  constructor(scene: Phaser.Scene, walls?: WallMap) {
    this._scene = scene;
    this._walls = walls;
    const { renderer } = scene.sys.game;
    if (renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer) {
      // Without this the masks are drawn into framebuffers of the game's first size, and land
      // away from the player once the ship scene resizes the view (see MaskTargets.ts)
      const stopSizing = keepMaskTargetsSized(renderer);
      const size = SIGHT_TEXTURE_SIZE;
      this._canvas = scene.make.renderTexture({ x: 0, y: 0, width: size, height: size }, false);
      this._shadowPen = scene.make.graphics({}, false);
      this._mask = new Phaser.Display.Masks.BitmapMask(scene, this._canvas);
      this._invertedMask = new Phaser.Display.Masks.BitmapMask(scene, this._canvas);
      this._invertedMask.invertAlpha = true;
      scene.events.once('shutdown', () => {
        stopSizing();
        this._mask?.destroy();
        this._invertedMask?.destroy();
        this._shadowPen?.destroy();
        this._canvas?.destroy();
      });
    }
  }

  /**
   * The same sight inverted: shows what the player cannot see. The fog is drawn through it, so the
   * ship is tinted outside the circle and in the walls' shadows alike. Undefined without WebGL.
   */
  get invertedMask(): Phaser.Display.Masks.BitmapMask | undefined {
    return this._invertedMask;
  }

  /**
   * Centres the sight on the player for this frame, and works out the walls' shadows again if the
   * player has moved since the last time.
   *
   * @param viewer where the player stands on the map
   * @param radii the sight's circles, or undefined when sight is not limited
   */
  public update(viewer: MapSpot, radii: SightRadii | undefined): void {
    if (!radii) {
      this._shape = undefined;
      this._drawnAt = undefined;
      return;
    }
    const last = this._drawnAt;
    if (
      !last ||
      last.radii.clearPx !== radii.clearPx ||
      Math.hypot(viewer.x - last.viewer.x, viewer.y - last.viewer.y) >= SIGHT_REDRAW_DISTANCE_PX
    ) {
      this._drawnAt = { viewer: { ...viewer }, radii, lineOfSight: this._redraw(viewer, radii) };
    }
    const lineOfSightNow = this._drawnAt?.lineOfSight;
    this._shape = lineOfSightNow
      ? intersectedSight(circleSight(viewer, radii), lineOfSightNow)
      : circleSight(viewer, radii);
  }

  /**
   * @param point where the object stands on the map (a body's centre)
   * @returns how much of an object there the player sees now, from 0 to 1 (1 when sight is not
   * limited)
   */
  public visibilityAt(point: MapSpot): number {
    return this._shape ? this._shape(point) : 1;
  }

  /**
   * @param point where the object stands on the map (a body's centre)
   * @returns how to draw an object standing there this frame
   */
  public drawFor(point: MapSpot): SightDraw {
    if (!this._shape) {
      return fullSight;
    }
    const seen = this.visibilityAt(point);
    if (this._mask) {
      return { visible: seen > 0, alpha: 1, mask: this._mask };
    }
    return { visible: seen > 0, alpha: seen, mask: undefined };
  }

  /**
   * Works out the visible area around the player and, on WebGL, paints it: the soft disc of sight
   * with the shadows erased.
   *
   * @returns the line of sight from this spot
   */
  private _redraw(viewer: MapSpot, radii: SightRadii): SightShape {
    const halfSize = radii.edgePx + SIGHT_BOUND_MARGIN_PX;
    const visible = this._walls
      ? visibilityPolygon(viewer, this._walls.segmentsNear(viewer, halfSize), halfSize)
      : undefined;
    const canvas = this._canvas;
    const pen = this._shadowPen;
    if (canvas && pen) {
      const size = SIGHT_TEXTURE_SIZE;
      const texelsPerPx = size / (radii.edgePx * 2);
      canvas.setPosition(viewer.x, viewer.y).setDisplaySize(radii.edgePx * 2, radii.edgePx * 2);
      canvas.clear();
      canvas.draw(this._discTexture(radii), 0, 0);
      if (visible) {
        pen.clear();
        pen.fillStyle(0xffffff, 1);
        shadowQuads(viewer, visible, halfSize * 2).forEach(quad =>
          pen.fillPoints(
            quad.map(corner => ({
              x: (corner.x - viewer.x) * texelsPerPx + size / 2,
              y: (corner.y - viewer.y) * texelsPerPx + size / 2,
            })),
            true,
          ),
        );
        canvas.erase(pen);
      }
    }
    return visible ? lineOfSight(visible) : () => 1;
  }

  /** @returns the key of the soft disc texture for these circles, painted now if it is new */
  private _discTexture(radii: SightRadii): string {
    const key = sightTextureKeyOf(radii);
    if (this._scene.textures.exists(key)) {
      return key;
    }
    const size = SIGHT_TEXTURE_SIZE;
    const texelsPerPx = size / (radii.edgePx * 2);
    const texture = this._scene.textures.createCanvas(
      key,
      size,
      size,
    ) as Phaser.Textures.CanvasTexture;
    const ctx = texture.getContext();
    const centre = size / 2;
    const gradient = ctx.createRadialGradient(
      centre,
      centre,
      radii.clearPx * texelsPerPx,
      centre,
      centre,
      radii.edgePx * texelsPerPx,
    );
    for (let stop = 0; stop <= EDGE_STOPS; stop += 1) {
      const at = stop / EDGE_STOPS;
      const distancePx = radii.clearPx + at * (radii.edgePx - radii.clearPx);
      gradient.addColorStop(at, `rgba(255, 255, 255, ${sightAlphaAt(distancePx, radii)})`);
    }
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    texture.refresh();
    texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
    return key;
  }
}
