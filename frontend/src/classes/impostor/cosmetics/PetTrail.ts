// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Where a pet walks: along the path its owner walked, a little behind. The owner's body never
// enters a wall, and a pet is narrower than that body, so a pet on the path goes round walls and
// corners the way its owner did instead of cutting across them to catch up. Pure rules (no
// Phaser), so they can be tested; CrewPet.ts draws the pet.
import {
  PET_BEHIND_PX,
  PET_FOLLOW_RATE,
  PET_MOVING_PX_PER_S,
  PET_SNAP_PX,
  PetState,
} from './PetMotion';

/** A spot on the map, in map pixels. */
interface Spot {
  x: number;
  y: number;
}

/**
 * How far beside its owner a new pet waits, in map pixels: inside the owner's own 72 px wide body,
 * so on floor that is clear of walls.
 */
export const PET_START_BESIDE_PX = 30;

/** How much of the owner's path is kept, in map pixels. */
const TRAIL_KEEP_PX = PET_BEHIND_PX * 4;

/** A move shorter than this is not added to the path, so standing still adds nothing. */
const TRAIL_STEP_PX = 1;

/** How far the owner must be to one side before the pet turns to face them, in map pixels. */
const TURN_PX = 8;

function distance(a: Spot, b: Spot): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** The path an owner walked, newest spot first. */
export class OwnerTrail {
  private _spots: Spot[] = [];

  private _lengthPx = 0;

  /** How long the kept path is, in map pixels. */
  get lengthPx(): number {
    return this._lengthPx;
  }

  /**
   * Adds where the owner is now.
   *
   * @param owner where the owner's feet are
   * @param ownerFacesLeft true if the owner faces left
   * @returns how far along the path the owner moved, or undefined when the path started over
   *   (a new pet, a teleport or a meeting), with the pet's place just behind the owner
   */
  public add(owner: Spot, ownerFacesLeft: boolean): number | undefined {
    const newest = this._spots[0];
    if (!newest || distance(newest, owner) > PET_SNAP_PX) {
      const behind = { x: owner.x + (ownerFacesLeft ? 1 : -1) * PET_START_BESIDE_PX, y: owner.y };
      this._spots = [{ ...owner }, behind];
      this._lengthPx = PET_START_BESIDE_PX;
      return undefined;
    }
    const step = distance(newest, owner);
    if (step < TRAIL_STEP_PX) {
      return 0;
    }
    this._spots.unshift({ ...owner });
    this._lengthPx += step;
    // forget the far end, but keep enough for the pet to stand on
    while (this._spots.length > 2) {
      const n = this._spots.length;
      const last = distance(this._spots[n - 1], this._spots[n - 2]);
      if (this._lengthPx - last < TRAIL_KEEP_PX) {
        break;
      }
      this._spots.pop();
      this._lengthPx -= last;
    }
    return step;
  }

  /**
   * @param behindPx how far back along the path, in map pixels
   * @returns the spot that far back from the owner, or the oldest kept spot if the path is shorter
   */
  public spotBehind(behindPx: number): Spot {
    let left = Math.max(0, behindPx);
    for (let i = 1; i < this._spots.length; i += 1) {
      const from = this._spots[i - 1];
      const to = this._spots[i];
      const length = distance(from, to);
      if (left <= length) {
        const share = length > 0 ? left / length : 0;
        return { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
      }
      left -= length;
    }
    const oldest = this._spots[this._spots.length - 1];
    return oldest ? { ...oldest } : { x: 0, y: 0 };
  }
}

/** A pet on its owner's path: it falls behind while they walk and catches up when they stop. */
export class PetFollower {
  private readonly _trail = new OwnerTrail();

  /** How far behind the owner the pet is, along the path, in map pixels */
  private _behindPx = 0;

  private _state?: PetState;

  /**
   * Moves the pet on by one frame.
   *
   * @param owner where the owner's feet are
   * @param ownerFacesLeft true if the owner faces left
   * @param dtMs milliseconds since the last frame
   * @returns the pet after the frame
   */
  public step(owner: Spot, ownerFacesLeft: boolean, dtMs: number): PetState {
    const moved = this._trail.add(owner, ownerFacesLeft);
    const before = this._state;
    if (moved === undefined || !before) {
      this._behindPx = Math.min(PET_START_BESIDE_PX, this._trail.lengthPx);
      const spot = this._trail.spotBehind(this._behindPx);
      this._state = {
        ...spot,
        facing: ownerFacesLeft ? -1 : 1,
        clockS: before?.clockS ?? 0,
        moving: false,
      };
      return this._state;
    }
    const seconds = Math.max(0, dtMs) / 1000;
    // the owner walking away adds to the gap; the pet closes it back towards its usual distance
    const share = 1 - Math.exp(-PET_FOLLOW_RATE * seconds);
    const behind = this._behindPx + moved;
    this._behindPx = Math.min(behind + (PET_BEHIND_PX - behind) * share, this._trail.lengthPx);
    const spot = this._trail.spotBehind(this._behindPx);
    const speed = seconds > 0 ? distance(spot, before) / seconds : 0;
    const moving = speed > PET_MOVING_PX_PER_S;
    const toOwner = owner.x - spot.x;
    this._state = {
      ...spot,
      // it looks towards its owner, and keeps its look when they are straight above or below it
      facing: Math.abs(toOwner) > TURN_PX ? (toOwner > 0 ? 1 : -1) : before.facing,
      clockS: before.clockS + seconds * (moving ? 9 : 2.2),
      moving,
    };
    return this._state;
  }
}
