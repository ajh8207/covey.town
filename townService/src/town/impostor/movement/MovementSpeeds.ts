// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.

/**
 * How fast a player walks in the town, in map pixels per second. Copied from MOVEMENT_SPEED in
 * frontend/src/classes/PlayerController.ts (the server must not import from the frontend); keep
 * the two equal.
 */
export const TOWN_MOVEMENT_SPEED_PX_PER_S = 175;

/**
 * How fast a player walks in the ship, in map pixels per second, confirmed by Arthur (the ship
 * scene's owner): the ship scene (frontend ImpostorShipScene.ts, SHIP_MOVEMENT_SPEED = 4) moves 4
 * pixels per physics step at the default 60 steps per second. Diagonal walks have the same speed
 * (the scene normalizes the direction before scaling).
 */
export const SHIP_MOVEMENT_SPEED_PX_PER_S = 240;
