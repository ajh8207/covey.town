// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// How a pet moves: it hops while it travels and bobs gently when it waits (PetTrail.ts says
// where it walks). Pure rules (no Phaser), so they can be tested; CrewPet.ts draws the pet.

/** How far behind its owner a pet waits, in map pixels. */
export const PET_BEHIND_PX = 75;

/** How quickly a pet catches up: roughly the share of the gap it closes each second. */
export const PET_FOLLOW_RATE = 5;

/** A gap this big (a teleport, a meeting) makes the pet jump to its owner instead of running. */
export const PET_SNAP_PX = 700;

/** A pet moving faster than this many pixels a second is hopping. */
export const PET_MOVING_PX_PER_S = 30;

/** A pet's height, as a share of its owner's height. */
export const PET_HEIGHT_SHARE = 0.62;

/**
 * How a pet moves. A hopper bounces along the floor; a floater (the ghost) and a flyer (the bat)
 * hover above it and drift, the flyer a little higher and quicker; a walker has a painted walk
 * loop, so it stays on the floor and its frames do the moving.
 */
export type PetGait = 'hop' | 'float' | 'fly' | 'walk';

/** Each pet's way of moving; a pet that is not listed hops. */
export const petGaits: Readonly<Record<string, PetGait>> = {
  ghostling: 'float',
  bat: 'fly',
};

/**
 * @param id a pet's id
 * @returns how that pet moves
 */
export function gaitOf(id: string): PetGait {
  return petGaits[id] ?? 'hop';
}

/** The most a pet leans into its travel, in radians (about 7 degrees). */
export const PET_MAX_LEAN = 0.12;

/** Where a pet is and how it moves. */
export interface PetState {
  x: number;
  y: number;
  /** 1 faces right, -1 faces left */
  facing: 1 | -1;
  /** A clock for its hop and bob, in seconds */
  clockS: number;
  /** Whether it was moving this step */
  moving: boolean;
}

/**
 * How a pet is posed this moment: lifted off the floor and leaning a little. It is only ever
 * moved and turned as a whole, never squashed or stretched, so its outline stays exactly as
 * painted.
 *
 * @param state the pet
 * @param gait how it moves
 * @returns the lift as a share of the pet's height, and the lean in radians
 */
export function petPose(state: PetState, gait: PetGait = 'hop'): { lift: number; lean: number } {
  const t = state.clockS;
  if (gait === 'float') {
    // a slow drift up and down, swaying with it
    return { lift: 0.14 + Math.sin(t * 0.55) * 0.05, lean: Math.sin(t * 0.55 + 1) * 0.06 };
  }
  if (gait === 'fly') {
    return {
      lift: 0.32 + Math.sin(t * 1.1) * 0.05,
      lean: (state.moving ? PET_MAX_LEAN * state.facing : 0) + Math.sin(t * 1.1) * 0.04,
    };
  }
  if (gait === 'walk') {
    return { lift: 0, lean: 0 };
  }
  if (state.moving) {
    const step = Math.sin(t);
    // up on each hop, leaning into the travel and settling as it lands
    return { lift: Math.abs(step) * 0.16, lean: PET_MAX_LEAN * state.facing * Math.abs(step) };
  }
  return { lift: (Math.sin(t) * 0.5 + 0.5) * 0.03, lean: Math.sin(t * 0.5) * 0.03 };
}

/**
 * How far a hopping pet is lifted this moment.
 *
 * @param state the pet
 * @returns the lift, as a share of the pet's height
 */
export function petLift(state: PetState): number {
  return petPose(state).lift;
}

/** How many frames of a flying or floating pet's loop are shown each second. */
export const WALK_FPS = 12;

/** How many frames of a legged pet's walk loop are shown each second: slow, so each step reads. */
export const STEP_FPS = 4;

/**
 * @param gait how the pet moves
 * @returns how many frames of its loop to show each second
 */
export function loopFps(gait: PetGait): number {
  return gait === 'fly' || gait === 'float' ? WALK_FPS : STEP_FPS;
}

/**
 * Which frame of a walk loop to show.
 *
 * @param walkS how long the pet has been walking, in seconds (0 while it stands)
 * @param frames how many frames the loop has
 * @param fps how many frames to show each second
 * @returns the frame, from 0; frame 0 while it stands
 */
export function walkFrame(walkS: number, frames: number, fps = WALK_FPS): number {
  if (frames < 1 || walkS <= 0) {
    return 0;
  }
  return Math.floor(walkS * fps) % frames;
}

/** How far a stepping foot lifts, in pixels of the pet's 320 px picture. */
export const FOOT_LIFT_PX = 12;

/** How far a stepping foot reaches forward and back, in pixels of the pet's picture. */
export const FOOT_REACH_PX = 4;

/** How far a pet travels for one full step of both feet, as a share of its height. */
export const STRIDE_SHARE = 0.9;

/**
 * Where a foot is moved this moment while its pet walks: the feet take turns, each lifting up
 * under the body and reaching forward while the other carries it. A foot is only moved, never
 * turned or stretched, so no seam opens at the hip.
 *
 * @param stepPhase how far through its steps the pet is, in radians (it grows with the distance)
 * @param foot which foot, from 0
 * @param amount how much of the step to show, from 0 (standing) to 1 (walking)
 * @returns the lift (up is positive) and the reach (forward is positive), in picture pixels
 */
export function footOffset(
  stepPhase: number,
  foot: number,
  amount: number,
): { lift: number; reach: number } {
  const phase = stepPhase + (foot % 2) * Math.PI;
  return {
    lift: Math.max(0, Math.sin(phase)) * FOOT_LIFT_PX * amount,
    reach: Math.cos(phase) * FOOT_REACH_PX * amount,
  };
}

/**
 * How much the step phase grows when a pet travels a distance: a full turn of both feet per
 * stride.
 *
 * @param distancePx how far the pet moved, in map pixels
 * @param petHeightPx the pet's height on the map
 * @returns the change in phase, in radians
 */
export function stepPhaseFor(distancePx: number, petHeightPx: number): number {
  return (distancePx / Math.max(1, petHeightPx * STRIDE_SHARE)) * Math.PI * 2;
}
