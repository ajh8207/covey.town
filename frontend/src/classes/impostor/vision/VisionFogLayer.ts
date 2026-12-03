// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import Phaser from 'phaser';
import SightMask from './SightMask';
import {
  FOG_HALF_SIZE_PX,
  FOG_OUTSIDE_ALPHA,
  FOG_TEXTURE_SIZE,
  MapSpot,
  SightRadii,
  fogAlphaAt,
  fogTextureKeyOf,
} from './VisionFog';

/**
 * Draw order of the fog: above the ship, the crew, their names, bodies and effects on the floor
 * (all below 40), and below the on-screen HUD, prompts and task panels (600 and up).
 */
export const FOG_DEPTH = 100;

/** How many colour stops the soft edge is drawn with; enough for a smooth S-curve. */
const EDGE_STOPS = 16;

/** The fog's colour: a blue-black, so the tinted ship looks like night rather than grey. */
const FOG_COLOUR = 0x04060a;

/**
 * The translucent tint outside a living player's sight in the ship (EX-13, EX-9): the ship stays
 * visible, darkened outside the circle of sight and in the walls' shadows. It only tints: who is
 * drawn is decided by SightMask.
 *
 * On WebGL it is one dark rectangle over the view, drawn through the sight mask inverted, so it
 * follows the walls' shadows and the circle's soft edge exactly. Without WebGL it is an image of
 * the circle alone, painted once per radius. Either way the camera zoom scales it like the map.
 */
export default class VisionFogLayer {
  private readonly _scene: Phaser.Scene;

  private readonly _image: Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle;

  private readonly _followsSight: boolean;

  /**
   * @param scene the ship scene; the layer removes itself when the scene shuts down
   * @param sight the player's sight, whose inverted mask shapes the fog on WebGL
   */
  constructor(scene: Phaser.Scene, sight?: SightMask) {
    this._scene = scene;
    const inverted = sight?.invertedMask;
    this._followsSight = inverted !== undefined;
    this._image = inverted
      ? scene.add
          .rectangle(
            0,
            0,
            FOG_HALF_SIZE_PX * 2,
            FOG_HALF_SIZE_PX * 2,
            FOG_COLOUR,
            FOG_OUTSIDE_ALPHA,
          )
          .setMask(inverted)
      : scene.add.image(0, 0, '__WHITE').setDisplaySize(FOG_HALF_SIZE_PX * 2, FOG_HALF_SIZE_PX * 2);
    this._image.setDepth(FOG_DEPTH).setVisible(false);
    scene.events.once('shutdown', () => this._image.destroy());
  }

  /**
   * Shows the fog around the player, or hides it.
   *
   * @param viewer where the player stands on the map
   * @param radii the sight's circles, or undefined for no fog
   */
  public update(viewer: MapSpot, radii: SightRadii | undefined): void {
    if (!radii) {
      this._image.setVisible(false);
      return;
    }
    if (!this._followsSight && this._image instanceof Phaser.GameObjects.Image) {
      const key = this._textureFor(radii);
      if (this._image.texture.key !== key) {
        this._image.setTexture(key).setDisplaySize(FOG_HALF_SIZE_PX * 2, FOG_HALF_SIZE_PX * 2);
      }
    }
    this._image.setPosition(viewer.x, viewer.y).setVisible(true);
  }

  /** @returns the key of the fog texture for these circles, painted now if it is the first use */
  private _textureFor(radii: SightRadii): string {
    const key = fogTextureKeyOf(radii);
    if (this._scene.textures.exists(key)) {
      return key;
    }
    const size = FOG_TEXTURE_SIZE;
    const texelsPerPx = size / (FOG_HALF_SIZE_PX * 2);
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
      gradient.addColorStop(at, `rgba(4, 6, 10, ${fogAlphaAt(distancePx, radii)})`);
    }
    // A radial gradient keeps its first colour inside the inner circle and its last outside the
    // outer one, so one fill paints the clear hole, the soft edge and the tint
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
    texture.refresh();
    texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
    return key;
  }
}
