// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Where a hat goes on the painted portraits (the lobby line-up, the meeting tablet, the role
// reveal and the eject). Each pose is a different painting, so its head was measured once from
// the picture; the numbers are fractions of the picture, so they hold at any size. The hat is
// scaled by one number, so it is never stretched.
import { HAT_BASE_Y, hatFit, HAT_SIZE } from './CosmeticArt';

/** The painted poses a crewmate can be shown in. */
export type PortraitPose = 'handsOnHips' | 'tumble' | 'shrug';

/** Where the head is in a pose's painting. */
export interface PortraitHead {
  /** Where the hat's lower edge meets the helmet, left to right, as a share of the width */
  readonly x: number;
  /** The same, top to bottom, as a share of the picture's height */
  readonly y: number;
  /** The helmet's width, as a share of the picture's width */
  readonly width: number;
  /** How far the head is turned, in degrees (positive turns the top to the right) */
  readonly turn: number;
  /** The picture's width over its height */
  readonly aspect: number;
  /** How much of the top of the picture the visor is looked for in (the chest stripe is below) */
  readonly visorRegion: number;
}

/** The head in each pose, measured from the paintings in assets/ui/kit/poses. */
export const portraitHeads: Readonly<Record<PortraitPose, PortraitHead>> = {
  handsOnHips: { x: 0.499, y: 0.171, width: 0.8, turn: 0, aspect: 452 / 720, visorRegion: 0.6 },
  shrug: { x: 0.477, y: 0.09, width: 0.583, turn: 0, aspect: 653 / 720, visorRegion: 0.45 },
  tumble: { x: 0.795, y: 0.126, width: 0.56, turn: 37, aspect: 720 / 701, visorRegion: 0.48 },
};

/** How a hat is laid over a portrait, as CSS numbers. */
export interface HatCss {
  /** Where the hat's lower edge goes, as a percentage of the portrait's width and height */
  leftPercent: number;
  topPercent: number;
  /** The hat's width as a percentage of the portrait's width (its height follows: it is square) */
  widthPercent: number;
  /** How far the hat's box is moved so its lower edge is on the point, as a % of its height */
  shiftYPercent: number;
  /** How far the hat is turned, in degrees */
  rotateDeg: number;
}

/**
 * Works out where a hat goes on a portrait.
 *
 * @param pose which painting
 * @param hatID which hat
 * @returns the CSS numbers, or undefined if there is no such hat
 */
export function hatCss(pose: PortraitPose, hatID: string): HatCss | undefined {
  const fit = hatFit[hatID];
  if (!fit) {
    return undefined;
  }
  const head = portraitHeads[pose];
  // the hat's design is HAT_SIZE wide; the part over the head is fitWidth of that
  const widthShare = (head.width / fit.fitWidth) * HAT_SIZE;
  return {
    leftPercent: head.x * 100,
    topPercent: head.y * 100,
    widthPercent: widthShare * 100,
    shiftYPercent: -((HAT_BASE_Y - fit.dy) / HAT_SIZE) * 100,
    rotateDeg: head.turn,
  };
}

/**
 * How far a hat reaches above the top of a portrait, so that names and headings can leave room.
 *
 * @param pose which painting
 * @param hatID which hat, or undefined for none
 * @returns the height above the portrait, as a share of the portrait's height (0 for no hat)
 */
export function hatOverhang(pose: PortraitPose, hatID: string | undefined): number {
  const fit = hatID === undefined ? undefined : hatFit[hatID];
  if (!fit) {
    return 0;
  }
  const head = portraitHeads[pose];
  // the hat's square picture, as a share of the portrait's height
  const picture = (head.width / fit.fitWidth) * HAT_SIZE * head.aspect;
  const above = ((HAT_BASE_Y - fit.dy - fit.topY) / HAT_SIZE) * picture;
  return Math.max(0, above - head.y);
}

/**
 * Where to cut a portrait's painting so its antenna is not drawn, for a hat worn over the whole
 * helmet; the dome's top is a tenth of the helmet's width above the hat's anchor.
 *
 * @param pose which painting
 * @param hatID which hat, or undefined for none
 * @returns the share of the painting's height to cut from the top, 0 to keep it all
 */
export function antennaCut(pose: PortraitPose, hatID: string | undefined): number {
  if (!hatID || !hatFit[hatID]?.hidesAntenna) {
    return 0;
  }
  const head = portraitHeads[pose];
  return Math.max(0, head.y - 0.1 * head.width * head.aspect);
}
