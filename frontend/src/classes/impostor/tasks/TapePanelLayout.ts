// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/**
 * Where the parts of the tape transfer (Download Data) task panel go, in the panel art's
 * 2048 x 1536 pixel space, copied from panels.json (Job C, panel_tape) in the Graveyard Shift
 * art repo. The art itself is in frontend/public/assets/ui/tasks/.
 */
import { PanelSize } from './PanelGeometry';

/** The size of the tape panel art's coordinate space. */
export const tapePanel: PanelSize = { width: 2048, height: 1536 };

/** The two reels (centres) and their size; the tape winds from the left reel to the right one. */
export const tapeReels = { left: { x: 560, y: 520 }, right: { x: 1488, y: 520 }, size: 560 };

/** The power lamp between the reels. */
export const tapePowerLamp = { x: 1024, y: 320, size: 120 * 0.765 };

/** The VU meter needle: it turns around its pivot, which sits near its bottom end. */
export const tapeNeedle = {
  pivot: { x: 480, y: 1250 },
  width: 60 * 0.94,
  height: 320 * 0.94,
  originX: 30 / 60,
  originY: 280 / 320,
};

/** Needle angle in degrees at rest (far left of the VU meter). */
export const TAPE_NEEDLE_REST_DEGREES = -50;

/** Needle angle in degrees at full level (far right of the VU meter). */
export const TAPE_NEEDLE_PEAK_DEGREES = 50;

/** The progress bar slot: centre and size; it fills from left to right. */
export const tapeProgressBar = { x: 1130, y: 1064, width: 556, height: 72 };

/** The big amber start button: centre and size. */
export const tapeBigButton = { x: 1648, y: 1080, size: 320 };
