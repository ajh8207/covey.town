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
  /**
   * Seconds for one full walk cycle (two steps) at full walking speed. The legs follow the ground
   * actually covered, one cycle per walkCycleS x speedPxPerS pixels (the stride), so a slower
   * crewmate also steps more slowly.
   */
  walkCycleS: number;
  /** How tall the figure is drawn, feet to antenna tip, in map pixels */
  figureHeightMapPx: number;
  /** How fast the player walks, in map pixels per second */
  speedPxPerS: number;
}

/**
 * The tuning Kush locked in on Nov 7 after testing in the ship (dev keys can still change it). On
 * Nov 17 the steps were slowed (0.43 s to 0.76 s a cycle) at the same speed: at full speed one
 * walk cycle covers 0.76 s x 400 px/s = 304 px.
 */
export const defaultTuning: Readonly<CrewTuning> = {
  walkCycleS: 0.76,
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

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/** How high each step's hop lifts the figure, as a share of its height (about 15 px at 154 px) */
export const STEP_HOP_SHARE = 0.1;

/** A jump longer than this in one frame is a teleport (spawn, meeting, kill snap), not steps */
export const STEP_TELEPORT_PX = 60;

/**
 * Milliseconds without moving after which a figure counts as stopped although its player still
 * presses a key (walking into a wall). Longer than a physics step, so the gaps between physics
 * steps on a fast screen do not count as stops.
 */
export const STEP_STILL_MS = 80;

/** How much the body squashes as a foot lands and stretches at the top of a hop (4%) */
export const STEP_SQUASH = 0.04;

/** Seconds the hop takes to grow when a walk starts, and to settle when it stops */
export const STEP_HOP_FADE_S = 0.1;

/**
 * Where in the walk cycle a foot lands, as a share of the cycle. In the rendered walk the feet
 * plant on frames 0 and 12 and each foot passes the other, at the top of its step, near frames 6
 * and 18; this lines the hops up with them.
 */
export const STEP_LANDING_PHASE = 0;

/** How the figure is lifted and squashed at one moment of the walk */
export interface StepHop {
  /** How far above the floor the figure is drawn, in map pixels */
  liftPx: number;
  /** Width multiplier (wider while squashed) */
  scaleX: number;
  /** Height multiplier (shorter while squashed) */
  scaleY: number;
}

/**
 * The little hop of each step: two per walk cycle, one per foot. The figure touches the floor,
 * slightly squashed, as each foot lands, then rises in a smooth arc, slightly stretched, to the
 * top of the step while the other foot swings through. The squash keeps the body's area, so it
 * reads as springy rather than growing.
 *
 * @param walkPhase where the walk cycle is, 0 to 1
 * @param weight 0 (standing, no hop) to 1 (walking, full hop); eases in and out
 * @param figureHeightPx the figure's height in map pixels
 * @returns the lift and squash to draw
 */
export function stepHop(walkPhase: number, weight: number, figureHeightPx: number): StepHop {
  const step = ((((walkPhase - STEP_LANDING_PHASE) * 2) % 1) + 1) % 1;
  const arc = Math.sin(Math.PI * step);
  const scaleY = 1 + STEP_SQUASH * weight * (2 * arc - 1);
  return {
    liftPx: figureHeightPx * STEP_HOP_SHARE * weight * arc,
    scaleX: 1 / scaleY,
    scaleY,
  };
}

/**
 * Keeps the walk and idle clocks. The walk clock only runs while walking, so a new walk carries on
 * from where the feet were.
 */
export class CrewClock {
  private _walkCycles = 0;

  private _idleS = 0;

  private _walkPhase = 0;

  private _hopWeight = 0;

  private _stillMs = 0;

  /** Where the walk cycle is, 0 to 1; frozen while standing */
  get walkPhase(): number {
    return this._walkPhase;
  }

  /** How strong the step hop is: 1 while walking, easing to 0 after a stop */
  get hopWeight(): number {
    return this._hopWeight;
  }

  /**
   * Moves the clocks on and says which frame to show. Given how far the figure moved, the legs
   * follow the ground covered (one cycle per stride, walkCycleS x speedPxPerS pixels), so they
   * never slide, slow down with the figure and stop against a wall. Without it, they follow time.
   *
   * @param dtMs milliseconds since the last frame
   * @param walking true while the player is walking
   * @param walkCycleS seconds per walk cycle at full speed
   * @param movedPx how far the figure moved since the last frame, in map pixels
   * @param speedPxPerS the full walking speed, in map pixels per second
   * @returns the frame to show
   */
  public advance(
    dtMs: number,
    walking: boolean,
    walkCycleS: number,
    movedPx?: number,
    speedPxPerS?: number,
  ): CrewFrame {
    const ms = Math.min(Math.max(dtMs, 0), 100);
    const seconds = ms / 1000;
    let striding = walking;
    let cycles = seconds / walkCycleS;
    if (movedPx !== undefined && speedPxPerS) {
      const stepped = movedPx > STEP_TELEPORT_PX ? 0 : Math.max(movedPx, 0);
      this._stillMs = stepped > 0 ? 0 : this._stillMs + ms;
      striding = walking && this._stillMs < STEP_STILL_MS;
      cycles = stepped / (walkCycleS * speedPxPerS);
    }
    const fade = seconds / STEP_HOP_FADE_S;
    this._hopWeight = striding
      ? Math.min(1, this._hopWeight + fade)
      : Math.max(0, this._hopWeight - fade);
    if (striding) {
      this._walkCycles += cycles;
      this._walkPhase = this._walkCycles % 1;
      const index = Math.floor(this._walkPhase * WALK_FRAMES) % WALK_FRAMES;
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
