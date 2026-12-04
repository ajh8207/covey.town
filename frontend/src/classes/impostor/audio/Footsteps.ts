// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// This player's footsteps: when a foot lands (counted by the same walk clock that moves the legs,
// so sound and legs never drift apart) and what the floor under them is made of. No Phaser, so it
// is tested in Jest.
import { FloorSurface } from './SoundCues';
import { insideOutline } from '../hud/ShipBlueprint';

/** A room or hallway outline from the map's ShipRoom objects, in map pixels. */
export interface FloorRoom {
  /** The ShipRoom object's name, such as Cafeteria or CafeToUpperEngineHallway */
  name: string;
  points: ReadonlyArray<{ x: number; y: number }>;
}

/**
 * The floor of each room, picked from the ship art (docs/ship-art-v2/compare). Offices are
 * carpeted; the canteen and MedBay are tiled; the engine rooms and O2 stand on metal grates; the
 * work rooms are riveted metal plate. The lobby is not listed apart from the hallways: it shares
 * their solid deck, so walking out of the lobby into any corridor sounds the same (Kush's choice).
 */
export const roomSurfaces: Readonly<Record<string, FloorSurface>> = {
  Lobby: 'deck',
  Cafeteria: 'tile',
  MedBay: 'tile',
  Admin: 'carpet',
  Communications: 'carpet',
  Security: 'carpet',
  Navigation: 'plate',
  Weapons: 'plate',
  Shields: 'plate',
  Storage: 'plate',
  Electrical: 'plate',
  O2: 'grate',
  UpperEngine: 'grate',
  LowerEngine: 'grate',
  Reactor: 'grate',
};

/** The floor anywhere the table does not name: hallways and any spot outside every outline. */
export const DEFAULT_SURFACE: FloorSurface = 'deck';

/**
 * What the floor is made of at a spot. A room wins over a hallway where their outlines overlap
 * (at a doorway). The lobby wins over every room: the Cafeteria outline reaches about a tenth of
 * the way into the lobby, and a tiled step there sounded like a stray step on the lobby floor.
 *
 * @param feet where the player's feet are, in map pixels
 * @param rooms every room and hallway outline
 * @returns the floor material
 */
export function surfaceAt(
  feet: { x: number; y: number },
  rooms: ReadonlyArray<FloorRoom>,
): FloorSurface {
  const containing = rooms.filter(room => insideOutline(feet, room.points));
  if (containing.some(room => room.name === 'Lobby')) {
    return roomSurfaces.Lobby;
  }
  const named = containing.find(room => roomSurfaces[room.name] !== undefined);
  return named ? roomSurfaces[named.name] : DEFAULT_SURFACE;
}

/**
 * Says when a foot has just landed. The walk clock counts landings (two per walk cycle, at the
 * same moments the step hop touches the floor); a footstep is due each time that count goes up.
 * A teleport, a wall or a ghost's float never moves the count, so none of them makes a step.
 */
export class FootstepTracker {
  private _lastCount?: number;

  /**
   * Checks the walk clock's landing count for this frame.
   *
   * @param stepCount how many feet have landed since the figure was made
   * @param grounded false while the player floats as a ghost or is hidden (venting)
   * @returns true if a foot landed since the last frame
   */
  public landed(stepCount: number, grounded: boolean): boolean {
    const last = this._lastCount;
    this._lastCount = stepCount;
    return grounded && last !== undefined && stepCount > last;
  }
}
