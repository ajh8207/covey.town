// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Pure helpers for the ship crew figure (frames rendered from the Blender rig): player colours,
// facing, which frame to show, and the live tuning steps. No Phaser, so it is tested in Jest.

/** Frames in each animation of the crew atlas. */
export const WALK_FRAMES = 24;

/** Frames in the idle animation. */
export const IDLE_FRAMES = 24;

/** The idle plays at this many frames a second (one breath about every 1.6 s). */
export const IDLE_FPS = 15;

/** Settings Kush can tune live with the dev keys. */
export interface CrewTuning {
  /** Seconds for one full walk cycle (two steps) while walking */
  walkCycleS: number;
  /** How tall the figure is drawn, feet to antenna tip, in map pixels */
  figureHeightMapPx: number;
  /** How fast the player walks, in map pixels per second */
  speedPxPerS: number;
}

/** The tuning Kush locked in on Nov 7 after testing in the ship (dev keys can still change it). */
export const defaultTuning: Readonly<CrewTuning> = {
  walkCycleS: 0.43,
  figureHeightMapPx: 154,
  speedPxPerS: 400,
};

/** A live tuning change. */
export type TuningStep =
  | 'walkSlower'
  | 'walkFaster'
  | 'smaller'
  | 'bigger'
  | 'speedDown'
  | 'speedUp';

/**
 * Applies one tuning step.
 *
 * @param tuning the current tuning
 * @param step the change
 * @returns the new tuning
 */
export function tune(tuning: CrewTuning, step: TuningStep): CrewTuning {
  const next = { ...tuning };
  switch (step) {
    case 'walkSlower':
      next.walkCycleS = Math.min(2, tuning.walkCycleS * 1.15);
      break;
    case 'walkFaster':
      next.walkCycleS = Math.max(0.2, tuning.walkCycleS / 1.15);
      break;
    case 'smaller':
      next.figureHeightMapPx = Math.max(60, tuning.figureHeightMapPx * 0.92);
      break;
    case 'bigger':
      next.figureHeightMapPx = Math.min(260, tuning.figureHeightMapPx / 0.92);
      break;
    case 'speedDown':
      next.speedPxPerS = Math.max(80, tuning.speedPxPerS - 40);
      break;
    case 'speedUp':
      next.speedPxPerS = Math.min(800, tuning.speedPxPerS + 40);
      break;
    default:
      break;
  }
  return next;
}

/**
 * Whether the figure is mirrored to face left. The frames face right; walking straight up or down
 * keeps the last left or right facing.
 *
 * @param intentX the horizontal direction pressed (only the sign counts)
 * @param flipped whether it faced left before
 * @returns whether it faces left now
 */
export function facesLeft(intentX: number, flipped: boolean): boolean {
  if (intentX < 0) {
    return true;
  }
  if (intentX > 0) {
    return false;
  }
  return flipped;
}

/** Which frame of which animation to show. */
export interface CrewFrame {
  /** walk or idle */
  anim: 'walk' | 'idle';
  /** Frame number in that animation */
  index: number;
}

/**
 * Keeps the walk and idle clocks. The walk clock only runs while walking, so a new walk carries on
 * from where the feet were.
 */
export class CrewClock {
  private _walkS = 0;

  private _idleS = 0;

  /**
   * Moves the clocks on and says which frame to show.
   *
   * @param dtMs milliseconds since the last frame
   * @param walking true while the player is walking
   * @param walkCycleS seconds per walk cycle
   * @returns the frame to show
   */
  public advance(dtMs: number, walking: boolean, walkCycleS: number): CrewFrame {
    const seconds = Math.min(Math.max(dtMs, 0), 100) / 1000;
    if (walking) {
      this._walkS += seconds;
      const index = Math.floor((this._walkS / walkCycleS) * WALK_FRAMES) % WALK_FRAMES;
      return { anim: 'walk', index };
    }
    this._idleS += seconds;
    return { anim: 'idle', index: Math.floor(this._idleS * IDLE_FPS) % IDLE_FRAMES };
  }
}

/** The crew colours, in the order players are given them. */
export const CREW_COLOURS: readonly number[] = [
  0xe4483c, // tomato
  0x3f5fd9, // cobalt
  0xa6d64a, // lime
  0xf28a2e, // tangerine
  0x8e5ac8, // grape
  0x6ec3f0, // sky
  0xe9c046, // mustard
  0xf07bb5, // bubblegum
  0x6fd6b0, // mint
  0xf4e6c8, // cream
];

/** Colours players picked for themselves, by player ID. They win over the colour from the ID. */
const chosenColours = new Map<string, number>();

/**
 * Records the colour a player picked for themselves, or forgets it. A colour that is not one of
 * the crew colours is ignored.
 *
 * @param playerID the player's ID
 * @param colour a colour from CREW_COLOURS, or undefined to go back to the colour from the ID
 */
export function chooseCrewColour(playerID: string, colour: number | undefined): void {
  if (colour === undefined) {
    chosenColours.delete(playerID);
  } else if (CREW_COLOURS.includes(colour)) {
    chosenColours.set(playerID, colour);
  }
}

/**
 * The colour a player is drawn in: the one they picked, or else one worked out from the player's
 * ID alone, so every browser shows the same colour. It says nothing about the player's role.
 *
 * @param playerID the player's ID
 * @returns a colour from CREW_COLOURS
 */
export function crewColour(playerID: string): number {
  const chosen = chosenColours.get(playerID);
  if (chosen !== undefined) {
    return chosen;
  }
  let hash = 0;
  for (let i = 0; i < playerID.length; i++) {
    hash = (hash * 31 + playerID.charCodeAt(i)) >>> 0;
  }
  return CREW_COLOURS[hash % CREW_COLOURS.length];
}

/**
 * The frame name in the crew atlas.
 *
 * @param frame which frame
 * @returns e.g. 'walk_07'
 */
export function frameName(frame: CrewFrame): string {
  return `${frame.anim}_${String(frame.index).padStart(2, '0')}`;
}

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/** Frames in the ghost's floating loop (rendered from the Blender rig, ghost_part.py). */
export const GHOST_FRAMES = 24;

/** The ghost's loop plays at this many frames a second (one slow bob every 2 s). */
export const GHOST_FPS = 12;

/**
 * The ghost frame to show after floating for a while. The loop has no start or end, so it is
 * the same for a ghost that is standing still or drifting.
 *
 * @param seconds how long the ghost has floated
 * @returns the frame name, such as ghost_07
 */
export function ghostFrameName(seconds: number): string {
  const index = Math.floor(Math.max(0, seconds) * GHOST_FPS) % GHOST_FRAMES;
  return `ghost_${String(index).padStart(2, '0')}`;
}

/** How high a ghost hovers above the floor on average, in map pixels. */
export const GHOST_HOVER_PX = 14;

/** How far a ghost drifts up and down from its hover height, in map pixels. */
export const GHOST_BOB_PX = 9;

/**
 * How high a ghost floats above where it stands, rising and sinking once per loop of its frames,
 * in time with the bob drawn into them.
 *
 * @param seconds how long the ghost has floated
 * @returns the height in map pixels
 */
export function ghostFloatPx(seconds: number): number {
  const loopS = GHOST_FRAMES / GHOST_FPS;
  return GHOST_HOVER_PX + GHOST_BOB_PX * Math.sin((2 * Math.PI * Math.max(0, seconds)) / loopS);
}

/** The kill animations, picked at random for each kill. */
export const KILL_NAMES = ['bonk', 'zap', 'glove'] as const;

/** One of the kill animations. */
export type KillName = typeof KILL_NAMES[number];

/** Kill animations play at this many frames a second. */
export const KILL_FPS = 15;

/** Frames in each kill animation (two seconds). */
export const KILL_FRAMES = 30;

/**
 * Picks a kill animation.
 *
 * @param random a number in [0, 1); injected so tests can fix it
 * @returns the kill to play
 */
export function pickKill(random: number): KillName {
  return KILL_NAMES[Math.min(KILL_NAMES.length - 1, Math.floor(random * KILL_NAMES.length))];
}

/**
 * The frame of a kill to show after some time, or 'body' once it has finished.
 *
 * @param kill which kill
 * @param elapsedS seconds since it started
 * @returns the atlas frame name
 */
export function killFrameName(kill: KillName, elapsedS: number): string {
  const index = Math.floor(elapsedS * KILL_FPS);
  if (index >= KILL_FRAMES) {
    return `${kill}_body`;
  }
  return `${kill}_${String(Math.max(0, index)).padStart(2, '0')}`;
}

/** Frames in the in-world death drop (helmet snaps off, body falls). */
export const DEATH_FRAMES = 14;

/**
 * The death-drop frame to show after some time; it holds on the last frame, the body.
 *
 * @param elapsedS seconds since the drop started
 * @returns the atlas frame name
 */
export function deathFrameName(elapsedS: number): string {
  const index = Math.min(DEATH_FRAMES - 1, Math.max(0, Math.floor(elapsedS * KILL_FPS)));
  return `death_${String(index).padStart(2, '0')}`;
}
