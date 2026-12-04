// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The pure side of the vent animations: how long each part lasts, where the vent art sits, how the
// crew figure moves as it drops into a vent or springs out of one, and which vent a key picks.
// No Phaser, so it is tested in Jest. VentFx.ts draws it. The server decides every vent move.

/** A point on the ship map, in map pixels. */
export interface VentSpot {
  x: number;
  y: number;
}

/** How wide the vent art is drawn on the ship, in map pixels (a crew figure is 154 tall). */
export const VENT_ART_WIDTH_PX = 100;

/**
 * Where the vent's spot is in its art, as a share of the image: the middle of the floor frame.
 * The open and closed art share one crop, so both use it (see public/assets/ui/vents/README.md).
 */
export const ventArtAnchor = { x: 0.5, y: 0.7476 };

/** The vent art's height over its width (260 x 217 px), to know how tall it is drawn. */
const VENT_ART_ASPECT = 217 / 260;

/**
 * The transparent margin around the vent outline images, in map pixels: the same PAD as the art
 * kit's station outlines (highlights.py), room for the glow.
 */
export const VENT_OUTLINE_MARGIN_PX = 40;

/**
 * Where the vent's spot is inside a vent outline image, as a share of that image, so the outline
 * sits exactly on the drawn vent. The outline images are made at one image pixel per map pixel,
 * with the vent art (VENT_ART_WIDTH_PX wide) placed VENT_OUTLINE_MARGIN_PX in from the top left.
 *
 * @param outlineWidthPx the outline image's width, in pixels
 * @param outlineHeightPx the outline image's height, in pixels
 * @returns the origin to give the image, so that it lines up with the art's own origin
 */
export function ventOutlineOrigin(
  outlineWidthPx: number,
  outlineHeightPx: number,
): { x: number; y: number } {
  const artHeightPx = VENT_ART_WIDTH_PX * VENT_ART_ASPECT;
  return {
    x: (VENT_OUTLINE_MARGIN_PX + VENT_ART_WIDTH_PX * ventArtAnchor.x) / outlineWidthPx,
    y: (VENT_OUTLINE_MARGIN_PX + artHeightPx * ventArtAnchor.y) / outlineHeightPx,
  };
}

/**
 * How far below the vent's spot the front lip of its opening is, in map pixels. A figure sinking
 * into the vent is cut off along this line, so it looks as if it went down the hole.
 */
export const VENT_LIP_BELOW_PX = 12;

/** How long the figure takes to drop into a vent or spring out of one, in ms. */
export const VENT_JUMP_MS = 340;

/** When the lid snaps shut after a figure went in or came out, in ms from the start. */
export const VENT_LID_CLOSE_AT_MS = 380;

/** When the puff of dust leaves the vent, in ms from the start: as the figure hits the hole. */
export const ventPuffAtMs = { enter: 190, exit: 40 } as const;

/** How long the camera takes to glide to the next vent when an Impostor travels, in ms. */
export const VENT_TRAVEL_MS = 380;

/**
 * How long after entering a vent the arrow keys are ignored, in ms, so a key still held from
 * walking up to the vent does not send the Impostor off at once.
 */
export const VENT_KEY_GRACE_MS = 300;

/** How far a travel arrow slides towards its vent and back, in map pixels. */
export const VENT_ARROW_BOB_PX = 8;

/** How long an arrow takes to slide out (and the same to slide back), in ms: one cycle is 2x. */
export const VENT_ARROW_BOB_HALF_MS = 450;

/** How much later each next arrow starts its slide, in ms, so the arrows are not in lock-step. */
export const VENT_ARROW_STAGGER_MS = 170;

/** How a travel arrow points and moves. */
export interface VentArrowMotion {
  /** The arrow's heading in radians (screen y grows downwards), from its vent to the target */
  angle: number;
  /** The full slide out, in map pixels: along the heading, so the arrow nudges the way it goes */
  slideX: number;
  slideY: number;
  /** How long to wait before this arrow's first slide, in ms */
  delayMs: number;
}

/**
 * The direction and slide of one travel arrow: it points from the vent the player is in to the
 * vent it leads to, and slides a few pixels that way and back again, forever.
 *
 * @param from the vent the player is in
 * @param to the vent this arrow leads to
 * @param index the arrow's place among the arrows, from 0, which sets how late it starts
 * @returns the heading, the slide and the start delay
 */
export function ventArrowMotion(from: VentSpot, to: VentSpot, index: number): VentArrowMotion {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  return {
    angle,
    slideX: Math.cos(angle) * VENT_ARROW_BOB_PX,
    slideY: Math.sin(angle) * VENT_ARROW_BOB_PX,
    delayMs: Math.max(0, index) * VENT_ARROW_STAGGER_MS,
  };
}

/** How high the figure hops on its way into or out of the hole, in map pixels. */
const HOP_PX = 34;

/** How a figure is posed at one moment of a vent jump. */
export interface VentPose {
  /** How far the feet have gone down into the hole, in map pixels (0 is standing on it) */
  sink: number;
  /** How far the figure is lifted off the floor by the hop, in map pixels */
  lift: number;
  /** Horizontal and vertical stretch, about the feet (1 is normal) */
  scaleX: number;
  scaleY: number;
  /**
   * How far the feet are from where the player stands towards the middle of the hole: 0 is the
   * player's own spot, 1 the hole.
   */
  toHole: number;
}

/** Linear blend from a to b. */
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** The share of the way through one stretch of a timeline, held to 0 to 1. */
const stretch = (progress: number, from: number, to: number): number =>
  Math.min(1, Math.max(0, (progress - from) / (to - from)));

/**
 * The figure's pose as it drops into a vent: a short crouch, a hop over the hole, then a quick
 * sink, thinning a little, until it is fully below the lip.
 *
 * @param progress how far through the jump, from 0 to 1
 * @param figureHeightPx how tall the figure is drawn, in map pixels
 * @returns the pose
 */
export function ventEnterPose(progress: number, figureHeightPx: number): VentPose {
  const crouch = stretch(progress, 0, 0.22);
  const hop = stretch(progress, 0.22, 0.55);
  const sink = stretch(progress, 0.55, 1);
  if (hop === 0) {
    return {
      sink: 0,
      lift: 0,
      scaleX: mix(1, 1.12, crouch),
      scaleY: mix(1, 0.84, crouch),
      toHole: 0,
    };
  }
  if (sink === 0) {
    return {
      sink: 0,
      lift: Math.sin(hop * Math.PI) * HOP_PX,
      scaleX: mix(1.12, 0.9, hop),
      scaleY: mix(0.84, 1.12, hop),
      toHole: hop,
    };
  }
  return {
    // Eased in, so it falls faster and faster, and a little past the full height to be sure.
    sink: sink * sink * (figureHeightPx + VENT_LIP_BELOW_PX + 4),
    lift: 0,
    scaleX: mix(0.9, 0.78, sink),
    scaleY: mix(1.12, 1, sink),
    toHole: 1,
  };
}

/**
 * The figure's pose as it springs out of a vent: it shoots up out of the hole stretched tall,
 * hops onto the floor in front, and lands with a small squash.
 *
 * @param progress how far through the jump, from 0 to 1
 * @param figureHeightPx how tall the figure is drawn, in map pixels
 * @returns the pose
 */
export function ventExitPose(progress: number, figureHeightPx: number): VentPose {
  const rise = stretch(progress, 0, 0.4);
  const hop = stretch(progress, 0.4, 0.75);
  const land = stretch(progress, 0.75, 1);
  if (hop === 0) {
    const left = 1 - rise;
    return {
      // Eased out: it leaves the hole fast and slows as it clears the lip.
      sink: left * left * (figureHeightPx + VENT_LIP_BELOW_PX + 4),
      lift: 0,
      scaleX: mix(0.8, 0.92, rise),
      scaleY: mix(1, 1.15, rise),
      toHole: 1,
    };
  }
  if (land === 0) {
    return {
      sink: 0,
      lift: Math.sin(hop * Math.PI) * HOP_PX,
      scaleX: mix(0.92, 1, hop),
      scaleY: mix(1.15, 1, hop),
      toHole: 1 - hop,
    };
  }
  const squash = Math.sin(land * Math.PI);
  return { sink: 0, lift: 0, scaleX: 1 + 0.1 * squash, scaleY: 1 - 0.14 * squash, toHole: 0 };
}

/**
 * The vent a number key picks: 1 is the first connected vent, 2 the second, and so on.
 *
 * @param targets the vents connected to the current one, in the order the arrows are numbered
 * @param keyNumber the number pressed (1 for the first)
 * @returns that vent, or undefined if there is no such arrow
 */
export function ventForNumber<T>(targets: ReadonlyArray<T>, keyNumber: number): T | undefined {
  return Number.isInteger(keyNumber) && keyNumber >= 1 ? targets[keyNumber - 1] : undefined;
}

/**
 * The vent an arrow key points at: the connected vent closest in direction to the key, if one lies
 * within 60 degrees of it. Screen y grows downwards, so the up key is dy = -1.
 *
 * @param from the current vent
 * @param targets the connected vents
 * @param dx the key's horizontal direction (-1, 0 or 1)
 * @param dy the key's vertical direction (-1, 0 or 1)
 * @returns the vent in that direction, or undefined
 */
export function ventInDirection<T extends VentSpot>(
  from: VentSpot,
  targets: ReadonlyArray<T>,
  dx: number,
  dy: number,
): T | undefined {
  const keyLength = Math.hypot(dx, dy);
  if (keyLength === 0) {
    return undefined;
  }
  let best: T | undefined;
  let bestAlignment = Math.cos(Math.PI / 3);
  targets.forEach(target => {
    const length = Math.hypot(target.x - from.x, target.y - from.y);
    if (length === 0) {
      return;
    }
    const alignment = ((target.x - from.x) * dx + (target.y - from.y) * dy) / (length * keyLength);
    if (alignment >= bestAlignment) {
      best = target;
      bestAlignment = alignment;
    }
  });
  return best;
}

/**
 * Whether a forced move is a trip through the ducts to another vent (so the camera should glide
 * there), rather than the snap onto a vent when going in or out, which lands on the same spot.
 *
 * @param inVent whether this player is inside a vent as the move arrives
 * @param from where the player is now
 * @param to where the server moves them
 * @returns true for a trip between two vents
 */
export function isVentTrip(inVent: boolean, from: VentSpot, to: VentSpot): boolean {
  return inVent && Math.hypot(to.x - from.x, to.y - from.y) > 4;
}

/**
 * Whether a player standing here could be inside a vent: they stand on a vent's spot. Used to let
 * go of a figure hidden for being in a vent once they are clearly somewhere else (for example
 * pulled out to a meeting, which sends no exit animation).
 *
 * @param location where the player is
 * @param vents every vent
 * @returns true if they stand within 24 map pixels of a vent
 */
export function standsOnVent(location: VentSpot, vents: ReadonlyArray<VentSpot>): boolean {
  return vents.some(vent => Math.hypot(vent.x - location.x, vent.y - location.y) <= 24);
}
