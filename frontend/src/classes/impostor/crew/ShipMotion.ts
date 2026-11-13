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

/** A boarding crewmate tries to stand at least this far from everyone already in the lobby. */
export const LOBBY_SPAWN_GAP_PX = 120;

/** How many random spots a boarding crewmate tries before taking the roomiest one. */
const LOBBY_SPAWN_TRIES = 40;

/** Half the player's collider (72 x 78 map pixels): a spawn spot is the collider's centre. */
const PLAYER_HALF_WIDTH = 36;
const PLAYER_HALF_HEIGHT = 39;

/** Extra room kept between a spawning player and any wall, locker or bench. */
export const LOBBY_SPAWN_MARGIN_PX = 10;

/** A rectangle on the map, in map pixels. */
export interface MapBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A point on the map, in map pixels. */
export interface MapSpot {
  x: number;
  y: number;
}

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/**
 * The lobby's wooden floor: from the west lockers to the east lockers, and from the bottom of the
 * back wall's face to the bottom wall (Kush, Nov 11: "all the wooden tiles just not behind the
 * cabinets"). Worked out from the map's own colliders, so it stays right if the room changes.
 *
 * @param westLockers the west lockers' collider
 * @param eastLockers the east lockers' collider
 * @param wallFacePoints the points of the back wall's face (the drawn wall above the floor)
 * @param walls the wall colliders; the nearest one below the lockers' top is the bottom wall
 * @returns the floor, or undefined if the map does not give a floor
 */
export function lobbyFloor(
  westLockers: MapBox,
  eastLockers: MapBox,
  wallFacePoints: ReadonlyArray<MapSpot>,
  walls: ReadonlyArray<MapBox>,
): MapBox | undefined {
  const left = westLockers.x + westLockers.width;
  const right = eastLockers.x;
  const between = (x: number) => x >= left && x <= right;
  const faceAbove = wallFacePoints.filter(point => between(point.x) && point.y <= westLockers.y);
  const wallsBelow = walls.filter(
    wall => wall.x < right && wall.x + wall.width > left && wall.y >= westLockers.y,
  );
  if (right <= left || faceAbove.length === 0 || wallsBelow.length === 0) {
    return undefined;
  }
  const top = Math.max(...faceAbove.map(point => point.y));
  const bottom = Math.min(...wallsBelow.map(wall => wall.y));
  return bottom > top ? { x: left, y: top, width: right - left, height: bottom - top } : undefined;
}

/** Where a spawning player's centre may go: a box, minus the spots that would hit furniture. */
export interface LobbySpawnArea {
  /** The box the player's centre stays in, so their whole collider is on the floor */
  box: MapBox;
  /** Boxes the player's centre must stay out of (the benches, grown by half a player) */
  blocked: ReadonlyArray<MapBox>;
}

/**
 * Turns the floor and its furniture into where a player's centre may spawn: the floor shrunk by
 * half a player and a margin on every side, and each piece of furniture grown by the same amount.
 *
 * @param floor the lobby's floor (see lobbyFloor)
 * @param furniture what stands on the floor (the benches)
 * @returns the spawn area
 */
export function lobbySpawnArea(floor: MapBox, furniture: ReadonlyArray<MapBox>): LobbySpawnArea {
  const padX = PLAYER_HALF_WIDTH + LOBBY_SPAWN_MARGIN_PX;
  const padY = PLAYER_HALF_HEIGHT + LOBBY_SPAWN_MARGIN_PX;
  return {
    box: {
      x: floor.x + padX,
      y: floor.y + padY,
      width: Math.max(0, floor.width - 2 * padX),
      height: Math.max(0, floor.height - 2 * padY),
    },
    blocked: furniture.map(each => ({
      x: each.x - padX,
      y: each.y - padY,
      width: each.width + 2 * padX,
      height: each.height + 2 * padY,
    })),
  };
}

/** @returns true if the point lies inside the box (edges included) */
function inBox(point: MapSpot, box: MapBox): boolean {
  return (
    point.x >= box.x &&
    point.x <= box.x + box.width &&
    point.y >= box.y &&
    point.y <= box.y + box.height
  );
}

/**
 * Where a crewmate appears when they board the lobby: a random spot anywhere on the open wooden
 * floor (Kush, Nov 11: not in a line), never on a bench. It tries to keep LOBBY_SPAWN_GAP_PX
 * from everyone already there; if the lobby is too full for that, it takes the roomiest spot it
 * found. If every try lands on furniture, it uses the bottom middle of the floor, which is open.
 *
 * @param area where a player's centre may spawn (see lobbySpawnArea)
 * @param others where the crewmates already in the lobby stand
 * @param random a source of numbers from 0 up to 1 (Math.random in the game; fixed in tests)
 * @returns where to put the boarding crewmate
 */
export function randomLobbySpot(
  area: LobbySpawnArea,
  others: ReadonlyArray<MapSpot>,
  random: () => number = Math.random,
): MapSpot {
  const { box } = area;
  let roomiest: MapSpot = { x: Math.round(box.x + box.width / 2), y: box.y + box.height };
  let roomiestGap = -1;
  for (let attempt = 0; attempt < LOBBY_SPAWN_TRIES; attempt += 1) {
    const spot = {
      x: Math.round(box.x + random() * box.width),
      y: Math.round(box.y + random() * box.height),
    };
    if (area.blocked.some(each => inBox(spot, each))) {
      continue;
    }
    const gap = Math.min(
      Infinity,
      ...others.map(other => Math.hypot(other.x - spot.x, other.y - spot.y)),
    );
    if (gap >= LOBBY_SPAWN_GAP_PX) {
      return spot;
    }
    if (gap > roomiestGap) {
      roomiest = spot;
      roomiestGap = gap;
    }
  }
  return roomiest;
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
