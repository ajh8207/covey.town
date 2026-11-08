// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// The shapes and timing of the victim's kill pop-up, as agreed in the browser mock-up: thick
// red-to-white impact lines flickering out from the middle, a jagged burst panel with a black
// outline that pops in, the room's floor inside it, and the sharp kill on top. Pure numbers, no
// Phaser, so the look is tested on its own. Sizes are fractions of the screen.

/** Where the pop-up is centred, as a fraction of the screen (a little below the middle). */
export const popupCentre = { x: 0.5, y: 0.52 };

/** The burst panel's half-width and half-height, as fractions of the screen. */
export const burstRadius = { x: 0.38, y: 0.425 };

/** How many points (spikes and dips) the burst's outline has. */
export const BURST_POINTS = 24;

/** The burst outline's thickness, as a fraction of the screen height. */
export const BURST_OUTLINE = 9 / 600;

/** How many impact lines are drawn each time. */
export const IMPACT_LINES = 34;

/** How often the impact lines are redrawn (about 14 times a second), in milliseconds. */
export const IMPACT_REDRAW_MS = 70;

/** How long the burst takes to pop in, in milliseconds. */
export const POP_IN_MS = 280;

/** The kill's whole animation (both players and every swing) fills this much of the height. */
export const KILL_BOX_HEIGHT = 0.68;

/** ...but never more than this much of the width, so nothing leaves a narrow window. */
export const KILL_BOX_MAX_WIDTH = 0.8;

/** How long the last frame (the victim down) stays before the pop-up fades, in seconds. */
export const HOLD_S = 0.8;

/** How long the pop-up takes to fade away, in milliseconds. */
export const FADE_MS = 250;

/** A point on the screen, in pixels. */
export interface ScreenPoint {
  x: number;
  y: number;
}

/** One impact line: a thin wedge from near the middle out past the screen's edge. */
export interface ImpactWedge {
  /** Its inner tip, where it starts fading in */
  inner: ScreenPoint;
  /** Its two outer corners, past the screen's edge */
  outerA: ScreenPoint;
  outerB: ScreenPoint;
  /** Where it has faded out again (three quarters of the way out, on its middle line) */
  fadeEnd: ScreenPoint;
  /** True for a white line, false for a red one */
  white: boolean;
}

/**
 * A new random burst outline: spikes and dips around an ellipse.
 *
 * @param random numbers in [0, 1)
 * @param width the screen's width in pixels
 * @param height the screen's height in pixels
 * @returns the outline's points, clockwise
 */
export function burstOutline(random: () => number, width: number, height: number): ScreenPoint[] {
  const cx = width * popupCentre.x;
  const cy = height * popupCentre.y;
  const points: ScreenPoint[] = [];
  for (let i = 0; i < BURST_POINTS; i++) {
    const angle = (i / BURST_POINTS) * Math.PI * 2 + (random() - 0.5) * 0.12;
    const reach = i % 2 === 0 ? 1 + random() * 0.1 : 0.84 + random() * 0.08;
    points.push({
      x: cx + Math.cos(angle) * width * burstRadius.x * reach,
      y: cy + Math.sin(angle) * height * burstRadius.y * reach,
    });
  }
  return points;
}

/**
 * A new random set of impact lines.
 *
 * @param random numbers in [0, 1)
 * @param width the area's width in pixels
 * @param height the area's height in pixels
 * @returns the wedges to draw
 */
export function impactWedges(random: () => number, width: number, height: number): ImpactWedge[] {
  const cx = width * popupCentre.x;
  const cy = height * popupCentre.y;
  const reach = Math.hypot(width, height);
  const wedges: ImpactWedge[] = [];
  for (let i = 0; i < IMPACT_LINES; i++) {
    const angle = random() * Math.PI * 2;
    const spread = 0.012 + random() * 0.045;
    const inner = reach * (0.18 + random() * 0.12);
    wedges.push({
      inner: { x: cx + Math.cos(angle) * inner, y: cy + Math.sin(angle) * inner },
      outerA: {
        x: cx + Math.cos(angle - spread) * reach,
        y: cy + Math.sin(angle - spread) * reach,
      },
      outerB: {
        x: cx + Math.cos(angle + spread) * reach,
        y: cy + Math.sin(angle + spread) * reach,
      },
      fadeEnd: { x: cx + Math.cos(angle) * reach * 0.75, y: cy + Math.sin(angle) * reach * 0.75 },
      white: random() < 0.3,
    });
  }
  return wedges;
}

function easeOut(t: number): number {
  return 1 - (1 - t) * (1 - t);
}

/**
 * The burst's pop-in at a moment: it grows from small and tilted, overshoots a little and settles.
 *
 * @param elapsedMs time since the pop-up began
 * @returns its scale, tilt in degrees and opacity
 */
export function popIn(elapsedMs: number): { scale: number; angle: number; alpha: number } {
  const t = Math.min(Math.max(elapsedMs / POP_IN_MS, 0), 1);
  if (t < 0.6) {
    const k = easeOut(t / 0.6);
    return { scale: 0.55 + (1.06 - 0.55) * k, angle: -4 + 5 * k, alpha: k };
  }
  const k = easeOut((t - 0.6) / 0.4);
  return { scale: 1.06 - 0.06 * k, angle: 1 - k, alpha: 1 };
}

/**
 * How much to scale a kill animation so its whole box fits the pop-up, as in the mock-up: about
 * two thirds of the screen's height, narrowed for a narrow screen.
 *
 * @param box the animation's box (every frame of both players), in its own pixels
 * @param box.width the box's width
 * @param box.height the box's height
 * @param width the screen's width in pixels
 * @param height the screen's height in pixels
 * @returns screen pixels per animation pixel
 */
export function killBoxScale(
  box: { width: number; height: number },
  width: number,
  height: number,
): number {
  return Math.min(
    (KILL_BOX_HEIGHT * height) / box.height,
    (KILL_BOX_MAX_WIDTH * width) / box.width,
  );
}
