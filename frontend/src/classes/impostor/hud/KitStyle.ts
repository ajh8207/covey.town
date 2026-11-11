// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import type Phaser from 'phaser';

/** The art kit's display face: every title, button label and big number. */
export const KIT_DISPLAY_FONT = 'Bungee, "Space Grotesk", Inter, sans-serif';

/** The art kit's reading face: names, descriptions and labels. */
export const KIT_BODY_FONT = '"Space Grotesk", Inter, -apple-system, "Segoe UI", sans-serif';

/** The art kit's screen face: timers and readouts, like an old terminal. */
export const KIT_DIGIT_FONT = 'VT323, "Courier New", monospace';

/** Height of the pill and toast art, in pixels of the @2x textures. */
export const KIT_STRIP_HEIGHT = 128;

/** Left and right cap width of the pill art, in pixels of the @2x textures. */
export const KIT_PILL_CAP = 64;

/** Texture keys of the frames shared by the ship's lobby card, dialogs and toasts. */
const FRAME_FILES: ReadonlyArray<[string, string]> = [
  ['kit-panel-lg', 'panel_crt_lg'],
  ['kit-pill-idle', 'btn_pill_idle'],
  ['kit-pill-danger', 'btn_pill_danger'],
  ['kit-pill-disabled', 'btn_pill_disabled'],
  ['kit-toast', 'toast_banner'],
  ['kit-helmet', 'icon_helmet'],
];

/**
 * Loads the frames and starts loading the fonts. Phaser draws text once, onto a canvas, so the
 * fonts have to be requested here for them to be ready when the scene creates its text.
 *
 * @param scene the scene that will use the frames
 */
export function preloadKitFrames(scene: Phaser.Scene): void {
  FRAME_FILES.forEach(([key, file]) => {
    scene.load.image(key, `/assets/ui/kit/${file}.png`);
  });
  ['40px Bungee', '500 20px "Space Grotesk"', '700 20px "Space Grotesk"', '20px VT323'].forEach(
    font => {
      document.fonts?.load(font);
    },
  );
}

/**
 * Draws a shape once and keeps it as a texture, so it can be shown as an image. Phaser builds the
 * triangles of every Graphics shape again on every frame; an image costs one quad.
 *
 * @param scene the scene to make the texture in
 * @param key the texture's name; a texture that already has this name is kept as it is
 * @param width the texture's width in pixels
 * @param height the texture's height in pixels
 * @param linear the mode to use, Phaser.Textures.FilterMode.LINEAR
 * @param draw draws the shape, with (0, 0) as the texture's top left corner
 * @returns the key
 */
export function bakeTexture(
  scene: Phaser.Scene,
  key: string,
  width: number,
  height: number,
  linear: Phaser.Textures.FilterMode,
  draw: (pen: Phaser.GameObjects.Graphics) => void,
): string {
  if (!scene.textures.exists(key)) {
    const pen = scene.make.graphics({}, false);
    draw(pen);
    pen.generateTexture(key, width, height);
    pen.destroy();
    scene.textures.get(key).setFilter(linear);
  }
  return key;
}

/**
 * Makes the frames smooth when scaled. The ship's own art is drawn crisp, so this is set by hand.
 *
 * @param scene the scene that loaded the frames
 * @param linear the mode to use, Phaser.Textures.FilterMode.LINEAR
 */
export function smoothKitFrames(scene: Phaser.Scene, linear: Phaser.Textures.FilterMode): void {
  FRAME_FILES.forEach(([key]) => scene.textures.get(key).setFilter(linear));
}
