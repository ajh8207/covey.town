// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.

/**
 * How fast a player walks in the town, in map pixels per second. Copied from MOVEMENT_SPEED in
 * frontend/src/classes/PlayerController.ts (the server must not import from the frontend); keep
 * the two equal.
 */
export const TOWN_MOVEMENT_SPEED_PX_PER_S = 175;

/**
 * How fast a player walks in the ship, in map pixels per second. Copied from
 * SHIP_MOVEMENT_SPEED_PX_PER_S in frontend ImpostorShipScene.ts (the server must not import from
 * the frontend); keep the two equal. Since Nov 7 the ship steps its physics at a fixed 60 Hz, so
 * this holds on every screen; before, it was 4 px per frame, which was 240 px/s only on a 60 Hz
 * screen. Diagonal walks have the same speed (the scene normalizes the direction).
 */
export const SHIP_MOVEMENT_SPEED_PX_PER_S = 400;
