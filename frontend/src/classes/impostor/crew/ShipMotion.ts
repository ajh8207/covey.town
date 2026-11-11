// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Pure rules for crewmates walking in the ship together: which position this player sends, when,
// which other crewmates are drawn, and how a drawn crewmate follows the positions the server
// sends. No Phaser, so it is tested in Jest.
import { Direction, PlayerID, PlayerLocation } from '../../../types/CoveyTownSocket';

/** A drawn crewmate further than this from its newest position jumps there (a teleport). */
export const REMOTE_SNAP_PX = 500;

/** How quickly a drawn crewmate catches up: about two thirds of the gap closes in this time. */
export const REMOTE_FOLLOW_MS = 90;

/** Gaps smaller than this are treated as caught up, so a standing crewmate stops walking. */
const CAUGHT_UP_PX = 2;

/** The space between crewmates standing side by side when they board the lobby. */
export const LOBBY_SPAWN_GAP_PX = 120;

/** How far below the benches the first row of boarding crewmates stands (their body's centre). */
const BELOW_BENCHES_PX = 70;

/** A rectangle on the map, in map pixels. */
export interface MapBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * The middle of the lobby's open floor, where boarding crewmates stand: halfway between the two
 * banks of lockers, just below the benches. Worked out from the map's own colliders, so it stays
 * right if the furniture moves (Kush, Nov 10: the outer spawns landed in the gap by the lockers).
 *
 * @param westLockers the west lockers' collider
 * @param eastLockers the east lockers' collider
 * @param benches the benches' colliders
 * @returns the point the spawn rows centre on
 */
export function lobbyFloorCentre(
  westLockers: MapBox,
  eastLockers: MapBox,
  benches: ReadonlyArray<MapBox>,
): { x: number; y: number } {
  const benchBottom = Math.max(...benches.map(bench => bench.y + bench.height));
  return {
    x: (westLockers.x + westLockers.width + eastLockers.x) / 2,
    y: benchBottom + BELOW_BENCHES_PX,
  };
}

/** How many crewmates stand in one row when they board the lobby. */
const LOBBY_SPAWN_ROW = 5;

/**
 * Where a crewmate appears when they board the lobby, so the crew stands side by side instead of
 * on top of each other: rows of five centred on the spawn point, each row below the last.
 *
 * @param spawn the map's spawn point
 * @param index the crewmate's place in the game's player list (0 for the first)
 * @returns where to put them
 */
export function lobbySpawnSpot(
  spawn: { x: number; y: number },
  index: number,
): { x: number; y: number } {
  const place = Math.max(0, Math.floor(index));
  const column = place % LOBBY_SPAWN_ROW;
  const row = Math.floor(place / LOBBY_SPAWN_ROW);
  // Columns go out from the middle: 0, then one to the left, one to the right, and so on.
  const side = column % 2 === 1 ? -1 : 1;
  const offset = Math.ceil(column / 2) * side;
  return { x: spawn.x + offset * LOBBY_SPAWN_GAP_PX, y: spawn.y + row * LOBBY_SPAWN_GAP_PX };
}

/**
 * The location this player sends from the ship: where the body is, which way they face and
 * whether they walk. Standing still keeps the last facing.
 *
 * @param x the body's centre, in map pixels
 * @param y the body's centre, in map pixels
 * @param dx the horizontal direction walked (-1 to 1)
 * @param dy the vertical direction walked (-1 to 1)
 * @param lastRotation the facing sent before, if any
 * @returns the location to send
 */
export function shipLocation(
  x: number,
  y: number,
  dx: number,
  dy: number,
  lastRotation: Direction = 'front',
): PlayerLocation {
  const moving = dx !== 0 || dy !== 0;
  let rotation = lastRotation;
  if (moving) {
    if (Math.abs(dx) >= Math.abs(dy)) {
      rotation = dx < 0 ? 'left' : 'right';
    } else {
      rotation = dy < 0 ? 'back' : 'front';
    }
  }
  return { x: Math.round(x), y: Math.round(y), rotation, moving };
}

/**
 * Whether a new location has to be sent now. A start, a stop and a turn are sent at once; while
 * walking the movement heartbeat resends every 100 ms; standing still sends nothing more, unless
 * the player was moved (a forced move or a nudge by the walls).
 *
 * @param lastSent the location sent last, if any
 * @param next the location now
 * @returns true if it must be sent
 */
export function shouldSendShipLocation(
  lastSent: PlayerLocation | undefined,
  next: PlayerLocation,
): boolean {
  if (!lastSent) {
    return true;
  }
  if (lastSent.moving !== next.moving || lastSent.rotation !== next.rotation) {
    return true;
  }
  return !next.moving && (lastSent.x !== next.x || lastSent.y !== next.y);
}

/** What the ship needs to know to choose which other crewmates to draw. */
export interface CrewOnBoard {
  /** This player */
  ourID: PlayerID;
  /** Everyone in the game, in the lobby or the match */
  sessionPlayerIDs: ReadonlyArray<PlayerID>;
  /** The players the server has told this browser about (it hides ghosts from the living) */
  knownIDs: ReadonlySet<PlayerID>;
  /** Whether a match is running */
  inMatch: boolean;
  /** The dead, during a match */
  deadIDs: ReadonlySet<PlayerID>;
  /** Whether this player is a ghost */
  viewerIsGhost: boolean;
}

/** A crewmate to draw, and whether they are a see-through ghost. */
export interface CrewToDraw {
  id: PlayerID;
  ghost: boolean;
}

/**
 * The other crewmates to draw in the ship. The living never see a ghost: the server does not
 * send their positions, and this check makes sure an old position is not drawn either. A ghost
 * sees everyone, the other ghosts see-through.
 *
 * @param crew who is on board, as this browser knows it
 * @returns the crewmates to draw, in the game's order
 */
export function crewToDraw(crew: CrewOnBoard): CrewToDraw[] {
  return crew.sessionPlayerIDs
    .filter(id => id !== crew.ourID && crew.knownIDs.has(id))
    .map(id => ({ id, ghost: crew.inMatch && crew.deadIDs.has(id) }))
    .filter(each => !each.ghost || crew.viewerIsGhost);
}

/** Where a drawn crewmate is this frame, and how to pose them. */
export interface RemotePose {
  x: number;
  y: number;
  /** Whether to play the walk */
  walking: boolean;
  /** The horizontal direction to face (only the sign counts; 0 keeps the facing) */
  intentX: number;
}

/**
 * Moves a drawn crewmate towards their newest position. They glide there smoothly; one who is
 * far away (a teleport, or the first frame) is placed there at once.
 *
 * @param drawn where they were drawn last frame, if they were drawn
 * @param target the newest position the server sent
 * @param dtMs milliseconds since the last frame
 * @returns where to draw them, and how
 */
export function followTarget(
  drawn: { x: number; y: number } | undefined,
  target: PlayerLocation,
  dtMs: number,
): RemotePose {
  let intentX = 0;
  if (target.rotation === 'left') {
    intentX = -1;
  } else if (target.rotation === 'right') {
    intentX = 1;
  }
  if (!drawn || Math.hypot(target.x - drawn.x, target.y - drawn.y) > REMOTE_SNAP_PX) {
    return { x: target.x, y: target.y, walking: target.moving, intentX };
  }
  const share = 1 - Math.exp(-Math.max(0, dtMs) / REMOTE_FOLLOW_MS);
  const x = drawn.x + (target.x - drawn.x) * share;
  const y = drawn.y + (target.y - drawn.y) * share;
  const gap = Math.hypot(target.x - x, target.y - y);
  if (intentX === 0 && Math.abs(target.x - drawn.x) > CAUGHT_UP_PX) {
    intentX = Math.sign(target.x - drawn.x);
  }
  return { x, y, walking: target.moving || gap > CAUGHT_UP_PX, intentX };
}
