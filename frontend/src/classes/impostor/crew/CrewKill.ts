// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Plays one kill animation (rendered from the Blender rig) at the victim's feet: the inked picture,
// plus the killer's and the victim's suit masks, each tinted and multiplied in. When it ends, the
// victim's last frame stays as the body. It is drawing only: the server decides every kill.
import Phaser from 'phaser';
import { KILL_FPS, KILL_FRAMES, KILL_NAMES, KillName, killFrameName } from './CrewLook';

const KILL_PATH = '/assets/ui/crew3d';

const LAYERS = ['', '_killer', '_victim'] as const;

/** What the kill atlases say about themselves. */
export interface KillMeta {
  /** A standing figure's height in atlas pixels, feet to antenna tip */
  figureHeightPx: number;
  /** Where the killer's feet are, in atlas pixels from the victim's feet (negative is left) */
  killerOffsetPx: number;
}

/**
 * Queues every kill atlas for loading.
 *
 * @param scene the scene that is preloading
 */
export function preloadCrewKills(scene: Phaser.Scene): void {
  KILL_NAMES.forEach(kill =>
    LAYERS.forEach(layer => {
      const key = `kill_${kill}${layer}`;
      scene.load.atlas(key, `${KILL_PATH}/${key}.png`, `${KILL_PATH}/${key}.json`);
    }),
  );
}

/**
 * What a kill's low-resolution atlas says about its layout.
 *
 * @param scene the scene the atlases are loaded in
 * @param kill which kill
 * @returns the standing figure's height and the killer's offset, in atlas pixels
 */
export function killMeta(scene: Phaser.Scene, kill: KillName): KillMeta {
  const data = scene.textures.get(`kill_${kill}`).customData as { meta?: Partial<KillMeta> };
  return {
    figureHeightPx: data.meta?.figureHeightPx ?? 185,
    killerOffsetPx: data.meta?.killerOffsetPx ?? -135,
  };
}

/**
 * How far the killer stands from the victim in a kill, in map pixels, for a figure drawn
 * figureHeightMapPx tall.
 *
 * @param scene the scene the atlases are loaded in
 * @param kill which kill
 * @param figureHeightMapPx how tall a standing figure is drawn
 * @returns the distance, always positive
 */
export function killGapMapPx(
  scene: Phaser.Scene,
  kill: KillName,
  figureHeightMapPx: number,
): number {
  const meta = killMeta(scene, kill);
  return (Math.abs(meta.killerOffsetPx) * figureHeightMapPx) / meta.figureHeightPx;
}

/** One kill being played, and afterwards the body it leaves. */
export default class CrewKill {
  private readonly _root: Phaser.GameObjects.Container;

  private readonly _sprites: Phaser.GameObjects.Sprite[];

  private readonly _kill: KillName;

  private _elapsedS = 0;

  /**
   * Starts a kill.
   *
   * @param scene the scene to draw in
   * @param kill which kill animation
   * @param victimFeet the victim's feet, in map pixels (the body stays here)
   * @param killerOnLeft true if the killer stands to the victim's left
   * @param killerColour the killer's suit colour
   * @param victimColour the victim's suit colour
   * @param figureHeightMapPx how tall a standing figure is drawn
   */
  constructor(
    scene: Phaser.Scene,
    kill: KillName,
    victimFeet: { x: number; y: number },
    killerOnLeft: boolean,
    killerColour: number,
    victimColour: number,
    figureHeightMapPx: number,
  ) {
    this._kill = kill;
    this._sprites = LAYERS.map(layer => {
      const key = `kill_${kill}${layer}`;
      scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
      const sprite = new Phaser.GameObjects.Sprite(scene, 0, 0, key, `${kill}_00`);
      const { frame } = sprite;
      if (frame.customPivot) {
        sprite.setOrigin(frame.pivotX, frame.pivotY);
      }
      return sprite;
    });
    // The masks are white; tinted and multiplied in, they colour the suits but not the ink.
    this._sprites[1].setTint(killerColour).setBlendMode(Phaser.BlendModes.MULTIPLY);
    this._sprites[2].setTint(victimColour).setBlendMode(Phaser.BlendModes.MULTIPLY);
    this._root = scene.add.container(victimFeet.x, victimFeet.y, this._sprites);
    const scale = figureHeightMapPx / killMeta(scene, kill).figureHeightPx;
    this._root.setScale(killerOnLeft ? scale : -scale, scale);
    this._root.setDepth(0.5 + victimFeet.y / 100000);
  }

  /**
   * Pins the kill to the screen for the victim's pop-up: fixed to the camera, above everything.
   *
   * @param x screen position of the victim's feet (camera units)
   * @param y screen position of the victim's feet (camera units)
   * @param scale size multiplier
   * @param depth draw order
   */
  public pinToScreen(x: number, y: number, scale: number, depth: number): void {
    this._root.setScrollFactor(0).setPosition(x, y).setScale(scale, scale).setDepth(depth);
  }

  /**
   * Fades the kill in or out.
   *
   * @param alpha 0 (invisible) to 1 (solid)
   */
  public setAlpha(alpha: number): void {
    this._root.setAlpha(alpha);
  }

  /** True once the animation has finished and only the body is left. */
  get finished(): boolean {
    return this._elapsedS >= KILL_FRAMES / KILL_FPS;
  }

  /**
   * Moves the animation on.
   *
   * @param dtMs milliseconds since the last frame
   */
  public update(dtMs: number): void {
    this._elapsedS += Math.min(Math.max(dtMs, 0), 100) / 1000;
    const name = killFrameName(this._kill, this._elapsedS);
    this._sprites.forEach(sprite => sprite.setFrame(name, false, false));
  }

  /** Removes the kill (or body) from the scene. */
  public destroy(): void {
    this._root.destroy();
  }
}
