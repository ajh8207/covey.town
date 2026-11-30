// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { ImpostorGameState, PlayerID } from '../../../types/CoveyTownSocket';
import Clock from '../Clock';
import SessionHost from '../SessionHost';
import KillValidator, { KILL_DISTANCE_PX, KillContext } from './KillValidator';

/** A body left where a player was killed, in the shape of `ImpostorGameState.bodies` */
export type KillBody = ImpostorGameState['bodies'][number];

/**
 * What {@link KillFlow} needs to know about the match, and the places where it records a kill.
 * The game session implements this over its own state, so `KillFlow` never imports the session
 * and can be tested against a fake roster.
 *
 * The questions are asked fresh for every kill request, so the session may build each answer on
 * the spot. Only "alive" players of the match count as living: dead players, spectators and
 * players who are in the town but not in the match must not be in `livingPlayerIDs()`.
 */
export interface KillRoster {
  /** @returns the players of the match who are alive */
  livingPlayerIDs(): ReadonlySet<PlayerID>;

  /** @returns everyone in the match who has the Impostor role, dead or alive */
  impostorIDs(): ReadonlySet<PlayerID>;

  /** @returns players currently hidden inside a vent (DS-5), if tracked */
  ventingPlayerIDs?(): ReadonlySet<PlayerID>;

  /** @returns true while the game is in the play phase: not in the lobby, a meeting or over */
  inPlayPhase(): boolean;

  /**
   * @param playerID the player to look up
   * @returns when the player's kill cooldown ends in epoch milliseconds, or undefined if none is
   * running
   */
  killCooldownEndsAtOf(playerID: PlayerID): number | undefined;

  /**
   * Records that a player is dead: they stop being a living player and become a ghost (the
   * visibility policy reads that). Called before the Town is asked to resync positions.
   *
   * @param playerID the player who was killed
   */
  markDead(playerID: PlayerID): void;

  /**
   * Records a body where a player was killed, so it can be reported.
   *
   * @param body who died and where
   */
  addBody(body: KillBody): void;

  /**
   * Records when a player may kill again.
   *
   * @param playerID the killer
   * @param endsAtMs when the cooldown ends, in epoch milliseconds
   */
  setKillCooldownEndsAt(playerID: PlayerID, endsAtMs: number): void;
}

/**
 * The difference one kill made: everything the session needs to tell the players about it. The
 * session sends the private and public state updates itself from this, because the private
 * state needs the game id, the role and the tasks, which only the session has.
 */
export interface KillResult {
  /** The player who was killed (or, if a shield stopped it, who the kill was aimed at) */
  victimID: PlayerID;
  /** The Impostor who killed them */
  killerID: PlayerID;
  /** The body that was added to the roster; none when a shield stopped the kill */
  body?: KillBody;
  /** When the killer may kill again, in epoch milliseconds */
  killCooldownEndsAtMs: number;
  /** True when a ghost shield stopped the kill: nobody died, but the kill was used up */
  shielded: boolean;
}

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/** The ghost shields a kill can hit (see GhostShield.ts). */
export interface KillShields {
  /**
   * @param victimID who the kill is aimed at
   * @param nowMs the time of the kill
   * @returns true if a shield covered the victim; the shield is gone afterwards
   */
  breakIfShielded(victimID: PlayerID, nowMs: number): boolean;
}

/**
 * Carries out a kill request (design doc §17.3). Pure rule logic apart from the calls it makes
 * on the {@link SessionHost} and the {@link KillRoster} it is given: no sockets, and the time
 * comes from the injected {@link Clock}.
 *
 * A request is judged first, with the host's estimated positions, the roster and the clock, by
 * a {@link KillValidator}. A rejection throws `InvalidParametersError` and changes nothing: the
 * only calls made before the verdict are questions. Once the kill is allowed it happens in this
 * order, which is the one agreed with the session's author:
 * 1. the roster marks the victim dead;
 * 2. the roster gets the body, at the spot the victim was judged to be at;
 * 3. the roster gets the killer's new cooldown, `killCooldownSec` from now;
 * 4. the host moves the killer onto the victim's spot (`forceMove`, reason 'KILL');
 * 5. the host resyncs positions, last, so every client is brought in line with the final state.
 *
 * Marking the victim dead comes before the resync because that is what the visibility policy
 * reads to hide them from the living. A second kill on the same victim is rejected, because the
 * victim is no longer living.
 *
 * The starting cooldown and the reset after a meeting are not set here: they belong to the
 * session. Neither are the state updates to the clients, which the session sends from the
 * {@link KillResult}.
 */
export default class KillFlow {
  private readonly _host: SessionHost;

  private readonly _roster: KillRoster;

  private readonly _clock: Clock;

  private readonly _killCooldownSec: number;

  private readonly _validator: KillValidator;

  private readonly _killDistancePx: number;

  private readonly _shields?: KillShields;

  /**
   * @param host the Town that hosts the session; positions come from it and the moving of the
   * killer and the resync go to it
   * @param roster the session's view of the match
   * @param clock the source of the time of each request and of the cooldown
   * @param killCooldownSec how long a killer has to wait after a kill, in seconds
   * @param validator the rules a kill has to satisfy; the built-in rules only by default
   * @param killDistancePx how close the killer has to be, in pixels
   * @param shields the ghost shields a legal kill can hit; none by default
   */
  constructor(
    host: SessionHost,
    roster: KillRoster,
    clock: Clock,
    killCooldownSec: number,
    validator: KillValidator = new KillValidator(),
    killDistancePx: number = KILL_DISTANCE_PX,
    shields?: KillShields,
  ) {
    this._host = host;
    this._roster = roster;
    this._clock = clock;
    this._killCooldownSec = killCooldownSec;
    this._validator = validator;
    this._killDistancePx = killDistancePx;
    this._shields = shields;
  }

  /**
   * Judges a kill request and, if it is legal, carries it out.
   *
   * @param killerID the player who wants to kill
   * @param victimID the player they want to kill
   * @returns what changed, for the session to announce
   * @throws InvalidParametersError if the kill is not legal; nothing has changed then
   */
  public kill(killerID: PlayerID, victimID: PlayerID): KillResult {
    const nowMs = this._clock.now();
    const context: KillContext = {
      inPlayPhase: this._roster.inPlayPhase(),
      killerID,
      victimID,
      killerLocation: this._host.estimatedLocationOf(killerID),
      victimLocation: this._host.estimatedLocationOf(victimID),
      nowMs,
      killCooldownEndsAtMs: this._roster.killCooldownEndsAtOf(killerID),
      killDistancePx: this._killDistancePx,
      livingPlayerIDs: this._roster.livingPlayerIDs(),
      impostorIDs: this._roster.impostorIDs(),
      ventingPlayerIDs: this._roster.ventingPlayerIDs?.(),
    };
    this._validator.validate(context);

    const killCooldownEndsAtMs = nowMs + this._killCooldownSec * 1000;
    // A ghost shield stops a legal kill: nobody dies and nobody moves, but the kill is used up,
    // so the killer's cooldown starts just as after a kill (Kush's rule, Nov 10).
    if (this._shields?.breakIfShielded(victimID, nowMs)) {
      this._roster.setKillCooldownEndsAt(killerID, killCooldownEndsAtMs);
      return { victimID, killerID, killCooldownEndsAtMs, shielded: true };
    }

    // A copy, so a later change to the host's answer cannot move a body the roster holds
    const body: KillBody = { playerID: victimID, location: { ...context.victimLocation } };
    this._roster.markDead(victimID);
    this._roster.addBody(body);
    this._roster.setKillCooldownEndsAt(killerID, killCooldownEndsAtMs);
    // Only x and y: the killer keeps the way they were facing
    this._host.forceMove(killerID, { x: body.location.x, y: body.location.y }, 'KILL');
    this._host.resyncPositions();
    return { victimID, killerID, body, killCooldownEndsAtMs, shielded: false };
  }
}
