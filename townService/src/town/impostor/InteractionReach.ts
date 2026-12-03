// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { SHIP_MOVEMENT_SPEED_PX_PER_S } from './movement/MovementSpeeds';
import { MAX_EXTRAPOLATION_MS } from './movement/PositionTracker';

/** A spot on the ship map, in map pixels. */
export interface ReachPoint {
  /** Horizontal position in map pixels */
  readonly x: number;
  /** Vertical position in map pixels */
  readonly y: number;
}

/** A task console as the ship scene measures reach to it: a box in map pixels. */
export interface ConsoleBox {
  /** Left edge in map pixels */
  readonly x: number;
  /** Top edge in map pixels */
  readonly y: number;
  /** Width in map pixels */
  readonly width: number;
  /** Height in map pixels */
  readonly height: number;
}

/** Message when a move needs the player's position and the server has none. */
export const POSITION_UNKNOWN_MESSAGE = 'Player position is unknown';

/** Message when a CompleteTask names a station that is not on the ship map. */
export const UNKNOWN_TASK_STATION_MESSAGE = 'Unknown task station';

/** Message when a CompleteTask comes from too far away from the station's console. */
export const TASK_OUT_OF_RANGE_MESSAGE = 'Task station is out of range';

/** Message when a CompleteTask comes while a meeting is on. */
export const TASK_NOT_IN_PLAY_MESSAGE = 'Tasks can only be completed during play';

/** Message when a CallMeeting comes from too far away from the emergency button. */
export const EMERGENCY_BUTTON_OUT_OF_RANGE_MESSAGE = 'Emergency button is out of range';

/**
 * The ship scene's reach to a console's drawn edge (EDGE_RANGE in
 * frontend/src/classes/impostor/highlights/StationReach.ts).
 */
export const CLIENT_EDGE_RANGE_PX = 110;

/**
 * How much further the station a player already has in reach keeps working on the client
 * (KEEP_MARGIN in the same file), so the farthest an honest player can use a console from.
 */
export const CLIENT_KEEP_MARGIN_PX = 40;

/**
 * The ship scene's reach to the middle of the emergency button (EMERGENCY_REACH in
 * frontend/src/components/Town/ImpostorShipScene.ts).
 */
export const CLIENT_EMERGENCY_REACH_PX = 340;

/**
 * How far the server's estimate of a player can be from where the player really is: the estimate
 * walks the last report on for at most MAX_EXTRAPOLATION_MS at ship speed (100 px). Added to each
 * client reach, so an honest player is never refused because of the estimate.
 */
export const ESTIMATE_SLACK_PX = (MAX_EXTRAPOLATION_MS / 1000) * SHIP_MOVEMENT_SPEED_PX_PER_S;

/** How far from a console's box edge the server accepts a CompleteTask (250 px). */
export const TASK_REACH_PX = CLIENT_EDGE_RANGE_PX + CLIENT_KEEP_MARGIN_PX + ESTIMATE_SLACK_PX;

/** How far from the emergency button's middle the server accepts a CallMeeting (440 px). */
export const EMERGENCY_REACH_PX = CLIENT_EMERGENCY_REACH_PX + ESTIMATE_SLACK_PX;

/**
 * The middle of the emergency button: the average of the EmergencyButton polygon's points in
 * frontend/public/assets/maps/skeld.json, worked out the same way as the ship scene does.
 */
export const emergencyButtonSpot: ReachPoint = { x: 5090.67, y: 1950.17 };

/**
 * Every TaskStation of frontend/public/assets/maps/skeld.json, with the console box the ship scene
 * measures reach to: the station's outline in frontend/public/assets/ui/highlights/highlights.json
 * less its 40 px transparent margin (or the entry's `reach` box, when it has one). Copied here like
 * SKELD_VENTS and DEFAULT_MEETING_SEATS, because the server does not load the ship map;
 * InteractionReach.test.ts fails when the map or the outlines change and this table does not.
 *
 * A box, not the station's map point, because some map points sit far from the drawn console
 * (FixWiring6's is 317 px away), so one distance around the point would either refuse honest
 * players or accept players across the room.
 */
export const taskConsoles: Readonly<Record<string, ConsoleBox>> = {
  AcceptPowerSecurity: { x: 3005, y: 2517, width: 70, height: 173 },
  AcceptPowerShields: { x: 7165, y: 3895, width: 70, height: 106 },
  AcceptPowerWeapons: { x: 7115, y: 1539, width: 70, height: 173 },
  AlignLower: { x: 2078, y: 4394, width: 94, height: 99 },
  AlignUpper: { x: 2118, y: 1734, width: 94, height: 99 },
  CalibrateDistributor: { x: 3682, y: 3659, width: 157, height: 171 },
  ChartCourse: { x: 8420, y: 2880, width: 120, height: 99 },
  CleanO2Filter: { x: 6284, y: 2848, width: 273, height: 152 },
  ClearAsteroids: { x: 6837, y: 1520, width: 126, height: 150 },
  DivertPower: { x: 3905, y: 3383, width: 110, height: 77 },
  DownloadData1: { x: 3420, y: 3379, width: 96, height: 91 },
  DownloadData2: { x: 5877, y: 4595, width: 96, height: 91 },
  DownloadData3: { x: 5638, y: 3187, width: 96, height: 91 },
  DownloadData4: { x: 8102, y: 2483, width: 96, height: 91 },
  DownloadData5: { x: 6737, y: 1331, width: 96, height: 91 },
  DownloadData6: { x: 5879, y: 1215, width: 96, height: 192 },
  EmptyChute: { x: 6250, y: 2417, width: 100, height: 86 },
  EmptyGarbage: { x: 5198, y: 913, width: 100, height: 86 },
  FixWiring1: { x: 2383, y: 2871, width: 104, height: 80 },
  FixWiring2: { x: 3549, y: 3383, width: 104, height: 80 },
  FixWiring3: { x: 4817, y: 3639, width: 104, height: 80 },
  FixWiring4: { x: 5422, y: 3191, width: 104, height: 80 },
  FixWiring5: { x: 7791, y: 2743, width: 104, height: 80 },
  FixWiring6: { x: 4210, y: 1054, width: 104, height: 182 },
  Fuel: { x: 4658, y: 4595, width: 115, height: 115 },
  FuelEngine: { x: 1894, y: 2110, width: 52, height: 40 },
  FuelLowerEngine: { x: 1886, y: 4340, width: 52, height: 40 },
  InspectSample: { x: 3765, y: 2399, width: 210, height: 141 },
  Leaves: { x: 5244, y: 5050, width: 112, height: 110 },
  O2KeypadAdmin: { x: 6255, y: 3185, width: 90, height: 95 },
  O2KeypadO2: { x: 6425, y: 2417, width: 90, height: 95 },
  PrimeShields: { x: 6518, y: 4521, width: 63, height: 179 },
  SabotageLights: { x: 3418, y: 3835, width: 63, height: 175 },
  StabilizeSteering: { x: 8424, y: 2980, width: 112, height: 100 },
  StartReactor: { x: 1258, y: 3066, width: 84, height: 84 },
  SubmitScan: { x: 3880, y: 2830, width: 200, height: 199 },
  SwipeCard: { x: 6229, y: 3594, width: 52, height: 96 },
  UnlockManifolds: { x: 1133, y: 2394, width: 90, height: 147 },
};

/**
 * @param stationID a station name sent by a client
 * @returns the station's console box, or undefined when no such station is on the map
 */
export function taskConsoleOf(stationID: string): ConsoleBox | undefined {
  return Object.prototype.hasOwnProperty.call(taskConsoles, stationID)
    ? taskConsoles[stationID]
    : undefined;
}

/**
 * How far a spot is from the nearest edge of a box (0 inside it), the same measure the ship scene
 * uses (distanceToStation). NaN in, NaN out, so a check written "allowed if distance <= reach"
 * refuses it.
 *
 * @param spot where the player is, in map pixels
 * @param box the console box
 * @returns the distance in map pixels
 */
export function distanceToConsole(spot: ReachPoint, box: ConsoleBox): number {
  const dx = Math.max(box.x - spot.x, 0, spot.x - (box.x + box.width));
  const dy = Math.max(box.y - spot.y, 0, spot.y - (box.y + box.height));
  return Math.hypot(dx, dy);
}

/**
 * @param spot where the player is, in map pixels
 * @param box the console box
 * @returns true if the server accepts a CompleteTask from there; false for NaN or Infinity
 */
export function isWithinTaskReach(spot: ReachPoint, box: ConsoleBox): boolean {
  return distanceToConsole(spot, box) <= TASK_REACH_PX;
}

/**
 * @param spot where the player is, in map pixels
 * @returns true if the server accepts a CallMeeting from there; false for NaN or Infinity
 */
export function isWithinEmergencyReach(spot: ReachPoint): boolean {
  const distance = Math.hypot(spot.x - emergencyButtonSpot.x, spot.y - emergencyButtonSpot.y);
  return distance <= EMERGENCY_REACH_PX;
}
