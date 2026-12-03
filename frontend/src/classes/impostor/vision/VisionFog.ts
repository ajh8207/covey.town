// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { GameStatus, ImpostorRole } from '../../../types/CoveyTownSocket';

/**
 * How far a living Crewmate sees, in ship map pixels: other players are drawn fully inside this
 * radius and fade out over the soft edge beyond it. A copy of the server's
 * CREWMATE_VISION_RADIUS_PX in townService/src/town/impostor/visibility/VisionRule.ts (a server
 * test checks they match).
 */
export const CREWMATE_VISION_RADIUS_PX = 500;

/** How far a living Impostor sees: the server's IMPOSTOR_VISION_RADIUS_PX. */
export const IMPOSTOR_VISION_RADIUS_PX = 650;

/**
 * The server sends other players up to this many times the vision radius (its
 * VISION_SEND_RADIUS_FACTOR). A player it starts sending is therefore far beyond the soft edge and
 * already fully faded here, so nobody pops in; one who walks off has faded out long before the
 * server stops sending them, so nobody pops out.
 */
export const SERVER_SEND_RADIUS_FACTOR = 2;

/**
 * Width of the soft edge, in map pixels: past the vision radius the fog darkens and other players
 * fade out over this distance. The Impostor's edge (650 + 100) stays inside half the 1500 px tall
 * ship view, so the whole edge is always on screen.
 */
export const VISION_EDGE_PX = 100;

/**
 * How dark the fog is outside the player's sight: the ship stays readable (rooms, walls, tasks)
 * at a bit over a third of its brightness, while it is plain that nobody can be seen there. Dark
 * enough that the clear circle stands out, light enough that the map is never a blackout.
 */
export const FOG_OUTSIDE_ALPHA = 0.6;

/**
 * Half the side of the square the fog covers, in map pixels, centred on the player. The ship view
 * is 1500 map pixels tall and as wide as the window's proportions; 3000 covers views up to 4:1
 * even when the camera stops at the map's edge and the player is off-centre.
 */
export const FOG_HALF_SIZE_PX = 3000;

/** Side of the fog texture, in texels. The edge is a smooth ramp, so it is scaled up smoothly. */
export const FOG_TEXTURE_SIZE = 512;

/**
 * Side of the sight mask, in texels. It covers the circle and its edge (at most 1500 map pixels
 * across), so a texel is about 3 map pixels: the linear filtering of that gives the wall shadows
 * their slightly soft edge.
 */
export const SIGHT_TEXTURE_SIZE = 512;

/** The sight is redrawn only once the player has moved this far since the last time (map px). */
export const SIGHT_REDRAW_DISTANCE_PX = 2;

/** How far past the edge of sight the walls are looked at, so no shadow ends short of it. */
export const SIGHT_BOUND_MARGIN_PX = 16;

/** A point on the ship map. */
export interface MapSpot {
  x: number;
  y: number;
}

/** What the fog needs to know about the local player and the match. */
export interface FogViewer {
  /** The game's status, or undefined outside a game */
  status: GameStatus | undefined;
  /** Whether a meeting is on: the meeting shows everyone at the table, so there is no fog */
  isMeetingActive: boolean;
  /** Whether the local player is a ghost: ghosts see everything */
  isGhost: boolean;
  /** The local player's role, or undefined for a spectator or before roles are handed out */
  myRole: ImpostorRole | undefined;
}

/** The two circles of the player's sight, in map pixels from the player. */
export interface SightRadii {
  /** Everything inside is fully seen: the server's vision radius */
  clearPx: number;
  /** Everything from here out is unseen and under the full fog: the radius plus the edge */
  edgePx: number;
}

/**
 * @param viewer the local player and the match
 * @returns the sight's circles, or undefined when sight is not limited: outside a running match,
 * during a meeting, for a ghost and for a spectator (the same cases in which the server limits
 * nothing)
 */
export function sightRadiiFor(viewer: FogViewer): SightRadii | undefined {
  if (
    viewer.status !== 'IN_PROGRESS' ||
    viewer.isMeetingActive ||
    viewer.isGhost ||
    viewer.myRole === undefined
  ) {
    return undefined;
  }
  const clearPx =
    viewer.myRole === 'Impostor' ? IMPOSTOR_VISION_RADIUS_PX : CREWMATE_VISION_RADIUS_PX;
  return { clearPx, edgePx: clearPx + VISION_EDGE_PX };
}

/**
 * How far across the soft edge a distance is, eased with an S-curve so neither end has a visible
 * crease: 0 inside the clear circle, 1 from the edge circle out.
 *
 * @param distancePx distance from the player, in map pixels
 * @param radii the sight's circles
 * @returns from 0 to 1
 */
export function edgeProgressAt(distancePx: number, radii: SightRadii): number {
  const progress = (distancePx - radii.clearPx) / (radii.edgePx - radii.clearPx);
  const clamped = Math.min(1, Math.max(0, progress));
  return clamped * clamped * (3 - 2 * clamped);
}

/**
 * @param distancePx distance from the player, in map pixels
 * @param radii the sight's circles
 * @returns the fog's opacity there: 0 inside the sight, {@link FOG_OUTSIDE_ALPHA} beyond the edge
 */
export function fogAlphaAt(distancePx: number, radii: SightRadii): number {
  return FOG_OUTSIDE_ALPHA * edgeProgressAt(distancePx, radii);
}

/**
 * @param distancePx distance from the player, in map pixels
 * @param radii the sight's circles
 * @returns how visible another player or a body is there: 1 inside the sight, fading to 0 across
 * the edge, 0 beyond it
 */
export function sightAlphaAt(distancePx: number, radii: SightRadii): number {
  return 1 - edgeProgressAt(distancePx, radii);
}

/**
 * How much of a point the local player can see, from 0 (hidden) to 1 (fully seen). Today the
 * only shape is the soft circle; a line-of-sight shape (walls casting shadows) will be another
 * SightShape, combined with the circle by {@link intersectedSight}.
 */
export type SightShape = (point: MapSpot) => number;

/**
 * @param viewer where the local player stands
 * @param radii the sight's circles
 * @returns the soft circle of sight around the viewer
 */
export function circleSight(viewer: MapSpot, radii: SightRadii): SightShape {
  return point => sightAlphaAt(Math.hypot(point.x - viewer.x, point.y - viewer.y), radii);
}

/**
 * @param shapes the shapes that all limit sight (the circle, later the walls' shadows)
 * @returns a shape that sees a point only as much as the most limiting shape does
 */
export function intersectedSight(...shapes: SightShape[]): SightShape {
  return point => shapes.reduce((seen, shape) => Math.min(seen, shape(point)), 1);
}

/**
 * @param radii the sight's circles
 * @returns the texture key of the fog for those circles: made once and reused
 */
export function fogTextureKeyOf(radii: SightRadii): string {
  return `vision-fog-${radii.clearPx}-${radii.edgePx}-${FOG_OUTSIDE_ALPHA}`;
}

/**
 * @param radii the sight's circles
 * @returns the texture key of the sight mask for those circles: made once and reused
 */
export function sightTextureKeyOf(radii: SightRadii): string {
  return `vision-sight-${radii.clearPx}-${radii.edgePx}`;
}
