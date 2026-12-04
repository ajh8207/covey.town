// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The speaker button's two pictures (sound on, muted), drawn in the art kit's badge style and
// loaded as SVG textures. Kept apart from the button so the sound board can queue them with the
// ship's sounds without importing the button (which imports the board).
import Phaser from 'phaser';
import { BADGE_MUTED_KEY, BADGE_ON_KEY } from './MuteLook';

/** Where the two badges are served from. */
const BADGE_PATH = '/assets/ui/sound';

/**
 * The size, in pixels, each badge is rasterised at: twice what the button shows at its largest
 * (about 48 px on a 2x screen), so the outline stays crisp.
 */
export const BADGE_TEXTURE_PX = 96;

/**
 * Queues both badges for loading, unless they are already loaded.
 *
 * @param scene the scene that is preloading
 */
export function preloadMuteBadges(scene: Phaser.Scene): void {
  const size = { width: BADGE_TEXTURE_PX, height: BADGE_TEXTURE_PX };
  const files: [string, string][] = [
    [BADGE_ON_KEY, 'badge_sound_on.svg'],
    [BADGE_MUTED_KEY, 'badge_sound_muted.svg'],
  ];
  files.forEach(([key, file]) => {
    if (!scene.textures.exists(key)) {
      scene.load.svg(key, `${BADGE_PATH}/${file}`, size);
    }
  });
}

/**
 * Whether both badges loaded. If one is missing the button draws its plain speaker instead.
 *
 * @param scene the scene
 * @returns true when both textures exist
 */
export function haveMuteBadges(scene: Phaser.Scene): boolean {
  return scene.textures.exists(BADGE_ON_KEY) && scene.textures.exists(BADGE_MUTED_KEY);
}
