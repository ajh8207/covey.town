// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Where a hat goes on the crewmate, found from the picture itself. The crewmate is 48 pre-rendered
// frames and its head moves with every step, so instead of a table typed by hand the head is
// measured in each frame: the antenna is a thin line, the helmet is the first wide part below it.

/** Where a hat goes in one frame, in that frame's own pixels. */
export interface HeadSpot {
  /** The helmet's middle, left to right */
  x: number;
  /** Where the helmet's dome is wide enough to carry a hat: the hat's lower edge goes here */
  baseY: number;
  /** How wide the helmet is at its widest */
  width: number;
  /** How far the head leans, in radians (positive leans the top to the right) */
  tilt: number;
}

/** A row counts as part of the helmet once it is this share of the helmet's widest row. */
export const DOME_SHARE = 0.6;

/** The helmet is looked for in the top of the frame, so a wide body is never taken for it. */
export const HEAD_REGION_SHARE = 0.45;

/** The middle is measured this many rows below the dome's start, clear of the antenna. */
export const MIDDLE_ROWS_BELOW = 8;

/** The head's lean is the slope of its middle between this row and one this many rows lower. */
export const TILT_ROWS = 44;

/**
 * Finds the helmet in a frame.
 *
 * @param rgba the frame's pixels, four numbers each (red, green, blue, alpha)
 * @param width the frame's width, in pixels
 * @param height the frame's height, in pixels
 * @param alphaMin how opaque a pixel must be to count (0 to 255)
 * @returns where a hat goes, or undefined if the frame is empty
 */
export function measureHead(
  rgba: ArrayLike<number>,
  width: number,
  height: number,
  alphaMin = 128,
): HeadSpot | undefined {
  const left: number[] = [];
  const right: number[] = [];
  let top = -1;
  for (let y = 0; y < height; y += 1) {
    let l = -1;
    let r = -1;
    for (let x = 0; x < width; x += 1) {
      if (rgba[(y * width + x) * 4 + 3] >= alphaMin) {
        if (l < 0) l = x;
        r = x;
      }
    }
    left.push(l);
    right.push(r);
    if (top < 0 && l >= 0) top = y;
  }
  if (top < 0) {
    return undefined;
  }
  const rowWidth = (y: number) => (left[y] < 0 ? 0 : right[y] - left[y] + 1);
  const regionEnd = Math.min(height, top + Math.round(height * HEAD_REGION_SHARE));
  let widest = 0;
  for (let y = top; y < regionEnd; y += 1) {
    widest = Math.max(widest, rowWidth(y));
  }
  let baseY = top;
  while (baseY < regionEnd && rowWidth(baseY) < widest * DOME_SHARE) {
    baseY += 1;
  }
  const middleOf = (y: number) => (left[y] + right[y]) / 2;
  const upper = Math.min(regionEnd - 1, baseY + MIDDLE_ROWS_BELOW);
  const lower = Math.min(regionEnd - 1, upper + TILT_ROWS);
  // The middle of each row is found only where the row has pixels; a frame too small to measure a
  // lean from has none.
  const tilt =
    lower > upper && left[upper] >= 0 && left[lower] >= 0
      ? Math.atan2(middleOf(upper) - middleOf(lower), lower - upper)
      : 0;
  return { x: middleOf(upper), baseY, width: widest, tilt };
}

/** The most a hat is turned to follow the head, in radians (about 12 degrees). */
export const MAX_HAT_TURN = 0.21;

/** Where and how a hat is drawn on one frame, relative to the frame's top left corner. */
export interface HatPlacement {
  /** Where the hat's lower edge meets the head */
  x: number;
  y: number;
  /** The hat's size relative to its design size (one number: a hat is never stretched) */
  scale: number;
  /** How far the hat is turned, in radians */
  rotation: number;
}

/**
 * Works out where a hat goes on a frame. The hat is scaled by one number, so it is never
 * stretched; it is turned with the head, a little less than the head leans.
 *
 * @param spot the head as measured in the frame
 * @param fitWidth the width of the part of the hat that goes over the head, in design pixels
 * @param dy how far to move the hat down from the dome, in design pixels
 * @returns the hat's place
 */
export function hatPlacement(spot: HeadSpot, fitWidth: number, dy: number): HatPlacement {
  const scale = spot.width / fitWidth;
  const rotation = Math.max(-MAX_HAT_TURN, Math.min(MAX_HAT_TURN, spot.tilt * 0.8));
  return {
    x: spot.x,
    // moving along the hat's own down direction keeps the shift true when it is turned
    y: spot.baseY + Math.cos(rotation) * dy * scale,
    scale,
    rotation,
  };
}

/**
 * How far a hat reaches above the top of the crewmate (its antenna), in frame pixels, so the name
 * floating there can be raised out of its way.
 *
 * @param place where the hat goes in the frame
 * @param liftDesignPx the height of the hat's drawing above its lower edge, in design pixels
 * @param figureTop the row of the frame the crewmate's antenna reaches
 * @returns the extra height, 0 if the hat stays below the antenna
 */
export function hatRise(place: HatPlacement, liftDesignPx: number, figureTop: number): number {
  return Math.max(0, figureTop - (place.y - liftDesignPx * place.scale));
}

/** How far above the row a hat is anchored to the dome's top is, as a share of the dome's width. */
export const DOME_TOP_SHARE = 0.1;

/**
 * The top row of the helmet's dome (where the antenna meets it). On a round dome, the row that is
 * 60% as wide as the widest (the hat's anchor) is a tenth of the width below the top.
 *
 * @param spot the head as measured in the frame
 * @returns the row, in frame pixels
 */
export function domeTop(spot: HeadSpot): number {
  return Math.max(0, Math.floor(spot.baseY - spot.width * DOME_TOP_SHARE));
}
