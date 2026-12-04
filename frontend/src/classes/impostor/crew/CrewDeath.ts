// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The in-world death drop everyone sees when a crewmate is killed: the helmet snaps off and rolls
// away, a little blood splashes, the body falls back. It stays on its last frame as the body. It
// is drawing only: the server decides every kill, and the killer is free to move at once.
import Phaser from 'phaser';
import { SightDraw, applySightMask } from '../vision/SightMask';
import { deathFrameName } from './CrewLook';

const DEATH_PATH = '/assets/ui/crew3d';

/**
 * Queues the death-drop atlases for loading.
 *
 * @param scene the scene that is preloading
 */
export function preloadCrewDeath(scene: Phaser.Scene): void {
  ['death', 'death_victim'].forEach(key =>
    scene.load.atlas(key, `${DEATH_PATH}/${key}.png`, `${DEATH_PATH}/${key}.json`),
  );
}

/** One death drop, and afterwards the body it leaves. */
export default class CrewDeath {
  private readonly _root: Phaser.GameObjects.Container;

  private readonly _sprites: Phaser.GameObjects.Sprite[];

  private _elapsedS = 0;

  /**
   * Starts a death drop.
   *
   * @param scene the scene to draw in
   * @param feet the victim's feet, in map pixels (the body stays here)
   * @param fallsRight true to fall to the right (away from a killer on the left)
   * @param colour the victim's suit colour
   * @param figureHeightMapPx how tall a standing figure is drawn
   */
  constructor(
    scene: Phaser.Scene,
    feet: { x: number; y: number },
    fallsRight: boolean,
    colour: number,
    figureHeightMapPx: number,
  ) {
    this._sprites = ['death', 'death_victim'].map(key => {
      scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
      const sprite = new Phaser.GameObjects.Sprite(scene, 0, 0, key, 'death_00');
      const { frame } = sprite;
      if (frame.customPivot) {
        sprite.setOrigin(frame.pivotX, frame.pivotY);
      }
      return sprite;
    });
    // The suit mask is white; tinted and multiplied in, it colours the suit but not the ink.
    this._sprites[1].setTint(colour).setBlendMode(Phaser.BlendModes.MULTIPLY);
    this._root = scene.add.container(feet.x, feet.y, this._sprites);
    const meta = (
      scene.textures.get('death').customData as {
        meta?: { figureHeightPx?: number };
      }
    ).meta;
    const scale = figureHeightMapPx / (meta?.figureHeightPx ?? 286);
    // The frames fall to the left; mirror them to fall to the right.
    this._root.setScale(fallsRight ? -scale : scale, scale);
    this._root.setDepth(0.5 + feet.y / 100000);
  }

  /**
   * Moves the drop on; it holds on the body once finished.
   *
   * @param dtMs milliseconds since the last frame
   */
  public update(dtMs: number): void {
    this._elapsedS += Math.min(Math.max(dtMs, 0), 100) / 1000;
    const name = deathFrameName(this._elapsedS);
    this._sprites.forEach(sprite => sprite.setFrame(name, false, false));
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Draws the body as the local player's sight allows (EX-13): hidden out of sight, through the
   * sight mask, or faded as a whole where there is no mask.
   *
   * @param sight how to draw it this frame
   */
  public setSight(sight: SightDraw): void {
    this._root.setVisible(sight.visible).setAlpha(sight.alpha);
    applySightMask(this._root, sight.mask);
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /** The body's object in the scene, which the security monitor's pictures are told to show. */
  get displayObject(): Phaser.GameObjects.Container {
    return this._root;
  }

  /** Removes the body from the scene. */
  public destroy(): void {
    this._root.destroy();
  }
}
