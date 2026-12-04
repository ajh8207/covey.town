// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Everything the ship sounds like for this player, driven by the ship scene: the ambience, this
// player's footsteps, the kill pop-up and the killer's slash, the task screens, the lobby door,
// the role reveal, the meeting alarm and the game-over sting. The rules live in the pure helpers
// next to it; this class only connects them to the scene and the sound board.
//
// Privacy: only the visual-task and vent sounds are heard by other players, and only through the
// events the server already sends to exactly the players allowed to see them. Everything else
// here plays in this browser alone.
import Phaser from 'phaser';
import { AmbienceScheduler } from './AmbienceScheduler';
import { FloorRoom, FootstepTracker, surfaceAt } from './Footsteps';
import { POPUP_CUES, VictimKillSounds } from './KillSounds';
import { ChangeWatch, MatchCueWatch } from './MatchCues';
import SoundBoard, { PlayOptions, SoundHandle } from './SoundBoard';
import { AMBIENCE_LOOPS, CueName, revealCues, stepCues } from './SoundCues';
import { SoundSpot } from './SoundFalloff';
import { KillName } from '../crew/CrewLook';
import { ImpostorRole } from '../../../types/CoveyTownSocket';

/** How long the ambience bed takes to fade in, in milliseconds. */
const BED_FADE_IN_MS = 2500;

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/**
 * How long after a role reveal the lobby door shutting stays unheard, in milliseconds. The door
 * shuts in the same update that starts the match, under the full-screen reveal card, and its slam
 * would land on the reveal's hit.
 */
const REVEAL_HUSH_MS = 4000;

/** The parts of the match the soundscape listens to (the session controller has them all). */
export interface MatchSource {
  readonly status?: string;
  readonly meetingPhase?: string;
  readonly bodies: ReadonlyArray<unknown>;
  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. The role
  // comes in this player's private update, a separate message from the game update, so the
  // soundscape listens for both before it plays the reveal.
  /** This player's own secret role, once the server has sent it */
  readonly myRole?: ImpostorRole;
  addListener(event: 'gameUpdated' | 'roleChanged', listener: () => void): unknown;
  removeListener(event: 'gameUpdated' | 'roleChanged', listener: () => void): unknown;
}

/** A task screen, as the soundscape sees it. */
export interface TaskState {
  readonly isOpen: boolean;
  readonly isCompleted: boolean;
}

/** The kill pop-up while it plays, as the soundscape sees it. */
export interface PopupState {
  /** Milliseconds since its kill animation started; negative until it has */
  readonly killElapsedMs: number;
}

/** What the scene tells the soundscape every frame. */
export interface SoundFrame {
  /** Where this player's feet are, in map pixels */
  feet: SoundSpot;
  /** The walk clock's landing count (CrewFigure.stepCount) */
  stepCount: number;
  /** False while this player floats as a ghost or is hidden in a vent */
  grounded: boolean;
  /** This player's own kill pop-up, while it plays */
  popup?: PopupState;
  /** Which kill that pop-up plays */
  popupKill: KillName;
  /** Every task screen this player can open */
  tasks: ReadonlyArray<TaskState>;
}

/** The ship's sounds for one visit to the ship scene. */
export default class ShipSoundscape {
  private readonly _scene: Phaser.Scene;

  private readonly _board: SoundBoard;

  private readonly _rooms: ReadonlyArray<FloorRoom>;

  private readonly _footsteps = new FootstepTracker();

  private readonly _matchCues = new MatchCueWatch();

  private readonly _door = new ChangeWatch<boolean>();

  /** Each task's open and finished state last frame. */
  private readonly _taskStates = new Map<TaskState, { open: boolean; done: boolean }>();

  /** The scans of the MedBay scanner playing now, by who is scanning. */
  private readonly _scans = new Map<string, SoundHandle>();

  private _ambience?: AmbienceScheduler;

  private _popup?: PopupState;

  private _killSounds?: VictimKillSounds;

  /** The scene time the last role reveal played at, if one has. */
  private _revealedAt?: number;

  /**
   * Starts the ship's sounds for this scene and stops them all when it shuts down.
   *
   * @param scene the ship scene
   * @param board the scene's sound board
   * @param rooms every room and hallway outline, for the floor under this player's feet
   * @param match the match, for the role reveal, the meeting alarm and the game-over sting
   */
  constructor(
    scene: Phaser.Scene,
    board: SoundBoard,
    rooms: ReadonlyArray<FloorRoom>,
    match: MatchSource | undefined,
  ) {
    this._scene = scene;
    this._board = board;
    this._rooms = rooms;
    if (match) {
      const onUpdate = () =>
        this._matchCues
          .observe({
            status: match.status,
            meetingPhase: match.meetingPhase,
            bodyCount: match.bodies.length,
            role: match.myRole,
          })
          .forEach(cue => this._playMatchCue(cue));
      onUpdate();
      match.addListener('gameUpdated', onUpdate);
      match.addListener('roleChanged', onUpdate);
      scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
        match.removeListener('gameUpdated', onUpdate);
        match.removeListener('roleChanged', onUpdate);
      });
    }
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this._scans.forEach(scan => scan.stop());
      this._scans.clear();
    });
  }

  /**
   * Moves the sounds on by one frame: the ambience, a footstep if a foot just landed, the kill
   * pop-up's cues, and the task screens opening, closing and finishing.
   *
   * @param frame what the scene knows this frame
   */
  public update(frame: SoundFrame): void {
    this._updateAmbience();
    if (this._footsteps.landed(frame.stepCount, frame.grounded)) {
      this._board.play(stepCues[surfaceAt(frame.feet, this._rooms)]);
    }
    this._updateKillPopup(frame.popup, frame.popupKill);
    frame.tasks.forEach(task => this._updateTask(task));
  }

  /**
   * Plays a cue where it happens on the map: it fades with this player's distance from there.
   *
   * @param cue the cue
   * @param spot where it happens, in map pixels
   */
  public playAt(cue: CueName, spot: SoundSpot): void {
    this._board.play(cue, { at: spot });
  }

  /**
   * Plays a cue for this player alone, with no place on the map.
   *
   * @param cue the cue
   * @param options its pitch or pan
   */
  public play(cue: CueName, options?: PlayOptions): void {
    this._board.play(cue, options);
  }

  /** The killer's slash as they snap onto their victim (their own kill only). */
  public killerSlash(): void {
    this._board.play('killSlash');
  }

  /**
   * Plays the lobby door opening or shutting, only when it changes: never on the first look, so
   * a player arriving mid-match does not hear it shut, and not shutting under the role reveal.
   *
   * @param closed whether the door is shut now
   * @param known false until the match's status is known
   * @param spot where the door is
   */
  public lobbyDoor(closed: boolean, known: boolean, spot: SoundSpot | undefined): void {
    const hushed =
      closed &&
      this._revealedAt !== undefined &&
      this._scene.time.now - this._revealedAt < REVEAL_HUSH_MS;
    if (this._door.changed(closed, known) && spot && !hushed) {
      this.playAt(closed ? 'doorClose' : 'doorOpen', spot);
    }
  }

  /**
   * Starts the MedBay scanner's hum for one player's scan (this player's, or another's that the
   * server showed), replacing any hum already playing for them.
   *
   * @param playerID who is scanning
   * @param spot where the scanner is
   */
  public startScan(playerID: string, spot: SoundSpot): void {
    this.stopScan(playerID);
    const hum = this._board.play('scanHum', { at: spot });
    if (hum) {
      this._scans.set(playerID, hum);
    }
  }

  /**
   * Stops a player's scanner hum, if it plays.
   *
   * @param playerID who was scanning
   */
  public stopScan(playerID: string): void {
    this._scans.get(playerID)?.stop();
    this._scans.delete(playerID);
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Plays a match cue, noting when a role reveal plays so the lobby door does not slam over it.
   *
   * @param cue the cue
   */
  private _playMatchCue(cue: CueName): void {
    if (Object.values(revealCues).includes(cue)) {
      this._revealedAt = this._scene.time.now;
    }
    this._board.play(cue);
  }

  /** Starts the bed once audio is unlocked, and plays the distant one-shots when they are due. */
  private _updateAmbience(): void {
    if (!this._board.ready) {
      return;
    }
    const now = this._scene.time.now;
    if (!this._ambience) {
      // One bed per board: the board stops it when the scene shuts down, so it never stacks.
      // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. The bed
      // is two loops (the dungeon and the ship hum under it), started together.
      AMBIENCE_LOOPS.forEach(cue => this._board.loop(cue, BED_FADE_IN_MS));
      this._ambience = new AmbienceScheduler(Math.random, now);
      return;
    }
    const due = this._ambience.due(now);
    if (due) {
      this._board.play(due.cue, { pan: due.pan });
    }
  }

  /**
   * Plays the victim's pop-up sounds: the sting as a new pop-up appears, then each kill cue as
   * the kill's frames reach it.
   *
   * @param popup this player's pop-up, while it plays
   * @param kill which kill it plays
   */
  private _updateKillPopup(popup: PopupState | undefined, kill: KillName): void {
    if (popup !== this._popup) {
      this._popup = popup;
      this._killSounds = popup ? new VictimKillSounds(kill) : undefined;
      if (popup) {
        POPUP_CUES.forEach(cue => this._board.play(cue));
      }
    }
    if (popup && this._killSounds) {
      this._killSounds.due(popup.killElapsedMs).forEach(cue => this._board.play(cue));
    }
  }

  /**
   * Plays a task screen opening, closing or being finished.
   *
   * @param task the task
   */
  private _updateTask(task: TaskState): void {
    const before = this._taskStates.get(task);
    const now = { open: task.isOpen, done: task.isCompleted };
    this._taskStates.set(task, now);
    if (!before) {
      return;
    }
    if (now.done && !before.done) {
      this._board.play('taskSuccess');
    }
    if (now.open && !before.open) {
      this._board.play('panelOpen');
    } else if (!now.open && before.open && !now.done) {
      this._board.play('panelClose');
    }
  }
}
