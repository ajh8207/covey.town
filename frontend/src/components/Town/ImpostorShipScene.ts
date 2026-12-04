// LLM link: https://chatgpt.com/share/6ad40bf8-6d2c-83ea-bf68-7a6772cb09c6
import Phaser from 'phaser';
import TownController from '../../classes/TownController';
import UnlockManifoldsTask from '../../classes/impostor/tasks/UnlockManifoldsTask';
import FixWiringTask from '../../classes/impostor/tasks/FixWiringTask';
import DownloadDataTask from '../../classes/impostor/tasks/DownloadDataTask';
import ReactorTask from '../../classes/impostor/tasks/ReactorTask';
import FuelTask from '../../classes/impostor/tasks/FuelTask';
import GarbageTask, { garbageTexture } from '../../classes/impostor/tasks/GarbageTask';
import SwipeCardTask from '../../classes/impostor/tasks/SwipeCardTask';
import LightsTask from '../../classes/impostor/tasks/LightsTask';
import AlignTask from '../../classes/impostor/tasks/AlignTask';
import GyroTask from '../../classes/impostor/tasks/GyroTask';
import ShieldsTask from '../../classes/impostor/tasks/ShieldsTask';
import DivertPowerTask from '../../classes/impostor/tasks/DivertPowerTask';
import AcceptPowerTask from '../../classes/impostor/tasks/AcceptPowerTask';
import AsteroidsTask from '../../classes/impostor/tasks/AsteroidsTask';
import ChartTask from '../../classes/impostor/tasks/ChartTask';
import O2FilterTask from '../../classes/impostor/tasks/O2FilterTask';
import DistributorTask from '../../classes/impostor/tasks/DistributorTask';
import SampleTask from '../../classes/impostor/tasks/SampleTask';
import ScanTask, { SCAN_DURATION_MS, drawScanRings } from '../../classes/impostor/tasks/ScanTask';
import O2KeypadTask from '../../classes/impostor/tasks/O2KeypadTask';
import { newO2Code } from '../../classes/impostor/tasks/O2KeypadEngine';
import { ShipTask } from '../../classes/impostor/tasks/ShipTask';
import { preloadTaskPanelFrame } from '../../classes/impostor/tasks/TaskPanelFrame';
// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import SightMask, { applySightMask, fullSight } from '../../classes/impostor/vision/SightMask';
import { sightRadiiFor } from '../../classes/impostor/vision/VisionFog';
import VisionFogLayer from '../../classes/impostor/vision/VisionFogLayer';
import WallMap from '../../classes/impostor/vision/WallMap';
import {
  EDGE_RANGE,
  StationSpot,
  assignedPowerRoom,
  distanceToStation,
  stationInReach,
  stationsToDo,
  usableStations,
} from '../../classes/impostor/highlights/StationReach';
import ImpostorSessionController from '../../classes/interactable/ImpostorSessionController';
import { isImpostorArea } from '../../types/TypeUtils';
import TownGameScene from './TownGameScene';
import { isPageScrollKey } from './gameFullscreen';
import CrewFigure, { preloadCrewFigure } from '../../classes/impostor/crew/CrewFigure';
import { lookOf } from '../../classes/impostor/cosmetics/CosmeticsCatalogue';
import { preloadCosmeticArt } from '../../classes/impostor/cosmetics/CosmeticTextures';
import { killGapMapPx, preloadCrewKills } from '../../classes/impostor/crew/CrewKill';
import KillPopup, {
  freeSharpKill,
  preloadKillFloors,
  prepareKillPopup,
} from '../../classes/impostor/crew/KillPopup';
import { RoomOutline, floorRoomOutlines, killRoom } from '../../classes/impostor/crew/KillRoom';
import CrewDeath, { preloadCrewDeath } from '../../classes/impostor/crew/CrewDeath';
import ActionHud, {
  ACTION_BUTTON_GAP,
  preloadActionHud,
} from '../../classes/impostor/hud/ActionHud';
import {
  KILL_RANGE_PX,
  PROTECT_RANGE_PX,
  REPORT_RANGE_PX,
  actionHudView,
  nearestInRange,
} from '../../classes/impostor/hud/ActionHudState';
import {
  KIT_BODY_FONT,
  KIT_DISPLAY_FONT,
  KIT_PILL_CAP,
  KIT_STRIP_HEIGHT,
  bakeTexture,
  preloadKitFrames,
  smoothKitFrames,
} from '../../classes/impostor/hud/KitStyle';
import LobbyCounter from '../../classes/impostor/hud/LobbyCounter';
import ShipMap from '../../classes/impostor/hud/ShipMap';
import {
  BlueprintShape,
  blueprintShapes,
  roomHeadcounts,
  roomOfPoint,
  taskMarkers,
} from '../../classes/impostor/hud/ShipBlueprint';
import TaskHud, { TaskHudView } from '../../classes/impostor/hud/TaskHud';
import { taskBarShare, taskLines } from '../../classes/impostor/hud/TaskHudState';
import { hasLeftLobby, isLobbyStatus, lobbyUi } from '../../classes/impostor/hud/LobbyUi';
import { crewProfiles } from '../../classes/impostor/crew/CrewProfile';
import { nameTagColour } from '../../classes/impostor/crew/NameTag';
import RemoteCrew, { addNameTag } from '../../classes/impostor/crew/RemoteCrew';
import CameraMonitor from '../../classes/impostor/cameras/CameraMonitor';
import {
  MONITOR_DESK_NAME,
  MONITOR_DESK_REACH_PX,
} from '../../classes/impostor/cameras/SecurityCameras';
import WallCameras from '../../classes/impostor/cameras/WallCameras';
import {
  VentNode,
  findNearestVent,
  getConnectedVents,
  getVentNode,
} from '../../classes/impostor/VentNetwork';
import {
  SHIELD_DURATION_MS,
  showShieldBreak,
  showShieldBubble,
} from '../../classes/impostor/crew/ShieldEffects';
import {
  MapBox,
  crewToDraw,
  lobbyFloor,
  lobbySpawnArea,
  LobbySpawnArea,
  randomLobbySpot,
  shipLocation,
  shouldSendShipLocation,
} from '../../classes/impostor/crew/ShipMotion';
import {
  ghostFits,
  ghostPosition,
  MapPoint,
  ShipInterior,
} from '../../classes/impostor/crew/ShipInterior';
import {
  ForceMovePayload,
  ImpostorTask,
  ImpostorTaskEffect,
  ImpostorVentEffect,
  ImpostorVisualTask,
  PlayerLocation,
} from '../../types/CoveyTownSocket';
import {
  CREW_COLOURS,
  CrewTuning,
  GHOST_BOB_PX,
  GHOST_HOVER_PX,
  KillName,
  TuningStep,
  crewColour,
  defaultTuning,
  pickKill,
  tune,
} from '../../classes/impostor/crew/CrewLook';
// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. Ship sounds.
import SoundBoard, { preloadShipSounds } from '../../classes/impostor/audio/SoundBoard';
import ShipSoundscape from '../../classes/impostor/audio/ShipSoundscape';
import MuteButton from '../../classes/impostor/audio/MuteButton';
// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. Vents.
import VentFx, { preloadVentArt } from '../../classes/impostor/ventfx/VentFx';
import {
  VENT_JUMP_MS,
  VENT_KEY_GRACE_MS,
  VENT_TRAVEL_MS,
  isVentTrip,
  standsOnVent,
  ventForNumber,
  ventInDirection,
} from '../../classes/impostor/ventfx/VentMotion';
import { browserStore } from '../../classes/impostor/audio/SoundSettings';

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
/**
 * How fast the player walks in the ship, in map pixels per second, the same on every screen
 * (Kush's choice, Nov 7). The server's SHIP_MOVEMENT_SPEED_PX_PER_S in
 * townService/src/town/impostor/movement/MovementSpeeds.ts must stay equal to it.
 */
export const SHIP_MOVEMENT_SPEED_PX_PER_S = defaultTuning.speedPxPerS;

/** Physics steps per second. Fixed, so movement does not depend on the screen's refresh rate. */
const PHYSICS_STEPS_PER_S = 60;

/** One physics step, in milliseconds. */
const PHYSICS_STEP_MS = 1000 / PHYSICS_STEPS_PER_S;

/** Most physics steps run in one frame, so a long stall does not freeze the game catching up. */
const MAX_STEPS_PER_FRAME = 5;

/**
 * How fast the player walks in the ship, as a Matter velocity (pixels per physics step). Named so
 * the server-side speed check (DS-6) can be given the same limit.
 */
export const SHIP_MOVEMENT_SPEED = SHIP_MOVEMENT_SPEED_PX_PER_S / PHYSICS_STEPS_PER_S;

/** How far below the physics body's centre the feet are: the bottom of the 72 x 78 collider. */
const FEET_BELOW_BODY = 39;

/** Half the player's collider width (72 px): how far a ghost's drawing reaches to each side. */
const GHOST_HALF_WIDTH_PX = 36;

const HUD_FONT = KIT_BODY_FONT;
const HUD_RES = 3;

/** How see-through this player's figure is once they are a ghost. */
const GHOST_ALPHA = 0.45;

/** Camera zoom of the ship view: the whole 8842 px wide ship is shown at this scale. */
const SHIP_ZOOM = 0.4;

/** Height of the base view in pixels (the same value as VIEW_HEIGHT in TownMap). */
const BASE_VIEW_HEIGHT = 600;

/** Most pixels the sharp ship view may use, as a multiple of the base 600 px view height. */
const MAX_RENDER_SCALE = 2;

/** The clock painted on the lobby's back wall, in map pixels: the lobby's punch clock. */
const PUNCH_CLOCK_X = 4900;
const PUNCH_CLOCK_Y = 160;

/** How close the player must stand to use the punch clock, in map pixels. */
const PUNCH_CLOCK_REACH = 240;

/** The list of bodies outside a match: always this same empty list. */
const NO_BODIES: ImpostorSessionController['bodies'] = [];

const HIGHLIGHT_PATH = '/assets/ui/highlights';

const HIGHLIGHT_MANIFEST_KEY = 'station-highlights';

/** One entry of highlights.json: a station's outline image and its top-left corner (map px). */
interface HighlightEntry {
  station: string;
  file: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /**
   * The part of the drawing this station is used from, when one sprite holds two stations (the
   * helm: screen on top for Chart Course, wheel below for Stabilize Steering). Map pixels.
   */
  reach?: { x: number; y: number; width: number; height: number };
}

/** Size of the emergency button, in base view pixels (it grows with the sharp view). */
const EMERGENCY_BUTTON_SIZE = 110;

/** Gap between the emergency button and the view's bottom right corner, in base view pixels. */
const EMERGENCY_BUTTON_MARGIN = 24;

/**
 * How close (map pixels) to the middle of the emergency button the player must be. The button sits
 * in the middle of the meeting table (radius 192), so this is the table's edge plus a step.
 */
const EMERGENCY_REACH = 340;

/** How many pieces of garbage fly out of the Storage hatch when it is emptied. */
const GARBAGE_BURST = 12;

/** Where the hull cannon sits: its mount overlaps the Weapons room's east hull edge (map px). */
const hullCannon = { x: 7334, y: 1984 };

/** How far the cannon's beams reach into space, in map pixels. */
const BEAM_LENGTH = 2600;

/** How long an auto-walk may take before it gives up, in milliseconds. */
const AUTO_WALK_LIMIT_MS = 3000;

/** Stations that fix a sabotage rather than hold a task: they never count as finished tasks. */
const sabotageFixes: ReadonlySet<string> = new Set([
  'SabotageLights',
  'O2KeypadO2',
  'O2KeypadAdmin',
]);

/** The light yellow glow of anything usable in reach: task stations and the admin table. */
const USABLE_GLOW = 0xffff88;

/** The leave button's size, in its own drawing pixels (scaled like the other HUD pieces). */
const LEAVE_BUTTON_WIDTH = 330;
const LEAVE_BUTTON_HEIGHT = 64;

/** No sabotage is on, so no repair station may be used. */
const noSabotageFixes: ReadonlySet<string> = new Set();

/** Width and height of the E key hint, in map pixels. */
const KEY_HINT_SIZE = 54;

/** The transparent margin around each outline image (PAD in the art repo's highlights.py). */
const OUTLINE_MARGIN = 40;

export default class ImpostorShipScene extends Phaser.Scene {
  /**
   * Creates the impostor ship scene with the key `impostorShip`.
   */
  constructor() {
    super({
      key: 'impostorShip',
      physics: {
        matter: {
          gravity: { x: 0, y: 0 },
          debug: false,
          // update() steps the physics itself, at a fixed 60 steps a second (_stepPhysics).
          autoUpdate: false,
        },
      },
    });
  }

  private _townController!: TownController;

  private _sessionController?: ImpostorSessionController;

  private _unlockManifoldsTask!: UnlockManifoldsTask;

  private _player!: Phaser.Physics.Matter.Sprite;

  /** Every task station on the map, by name and position. */
  private _stations: StationSpot[] = [];

  /** Each station's glow outline, shown only while this player may use it and is in reach. */
  private readonly _highlights = new Map<string, Phaser.GameObjects.Image>();

  /** The station this player may use and is standing near, if any. */
  private _stationInReach?: StationSpot;

  private _spawnX = 0;

  private _spawnY = 0;

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /** Where a boarding crewmate may appear: the lobby's wooden floor, off the benches. */
  private _lobbySpawnArea?: LobbySpawnArea;

  private _lastGameStatus?: string;

  /** Whether this player was in the lobby's crew at the last lobby update. */
  private _wasLobbyPlayer = false;

  /**
   * The Matter body for the lobby doorway (Task DS-3: "Lobby door closes when a game
   * starts and opens when it ends"). Active only during an active match (IN_PROGRESS)
   * to seal the inactive spawn/lobby room from the ship.
   */
  private _lobbyDoorBody?: MatterJS.BodyType;

  /** Graphic representation of the closed lobby blast door during matches. */
  private _lobbyDoorGraphic?: Phaser.GameObjects.Graphics;

  /** Tracks whether the lobby door is currently closed/collidable (true during IN_PROGRESS). */
  private _isLobbyDoorClosed?: boolean;

  /** HUD button that calls a meeting; it pops up only at the emergency button table. */
  private _emergencyButton!: Phaser.GameObjects.Image;

  /** Where the emergency button is (the middle of its map object), if the map has one. */
  private _emergencySpot?: StationSpot;

  /** Whether the emergency button is popped up (the player is at the table). */
  private _emergencyButtonShown = false;

  /** The Kill and Report buttons in the bottom right corner. */
  private _actionHud!: ActionHud;

  /** True while a kill or report is on its way to the server, so a double press sends one. */
  private _actionPending = false;

  /** The bodies the server says are on the floor, drawn by the dead player's ID. */
  private readonly _bodies = new Map<string, CrewDeath>();

  /** True once this player has died in the match (not a dev test): they walk as a ghost. */
  private _isGhost = false;

  /** The map's size in map pixels; a ghost drifting through walls stays inside it. */
  private _mapSize = { width: 0, height: 0 };

  /** The inside of the ship's outer line, which a ghost may not leave. */
  private _shipInterior?: ShipInterior;

  /** The ghost's last position inside the ship, to slide back to when a move takes it out. */
  private _ghostSpot?: MapPoint;

  /** Every room and hallway outline, for the M map and the rooms named in the task list. */
  private _blueprint: BlueprintShape[] = [];

  /** The task bar and this player's task list, in a match. */
  private _taskHud?: TaskHud;

  /** The task HUD's view, and what it was worked out from (so it is redone only on a change). */
  private _taskHudView?: TaskHudView;

  private _taskHudFrom: unknown[] = [];

  /** The ship map opened with M. */
  private _shipMap?: ShipMap;

  /** The leave button always on screen, bottom left. */
  private _leaveButton?: Phaser.GameObjects.Container;

  /** The map table in Admin, which opens the admin map (its collider on the ship map). */
  private _adminTable?: MapBox;

  /** The last stopped kill whose shield this Impostor has seen shatter (see _showShieldBreaks). */
  private _shieldBreakSeen?: number;

  /** The admin table's light yellow glow, shown while this player can use it. */
  private _adminGlow?: Phaser.GameObjects.Image;

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /** The vents on the map, their animations and the travel arrows (DS-5). */
  private _ventFx?: VentFx;

  /** The ship's painted background, the one thing the security monitor's pictures always show. */
  private _shipBackground?: Phaser.GameObjects.Image;

  /** The monitor desk in Security (its collider on the ship map), where the cameras are watched. */
  private _securityDesk?: MapBox;

  /** The monitor desk's glow, shown while this player can sit down at it. */
  private _securityGlow?: Phaser.GameObjects.Image;

  /** The four wall cameras and their red lights. */
  private _wallCameras?: WallCameras;

  /** The four live pictures, on the screen while this player watches the cameras. */
  private _cameraMonitor?: CameraMonitor;

  /** Set when this player puts the monitors away, so they stay away until the server agrees. */
  private _monitorPutAway = false;

  /** Where this player stood when the server snapped them onto a vent to go in. */
  private _ventEnterFrom?: { x: number; y: number };

  /** Until when (scene ms) this player's own figure stays hidden for a vent jump. */
  private _ownVentHideUntil = 0;

  /** When this player last went into a vent (scene ms), to ignore keys still held then. */
  private _ventEnteredAt = 0;

  /** Whether the vent code hid this player's own figure, so it shows it again (and only then). */
  private _ownVentHidden = false;

  /** Cache key so the travel arrows are rebuilt only when `currentVentID` changes. */
  private _lastVentArrowKey = '';

  /** Tracks the previous frame's `currentVentID` to trigger enter/exit vent animations. */
  private _lastVentID?: string;

  /** Other crewmates' scans playing now: the light around each, and when it stops on its own. */
  private readonly _othersScans = new Map<
    string,
    { beam: Phaser.GameObjects.Graphics; endsAt: number }
  >();

  /** True while the pop-up for this player's own death in the match is playing. */
  private _realDeathPlaying = false;

  /** This player's name, floating above their figure, with the text and colour it now shows. */
  private _nameTag?: Phaser.GameObjects.Text;

  private _nameTagText = '';

  private _nameTagColour = '';

  /** The emergency button's pop animation, from 0 (hidden) to 1 (full size); tweened. */
  private readonly _emergencyPop = { value: 0 };

  /** Every task this client can open, one per station that has a task screen. */
  private _tasks: ShipTask[] = [];

  /** Stations whose finished task is already reported (or was finished outside a match). */
  private readonly _reportedTasks = new Set<string>();

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Finished tasks the server refused (out of range, or a meeting started first). They are sent
   * again only while the player stands at that station, not every frame from anywhere.
   */
  private readonly _refusedTasks = new Set<string>();

  /** Where each station's outline is (map px), so the E hint can sit just above it. */
  private readonly _highlightEntries = new Map<string, HighlightEntry>();

  /**
   * The code of the current O2 sabotage, shared by both O2 keypads and fixed for the whole
   * sabotage. Until the sabotage system (Nick) exists there is one code per ship visit; that
   * system should set a new one with newO2Code() each time an O2 sabotage starts.
   */
  private _o2Code = newO2Code();

  /** The laser cannon on the outside of the Weapons hull. */
  private _hullCannon?: Phaser.GameObjects.Container;

  /** Where the player is being walked to before a task starts (the scanner pad), if anywhere. */
  private _autoWalk?: { x: number; y: number; task: ShipTask; giveUpAt: number };

  /** A small "E" key cap shown above the station in reach. */
  private _keyHint!: Phaser.GameObjects.Container;

  private _interactKey!: Phaser.Input.Keyboard.Key;

  private _keys!: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
  };

  private _lobbyHUD?: Phaser.GameObjects.Container;

  private _leaveConfirmDialog?: Phaser.GameObjects.Container;

  private _isPausedForDialog = false;

  /** How many times more pixels than the base view the ship view has (1 = the base 600 px). */
  private _renderScale = 1;

  /** Resolution for HUD text: it is drawn at its on-screen size so it is not resampled. */
  private _textResolution = HUD_RES;

  private _isLeaving = false;

  private _gameUpdatedListener?: () => void;

  private _toastNotice?: Phaser.GameObjects.Container;

  /** The player drawn as the crew figure, over the invisible physics sprite. */
  private _crew?: CrewFigure;

  /** The other crewmates aboard, drawn where the server says they are. */
  private _remoteCrew?: RemoteCrew;

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /** The tint outside this player's sight while they are alive in a match (EX-13). */
  private _visionFog?: VisionFogLayer;

  /** What this player can see of the others and the bodies, drawn through it (EX-13). */
  private _sightMask?: SightMask;

  /** The walls that block sight, from the map's Collision layer (EX-9). */
  private _sightWalls?: WallMap;

  /** This player's ship position now, which the movement heartbeat resends while walking. */
  private _shipLocation?: PlayerLocation;

  /** The ship position sent last; undefined while this player is not aboard. */
  private _lastSentShip?: PlayerLocation;

  /** The stations allowed in the match (see _allowedStations), and the task list they came from. */
  private _allowed: ReadonlySet<string> = new Set();

  private _allowedFrom?: ReadonlyArray<ImpostorTask>;

  /** Walk animation, size and speed; dev keys can change them live. */
  private _tuning: CrewTuning = { ...defaultTuning };

  /** The direction the player is pressing (or auto-walking). */
  private _walkIntent = { x: 0, y: 0 };

  /** Time not yet simulated by the fixed-step physics, in milliseconds. */
  private _physicsBacklogMs = 0;

  /** The victim's kill pop-up while it plays (dev test for now). */
  private _killPopup?: KillPopup;

  /** The outlines of the rooms with a floor, to pick the kill pop-up's background. */
  private _killRooms: RoomOutline[] = [];

  /** The kill this player sees if killed: chosen on boarding and loaded in the background. */
  private _victimKill: KillName = pickKill(Math.random());

  /** Death drops and the bodies they leave. */
  private _deaths: CrewDeath[] = [];

  /** True once this player has been killed (dev test): they stay down as a body. */
  private _selfDead = false;

  private _meetingSeats: { name: string; x: number; y: number }[] = [];

  /** The crew counter in the top left corner; its container is _lobbyHUD. */
  private _lobbyCounter?: LobbyCounter;

  /** The glow around the punch clock and the label above it, shown while the lobby is. */
  private _clockGlow?: Phaser.GameObjects.Image;

  /** The server's list of bodies that was drawn last, so an unchanged list is not gone over. */
  private _bodiesSeen?: ImpostorSessionController['bodies'];

  private _clockLabel?: Phaser.GameObjects.Text;

  private _isSettingsModalOpen = false;

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /** The ship's sounds for this player (ambience, footsteps, kills, tasks, doors, alarms). */
  private _soundscape?: ShipSoundscape;

  /** The speaker button that mutes the ship, next to the leave button. */
  private _muteButton?: MuteButton;

  /**
   * Initializes the scene with the existing town controller.
   *
   * @param data - The data passed when launching the scene,
   * including the town controller instance and optional session controller.
   */
  init(data: {
    townController: TownController;
    sessionController?: ImpostorSessionController;
  }): void {
    this._townController = data?.townController;
    this._sessionController = data?.sessionController;
    if (!this._sessionController && this._townController) {
      this._sessionController = this._townController.gameAreas.find(c =>
        isImpostorArea(c.toInteractableAreaModel()),
      ) as ImpostorSessionController | undefined;
    }
  }

  /**
   * Preloads the assets needed for the impostor ship scene, including
   * the Skeld background image and the tilemap JSON file.
   */
  preload(): void {
    this.load.image('skeld-bg', '/assets/ship/The_Skeld_map.jpg');
    preloadVentArt(this);
    this.load.tilemapTiledJSON('skeld-map', '/assets/maps/skeld.json');
    UnlockManifoldsTask.preload(this);
    preloadTaskPanelFrame(this);
    FixWiringTask.preload(this);
    DownloadDataTask.preload(this);
    ReactorTask.preload(this);
    FuelTask.preload(this);
    GarbageTask.preload(this);
    SwipeCardTask.preload(this);
    LightsTask.preload(this);
    AlignTask.preload(this);
    GyroTask.preload(this);
    ShieldsTask.preload(this);
    DivertPowerTask.preload(this);
    AcceptPowerTask.preload(this);
    AsteroidsTask.preload(this);
    ChartTask.preload(this);
    O2FilterTask.preload(this);
    DistributorTask.preload(this);
    SampleTask.preload(this);
    O2KeypadTask.preload(this);
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. Station
    // outlines (made by the art repo's ship render from the same sprites) and the emergency button.
    this.load.json(HIGHLIGHT_MANIFEST_KEY, `${HIGHLIGHT_PATH}/highlights.json`);
    this.load.once(
      `filecomplete-json-${HIGHLIGHT_MANIFEST_KEY}`,
      (_key: string, _type: string, entries: HighlightEntry[]) => {
        entries.forEach(entry => {
          this.load.image(`highlight-${entry.station}`, `${HIGHLIGHT_PATH}/${entry.file}`);
        });
      },
    );
    preloadCrewFigure(this);
    preloadCosmeticArt(this);
    preloadCrewKills(this);
    preloadCrewDeath(this);
    preloadKillFloors(this);
    this.load.image('hud-use', '/assets/ui/hud/btn_use.png');
    this.load.image('hud-use-disabled', '/assets/ui/hud/btn_use_disabled.png');
    preloadActionHud(this);
    preloadKitFrames(this);
    preloadShipSounds(this);
  }

  /**
   * Creates the impostor ship scene, including the layer and
   * collision boundaries, and ESC key handler.
   *
   * Pressing ESC stops this scene, unpauses the town controller,
   * resumes the town and CoveyBoard scenes
   */
  create(): void {
    if (this._townController.paused) {
      this._townController.unPause();
    }
    this.cameras.main.setBackgroundColor('#30343b');
    this._unlockManifoldsTask = new UnlockManifoldsTask(this, () => {
      this._sessionController?.completeTask('UnlockManifolds').catch(err => {
        console.error('Error completing task:', err);
      });
    });
    const map = this.make.tilemap({ key: 'skeld-map' });
    // Display the complete map as one image.
    const background = this.add.image(0, 0, 'skeld-bg').setOrigin(0, 0);
    this._shipBackground = background;
    // AI assistance: written with Claude Code, prompted by Kush. The game config has
    // pixelArt: true, which forces nearest-neighbour sampling and a CSS 'pixelated' canvas. The
    // ship is smooth painted art shown at zoom 0.4, so sample it with linear filtering and let the
    // browser smooth the canvas, then undo both on shutdown.
    this.textures.get('skeld-bg').setFilter(Phaser.Textures.FilterMode.LINEAR);
    this.textures.get('atlas').setFilter(Phaser.Textures.FilterMode.LINEAR);
    const gameCanvas = this.game.canvas;
    gameCanvas.style.imageRendering = 'auto';

    // Sharp view: the base view is only 600 px tall and the browser stretches it to the window,
    // which blurs everything, and text drawn at "full size" and shrunk by the camera zoom is
    // resampled badly. Ask TownMap for a view with about one canvas pixel per screen pixel
    // (renderScale), zoom the camera by the same factor so the same part of the ship is shown, and
    // draw text at its on-screen size (textResolution).
    const mapContainer = document.getElementById('map-container');
    const wantedScale = mapContainer
      ? (mapContainer.clientHeight * window.devicePixelRatio) / BASE_VIEW_HEIGHT
      : 1;
    this._renderScale = Math.min(MAX_RENDER_SCALE, Math.max(1, wantedScale));
    this._textResolution = SHIP_ZOOM * this._renderScale;
    this.game.registry.set('renderScale', this._renderScale);
    this.game.registry.set('textResolution', this._textResolution);
    this.game.events.emit('fitView');
    this.events.once('shutdown', () => {
      this.textures.get('atlas').setFilter(Phaser.Textures.FilterMode.NEAREST);
      gameCanvas.style.imageRendering = 'pixelated';
      this.game.registry.remove('textResolution');
      this.game.registry.set('renderScale', 1);
      this.game.events.emit('fitView');
    });

    // Use the image dimensions for the camera bounds.
    const mapWidth = background.width;
    const mapHeight = background.height;
    this._mapSize = { width: mapWidth, height: mapHeight };
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. Every task
    // station on the map; the one this player may use and is near glows (in this browser only),
    // instead of a "Press [E] to interact" label.
    this._stations = map.objects
      .flatMap(layer => layer.objects)
      .filter(object => object.type === 'TaskStation')
      .filter(object => object.x !== undefined && object.y !== undefined)
      .map(object => ({ name: object.name, x: object.x as number, y: object.y as number }));
    if (!this._stations.some(station => station.name === this._unlockManifoldsTask.objectName)) {
      throw new Error('UnlockManifolds object not found in skeld.json');
    }
    this._tasks = [this._unlockManifoldsTask, ...this._stationTasks()];
    this._createHighlights();
    // Measure reach to each console as drawn: the outline image minus its transparent margin.
    this._stations = this._stations.map(station => {
      const outline = this._highlightEntries.get(station.name);
      return outline
        ? {
            ...station,
            bounds: outline.reach ?? {
              x: outline.x + OUTLINE_MARGIN,
              y: outline.y + OUTLINE_MARGIN,
              width: outline.width - 2 * OUTLINE_MARGIN,
              height: outline.height - 2 * OUTLINE_MARGIN,
            },
          }
        : station;
    });
    this._createKeyHint();
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. The rooms
    // the kill pop-up can show the floor of; the pop-up is made ready now, so dying is smooth.
    this._killRooms = floorRoomOutlines(map.objects.flatMap(layer => layer.objects));
    this._blueprint = blueprintShapes(map.objects.flatMap(layer => layer.objects));
    this._victimKill = pickKill(Math.random());
    prepareKillPopup(this, this._victimKill);
    this.events.once('shutdown', () => freeSharpKill(this, this._victimKill));

    // The emergency button is a polygon on the meeting table; use the middle of its points.
    const emergencyObject = map.objects
      .flatMap(layer => layer.objects)
      .find(object => object.name === 'EmergencyButton');
    if (emergencyObject?.x !== undefined && emergencyObject.y !== undefined) {
      const points = emergencyObject.polygon ?? [{ x: 0, y: 0 }];
      this._emergencySpot = {
        name: 'EmergencyButton',
        x:
          emergencyObject.x +
          points.reduce((sum, point) => sum + (point.x ?? 0), 0) / points.length,
        y:
          emergencyObject.y +
          points.reduce((sum, point) => sum + (point.y ?? 0), 0) / points.length,
      };
    }
    this._createEmergencyButton();
    this._createVents();
    this._createActionHud();
    smoothKitFrames(this, Phaser.Textures.FilterMode.LINEAR);
    this._createHullCannon();
    // Using the original Covey.Town character sprite
    this._player = this.matter.add.sprite(450, 300, 'atlas', 'misa-front');

    this._player.setScale(3);
    // AI assistance: written with Claude Code, prompted by Kush; see docs/ship-art-v2/README.md.
    // The sprite frame is 32 x 64 but the character fills only its bottom 43 rows, so the default
    // body keeps a 63 px empty box above the head and stops players short of north walls. Collide
    // with the lower body only, and draw the sprite so its feet stay on the body.
    this._player.setRectangle(72, 78);
    this._player.setOrigin(0.5, 0.797);
    this._player.setFixedRotation();
    this._player.setFriction(0, 0, 0);
    this._player.setBounce(0);
    // No air drag, so a step moves exactly the set speed (Matter's default drag is 1%).
    this._player.setFrictionAir(0);

    const playerBody = this._player.body as MatterJS.BodyType;
    this.matter.body.setInertia(playerBody, Infinity);

    const spawnObject = map.objects
      .flatMap(layer => layer.objects)
      .find(object => object.name === 'SpawnSeat1');

    if (!spawnObject || spawnObject.x === undefined || spawnObject.y === undefined) {
      throw new Error('SpawnSeat1 object not found in skeld.json');
    }

    this._spawnX = spawnObject.x;
    this._spawnY = spawnObject.y;
    // Boarding crewmates appear at random on the lobby's wooden floor, between the lockers and
    // off the benches (Kush, Nov 11). Without those colliders they spawn on the spawn seat.
    // The colliders are polygons (no width or height of their own), so measure their points.
    const shapes = map.objects.flatMap(layer => layer.objects);
    const pointsOf = (found: typeof shapes[number]): Array<{ x: number; y: number }> => {
      const left = found.x ?? 0;
      const top = found.y ?? 0;
      return found.polygon?.length
        ? found.polygon.map(point => ({ x: left + (point.x ?? 0), y: top + (point.y ?? 0) }))
        : [
            { x: left, y: top },
            { x: left + (found.width ?? 0), y: top + (found.height ?? 0) },
          ];
    };
    const boxOf = (found: typeof shapes[number]): MapBox | undefined => {
      const points = pointsOf(found);
      const xs = points.map(point => point.x);
      const ys = points.map(point => point.y);
      const box = {
        x: Math.min(...xs),
        y: Math.min(...ys),
        width: Math.max(...xs) - Math.min(...xs),
        height: Math.max(...ys) - Math.min(...ys),
      };
      return box.width > 0 && box.height > 0 ? box : undefined;
    };
    const collider = (name: string): MapBox | undefined => {
      const found = shapes.find(o => o.name === name);
      return found ? boxOf(found) : undefined;
    };
    const westLockers = collider('Lobby Lockers West');
    const eastLockers = collider('Lobby Lockers East');
    const benches = [collider('Lobby Bench West'), collider('Lobby Bench East')].filter(
      (bench): bench is MapBox => bench !== undefined,
    );
    this._adminTable = collider('Admin Map Table');
    this._securityDesk = collider(MONITOR_DESK_NAME);
    // AI assistance: written with Claude Code, prompted by Kush. The ship's outer line, from its
    // rooms, hallways and walls, so a ghost never floats out into space.
    const collisionShapes = map.getObjectLayer('Collision')?.objects ?? [];
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    this._sightWalls = WallMap.fromTiledObjects(collisionShapes);
    const hullShapes = [...collisionShapes, ...shapes.filter(o => o.type === 'ShipRoom')]
      .filter(o => (o.polygon?.length ?? 0) >= 3)
      .map(pointsOf);
    this._shipInterior =
      hullShapes.length > 0
        ? new ShipInterior(hullShapes, this._mapSize.width, this._mapSize.height)
        : undefined;
    if (westLockers && eastLockers) {
      const floor = lobbyFloor(
        westLockers,
        eastLockers,
        shapes.filter(o => o.name === 'Wall Face').flatMap(pointsOf),
        shapes
          .filter(o => o.name === 'Wall')
          .map(boxOf)
          .filter((wall): wall is MapBox => wall !== undefined),
      );
      this._lobbySpawnArea = floor ? lobbySpawnArea(floor, benches) : undefined;
    }
    this.resetPlayerToSpawn();
    this._createCrew();

    const meetingObjects = map.objects
      .flatMap(layer => layer.objects)
      .filter(object => object.type === 'MeetingSeat' || object.name.startsWith('MeetingSeat'))
      .sort((a, b) => {
        const numA = parseInt(a.name.replace('MeetingSeat', ''), 10) || 0;
        const numB = parseInt(b.name.replace('MeetingSeat', ''), 10) || 0;
        return numA - numB;
      });
    this._meetingSeats = meetingObjects
      .filter(s => s.x !== undefined && s.y !== undefined)
      .map(s => ({ name: s.name, x: s.x as number, y: s.y as number }));
    // WASD controls.
    const keyboard = this.input.keyboard;
    if (!keyboard) {
      throw new Error('Keyboard input is unavailable');
    }
    this._interactKey = keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.E);
    this._keys = keyboard.addKeys('W,A,S,D') as {
      W: Phaser.Input.Keyboard.Key;
      A: Phaser.Input.Keyboard.Key;
      S: Phaser.Input.Keyboard.Key;
      D: Phaser.Input.Keyboard.Key;
    };
    const collisionLayer = map.getObjectLayer('Collision');

    if (collisionLayer === null) {
      console.warn('Collision layer not found in the tilemap.');
    }

    collisionLayer?.objects.forEach(obj => {
      if (!obj.polygon) {
        console.warn('Collision object does not have a polygon:', obj);
        return;
      }

      const x = obj.x ?? 0;
      const y = obj.y ?? 0;
      const angle = Phaser.Math.DegToRad(obj.rotation ?? 0);
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);

      // Convert Tiled points to rotated world coordinates.
      const vertices = obj.polygon.map(point => {
        const px = point.x ?? 0;
        const py = point.y ?? 0;

        return {
          x: x + px * cos - py * sin,
          y: y + px * sin + py * cos,
        };
      });
      // Calculate the polygon's area centroid.
      let area2 = 0;
      let centroidX = 0;
      let centroidY = 0;

      for (let i = 0; i < vertices.length; i++) {
        const current = vertices[i];
        const next = vertices[(i + 1) % vertices.length];
        const cross = current.x * next.y - next.x * current.y;

        area2 += cross;
        centroidX += (current.x + next.x) * cross;
        centroidY += (current.y + next.y) * cross;
      }

      centroidX /= 3 * area2;
      centroidY /= 3 * area2;

      const body = this.matter.add.fromVertices(
        centroidX,
        centroidY,
        [vertices],
        {
          isStatic: true,
          friction: 0,
          restitution: 0,
        },
        true,
        0.01,
        10,
      );

      if (body) {
        // Align the body's bounding box with the polygon's bounding box
        const xs = vertices.map(v => v.x);
        const ys = vertices.map(v => v.y);
        const expectedCenterX = (Math.min(...xs) + Math.max(...xs)) / 2;
        const expectedCenterY = (Math.min(...ys) + Math.max(...ys)) / 2;

        const actualCenterX = (body.bounds.min.x + body.bounds.max.x) / 2;
        const actualCenterY = (body.bounds.min.y + body.bounds.max.y) / 2;

        this.matter.body.setPosition(
          body,
          {
            x: body.position.x + (expectedCenterX - actualCenterX),
            y: body.position.y + (expectedCenterY - actualCenterY),
          },
          // AI assistance: Claude Code, prompted by Kush. Not true: that turns this shift into
          // a velocity, and a wall with a velocity throws a player touching it ~140 px away
          // every few steps (the snap-back at the top Cafeteria wall, Nov 11).
          false,
        );
      }
    });

    const camera = this.cameras.main;
    camera.setBounds(0, 0, mapWidth, mapHeight);
    camera.setZoom(SHIP_ZOOM * this._renderScale);
    camera.roundPixels = false;
    camera.startFollow(this._player, false);

    this._createLobbyDoor(map);
    this._createLobbyHUD();
    this._createTaskHudAndMap();
    this._createLeaveButton();
    this._createSoundscape();
    this._listenForTaskEffects();
    this._createPunchClock();
    this._keepPageStill();
    this._hideTownScene();

    this._gameUpdatedListener = () => {
      this._updateLobbyHUD();
    };
    const onExitShip = () => {
      this._leaveShip();
    };
    const onForceMove = (payload: ForceMovePayload) => {
      if (this._player && payload.location.x !== undefined && payload.location.y !== undefined) {
        // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
        // The server snaps only the killer onto the victim with reason KILL: the slash plays.
        if (payload.reason === 'KILL') {
          this._soundscape?.killerSlash();
        }
        if (payload.reason === 'VENT') {
          this._onVentSnap({ x: payload.location.x, y: payload.location.y });
        }
        this._player.setPosition(payload.location.x, payload.location.y);
        const body = this._player.body as MatterJS.BodyType;
        if (body) {
          this.matter.body.setVelocity(body, { x: 0, y: 0 });
        }
      }
      this._townController?.ackForceMove(payload.seq);
    };
    const onOpenSettings = () => {
      this._isSettingsModalOpen = true;
    };
    const onCloseSettings = () => {
      this._isSettingsModalOpen = false;
    };
    this._sessionController?.addListener('gameUpdated', this._gameUpdatedListener);
    this._sessionController?.addListener('playersChange', this._gameUpdatedListener);
    this._sessionController?.addListener('settingsChange', this._gameUpdatedListener);
    this._sessionController?.addListener('openSettings', onOpenSettings);
    this._sessionController?.addListener('closeSettings', onCloseSettings);
    this._townController?.addListener('interactableAreasChanged', this._gameUpdatedListener);
    this._townController?.addListener('exitImpostorShip', onExitShip);
    this._townController?.addListener('forceMove', onForceMove);

    this._updateLobbyHUD();
    this.events.once('shutdown', () => {
      this._sessionController?.removeListener('openSettings', onOpenSettings);
      this._sessionController?.removeListener('closeSettings', onCloseSettings);
      this._townController?.removeListener('forceMove', onForceMove);
      this._townController?.removeListener('exitImpostorShip', onExitShip);
      if (this._gameUpdatedListener) {
        if (this._sessionController) {
          this._sessionController.removeListener('gameUpdated', this._gameUpdatedListener);
          this._sessionController.removeListener('playersChange', this._gameUpdatedListener);
          this._sessionController.removeListener('settingsChange', this._gameUpdatedListener);
        }
        this._townController?.removeListener('interactableAreasChanged', this._gameUpdatedListener);
        this._gameUpdatedListener = undefined;
      }
      this._closeLeaveConfirmDialog();
      if (this._toastNotice) {
        this._toastNotice.destroy();
        this._toastNotice = undefined;
      }
      if (this._lobbyHUD) {
        this._lobbyHUD.destroy();
        this._lobbyHUD = undefined;
      }
      if (this._lobbyDoorGraphic) {
        this._lobbyDoorGraphic.destroy();
        this._lobbyDoorGraphic = undefined;
      }
      if (this._lobbyDoorBody) {
        this.matter.world.remove(this._lobbyDoorBody);
        this._lobbyDoorBody = undefined;
      }
      this._isLobbyDoorClosed = undefined;
    });

    this.input.keyboard?.on('keydown-ESC', async () => {
      if (this._isSettingsModalOpen || this._townController.paused) {
        return;
      }
      // The Escape that closes the map must not also leave the ship.
      if (this._shipMap?.isOpen) {
        this._shipMap.close();
        return;
      }
      // Nor the one that puts the security monitors away.
      if (this._cameraMonitor?.isOpen) {
        this._putMonitorsAway();
        return;
      }
      // The Escape that closes the lobby screen must not also leave the ship.
      if (lobbyUi.isOpen || lobbyUi.closedWithin(300)) {
        return;
      }
      if (this._leaveConfirmDialog) {
        this._closeLeaveConfirmDialog();
        return;
      }

      const openTask = this._openTask();
      if (openTask) {
        openTask.close();
        return;
      }

      // A stray Escape must never end anyone's game: it always asks first (Kush, Nov 10).
      this._showLeaveConfirmDialog();
    });

    // Enter confirms the leave dialog (Escape cancels it). The dialog itself sets
    // _isPausedForDialog, so that flag must not stop this.
    this.input.keyboard?.on('keydown-ENTER', async () => {
      if (!this._leaveConfirmDialog || this._townController.paused || this._isSettingsModalOpen) {
        return;
      }
      this._closeLeaveConfirmDialog();
      await this._leaveShip();
    });
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Runs once per screen frame: reads the keys and sets the player's velocity, then moves the
   * physics on by the real time that passed, in fixed 60 Hz steps. Before, Matter stepped once per
   * frame, so a 165 Hz screen walked almost three times as fast as a 60 Hz one.
   *
   * @param _time the game time in milliseconds (unused)
   * @param delta milliseconds since the last frame
   */
  update(_time: number, delta: number): void {
    this._updateInput();
    this._stepPhysics(delta);
    this._drawVisionFog();
    this._keepGhostInShip();
    this._updateTaskHudAndMap();
    this._placeLeaveButton();
    this._updateSecurityCameras(delta);
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Keeps the fog and the sight (EX-13) around this player, only while they are alive in a running
   * match and no meeting is on, the same times the server limits what they are sent; and draws the
   * bodies through the sight, so one out of sight is not shown (the crew draw themselves).
   */
  private _drawVisionFog(): void {
    const session = this._sessionController;
    const radii = session ? sightRadiiFor(session) : undefined;
    const viewer = { x: this._player.x, y: this._player.y };
    this._visionFog?.update(viewer, radii);
    this._sightMask?.update(viewer, radii);
    // While the security monitors are on, a body in a hallway far away is drawn too
    const monitorOn = this._cameraMonitor?.isOpen === true;
    session?.bodies.forEach(body =>
      this._bodies
        .get(body.playerID)
        ?.setSight(monitorOn ? fullSight : this._sightMask?.drawFor(body.location) ?? fullSight),
    );
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * The leave button that is always on screen, bottom left: "ESC  LEAVE GAME". Pressing Escape
   * or clicking it asks first (the leave dialog), so a stray key never ends anyone's game.
   */
  private _createLeaveButton(): void {
    const linear = Phaser.Textures.FilterMode.LINEAR;
    const edge = 4;
    const plateKey = bakeTexture(
      this,
      'leave-button-plate',
      LEAVE_BUTTON_WIDTH + edge * 2,
      LEAVE_BUTTON_HEIGHT + edge * 2,
      linear,
      pen => {
        pen.fillStyle(0x2a1e35, 0.9);
        pen.fillRoundedRect(edge, edge, LEAVE_BUTTON_WIDTH, LEAVE_BUTTON_HEIGHT, 32);
        pen.lineStyle(4, 0xe8574a, 1);
        pen.strokeRoundedRect(edge, edge, LEAVE_BUTTON_WIDTH, LEAVE_BUTTON_HEIGHT, 32);
      },
    );
    const capKey = bakeTexture(this, 'leave-button-cap', 84, 46, linear, pen => {
      pen.fillStyle(0x2a1e35, 1);
      pen.fillRoundedRect(0, 0, 84, 46, 10);
      pen.fillStyle(0xf4e6c8, 1);
      pen.fillRoundedRect(3, 3, 78, 38, 8);
    });
    const middle = LEAVE_BUTTON_HEIGHT / 2;
    const cap = this.add.image(16 + 42, middle, capKey);
    const capText = this.add
      .text(16 + 42, middle - 1, 'ESC', {
        fontFamily: KIT_DISPLAY_FONT,
        fontSize: '22px',
        color: '#2a1e35',
        resolution: 2,
      })
      .setOrigin(0.5);
    const label = this.add
      .text(116, middle, 'LEAVE GAME', {
        fontFamily: KIT_DISPLAY_FONT,
        fontSize: '24px',
        color: '#f4e6c8',
        resolution: 2,
      })
      .setOrigin(0, 0.5);
    const hit = this.add
      .zone(LEAVE_BUTTON_WIDTH / 2, middle, LEAVE_BUTTON_WIDTH, LEAVE_BUTTON_HEIGHT)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });
    hit.on('pointerdown', () => {
      if (!this._leaveConfirmDialog && !this._townController.paused) {
        this._showLeaveConfirmDialog();
      }
    });
    hit.on('pointerover', () => label.setColor('#ffffff'));
    hit.on('pointerout', () => label.setColor('#f4e6c8'));
    this._leaveButton = this.add
      .container(0, 0, [
        this.add.image(-edge, -edge, plateKey).setOrigin(0, 0),
        cap,
        capText,
        label,
        hit,
      ])
      .setScrollFactor(0)
      .setDepth(890);
    this.events.once('shutdown', () => {
      this._leaveButton = undefined;
    });
  }

  /** Keeps the leave button in the view's bottom left corner, at a fixed on-screen size. */
  private _placeLeaveButton(): void {
    const button = this._leaveButton;
    if (!button) {
      return;
    }
    const camera = this.cameras.main;
    const { zoom } = camera;
    const scale = 0.5 * this._renderScale;
    const margin = 16 * this._renderScale;
    const screenX = margin;
    const screenY = camera.height - margin - LEAVE_BUTTON_HEIGHT * scale;
    const middleX = camera.width / 2;
    const middleY = camera.height / 2;
    button
      .setPosition(middleX + (screenX - middleX) / zoom, middleY + (screenY - middleY) / zoom)
      .setScale(scale / zoom)
      .setVisible(!this._leaveConfirmDialog);
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Builds the task HUD (the crew's task bar and this player's task list, shown in a match) and
   * the ship map, which M opens and closes. M is ignored while typing in a text box, and while a
   * task, the lobby screen or a meeting is open.
   */
  private _createTaskHudAndMap(): void {
    this._taskHud = new TaskHud(this, this._renderScale);
    this._createAdminGlow();
    this._createSecurityCameras();
    this._shipMap = new ShipMap(this, this._blueprint, this._mapSize);
    const onMapKey = () => {
      const active = typeof document === 'undefined' ? null : document.activeElement;
      const typing = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement;
      if (typing || lobbyUi.isOpen || this._openTask() || this._townController.paused) {
        return;
      }
      this._shipMap?.toggle();
    };
    this.input.keyboard?.on('keydown-M', onMapKey);
    this.events.once('shutdown', () => {
      this.input.keyboard?.off('keydown-M', onMapKey);
      this._taskHud?.destroy();
      this._taskHud = undefined;
      this._ventFx = undefined;
      this._ventEnterFrom = undefined;
      this._ownVentHideUntil = 0;
      this._ownVentHidden = false;
      this._lastVentArrowKey = '';
      this._lastVentID = undefined;
      this._shipMap?.destroy();
      this._shipMap = undefined;
      this._taskHudView = undefined;
      this._taskHudFrom = [];
    });
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Tells the server this player's visual task is playing, so the others see it. Only a living
   * Crewmate's real task in a match is shown (the server checks it too), so nothing is sent from
   * the lobby's practice, by a ghost or by an Impostor.
   *
   * @param kind which visual task
   * @param station its station
   * @param ending for a scan, true once it has stopped
   */
  private _sendTaskEffect(kind: ImpostorVisualTask, station: string, ending?: boolean): void {
    const session = this._sessionController;
    const crewmate = session?.status === 'IN_PROGRESS' && session.myRole === 'Crewmate';
    if (!session || !crewmate || !session.isPlayer || session.isGhost) {
      return;
    }
    session.showTaskEffect(kind, station, ending).catch(() => {
      // Refused (the task was not this player's): the others simply do not see it.
    });
  }

  /**
   * Shows the other crewmates' visual tasks as they play: the hull cannon fires for asteroid
   * shots, garbage floats out of Storage, and scanner light rises around a crewmate on the pad.
   */
  private _listenForTaskEffects(): void {
    const onEffect = (effect: ImpostorTaskEffect) => {
      // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. Another
      // crewmate's visual task is heard only through this event, which the server sends only to
      // the players allowed to see it; the sound fades with the distance to the station.
      const station = this._stationAt(effect.station);
      if (effect.kind === 'asteroids') {
        this._fireHullCannon();
      } else if (effect.kind === 'garbage') {
        this._floatGarbageOut(effect.station);
        if (station) this._soundscape?.playAt('garbageOut', station);
      } else if (effect.ending) {
        this._othersScans.get(effect.playerID)?.beam.destroy();
        this._othersScans.delete(effect.playerID);
        this._soundscape?.stopScan(effect.playerID);
      } else {
        if (station) this._soundscape?.startScan(effect.playerID, station);
        const beam =
          this._othersScans.get(effect.playerID)?.beam ?? this.add.graphics().setDepth(700);
        // A scan that is never ended (a lost message) stops on its own soon after it would.
        this._othersScans.set(effect.playerID, {
          beam,
          endsAt: this.time.now + SCAN_DURATION_MS + 1500,
        });
      }
    };
    this._townController.addListener('impostorTaskEffect', onEffect);
    const draw = () => this._drawOthersScans();
    this.events.on('postupdate', draw);
    this.events.once('shutdown', () => {
      this._townController.removeListener('impostorTaskEffect', onEffect);
      this.events.off('postupdate', draw);
      this._othersScans.forEach(scan => scan.beam.destroy());
      this._othersScans.clear();
    });
  }

  /** Draws each other crewmate's scan around where they stand, and ends the ones that are over. */
  private _drawOthersScans(): void {
    this._othersScans.forEach((scan, playerID) => {
      const player = this._townController.players.find(each => each.id === playerID);
      if (!player || this.time.now > scan.endsAt) {
        scan.beam.destroy();
        this._othersScans.delete(playerID);
        this._soundscape?.stopScan(playerID);
        return;
      }
      drawScanRings(scan.beam, player.location, this.time.now);
      // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
      const sight = this._sightMask?.drawFor(player.location) ?? fullSight;
      scan.beam.setVisible(sight.visible).setAlpha(sight.alpha);
      applySightMask(scan.beam, sight.mask);
    });
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * The admin table's glow: a light yellow rounded outline around the table, pulsing like the
   * task stations' outlines, shown only while this player is in reach of it.
   */
  private _createAdminGlow(): void {
    const table = this._adminTable;
    if (!table) {
      return;
    }
    const pad = 22;
    const width = Math.round(table.width + pad * 2);
    const height = Math.round(table.height + pad * 2);
    const key = bakeTexture(
      this,
      'admin-table-glow',
      width,
      height,
      Phaser.Textures.FilterMode.LINEAR,
      pen => {
        pen.lineStyle(26, 0xffffff, 0.35);
        pen.strokeRoundedRect(8, 8, width - 16, height - 16, 26);
        pen.lineStyle(11, 0xffffff, 1);
        pen.strokeRoundedRect(8, 8, width - 16, height - 16, 26);
      },
    );
    this._adminGlow = this.add
      .image(table.x - pad, table.y - pad, key)
      .setOrigin(0, 0)
      .setTint(USABLE_GLOW)
      .setDepth(0.2)
      .setVisible(false);
    this.tweens.add({
      targets: this._adminGlow,
      alpha: { from: 1, to: 0.45 },
      duration: 700,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    this.events.once('shutdown', () => {
      this._adminGlow = undefined;
    });
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Hangs the four security cameras on the hallway walls, makes the monitor their pictures appear
   * on, and the glow of the desk they are watched from. The red lights blink for everyone while a
   * living player watches (see `_updateSecurityCameras`).
   */
  private _createSecurityCameras(): void {
    this._wallCameras = new WallCameras(this);
    this._cameraMonitor = new CameraMonitor(this, () => [
      ...(this._shipBackground ? [this._shipBackground] : []),
      ...(this._remoteCrew?.displayObjects() ?? []),
      ...Array.from(this._bodies.values()).map(body => body.displayObject),
    ]);
    const desk = this._securityDesk;
    if (desk) {
      const pad = 22;
      const width = Math.round(desk.width + pad * 2);
      const height = Math.round(desk.height + pad * 2);
      const key = bakeTexture(
        this,
        'security-desk-glow',
        width,
        height,
        Phaser.Textures.FilterMode.LINEAR,
        pen => {
          pen.lineStyle(26, 0xffffff, 0.35);
          pen.strokeRoundedRect(8, 8, width - 16, height - 16, 26);
          pen.lineStyle(11, 0xffffff, 1);
          pen.strokeRoundedRect(8, 8, width - 16, height - 16, 26);
        },
      );
      this._securityGlow = this.add
        .image(desk.x - pad, desk.y - pad, key)
        .setOrigin(0, 0)
        .setTint(USABLE_GLOW)
        .setDepth(0.2)
        .setVisible(false);
      this.tweens.add({
        targets: this._securityGlow,
        alpha: { from: 1, to: 0.45 },
        duration: 700,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
    }
    this.events.once('shutdown', () => {
      // The scene's cameras and objects go with the scene: only let go of ours
      this._wallCameras = undefined;
      this._cameraMonitor = undefined;
      this._securityGlow = undefined;
      this._shipBackground = undefined;
      this._monitorPutAway = false;
    });
  }

  /**
   * Once a frame: blinks the wall cameras' red lights while a living player watches, and keeps the
   * security monitor on the screen exactly while the server says this player is watching (it
   * ends by itself when a meeting starts or this player is killed).
   *
   * @param dtMs milliseconds since the last frame
   */
  private _updateSecurityCameras(dtMs: number): void {
    const monitor = this._cameraMonitor;
    if (!monitor) {
      return;
    }
    const session = this._sessionController;
    const inMatch = !!session && session.status === 'IN_PROGRESS' && session.isPlayer;
    this._wallCameras?.update(inMatch && !!session?.camerasWatched, this.time.now);
    const watching = inMatch && !!session && session.isWatchingCameras && !session.isMeetingActive;
    if (!watching) {
      this._monitorPutAway = false;
    }
    if (watching && !monitor.isOpen && !this._monitorPutAway) {
      monitor.open();
    } else if (!watching && monitor.isOpen) {
      monitor.close();
    }
    monitor.update(dtMs);
    this._remoteCrew?.setFullSight(monitor.isOpen);
  }

  /** Whether this player stands at the monitor desk and may sit down at it now. */
  private _canWatchCameras(): boolean {
    const session = this._sessionController;
    const desk = this._securityDesk;
    if (
      !desk ||
      !session ||
      session.status !== 'IN_PROGRESS' ||
      !session.isPlayer ||
      session.isMeetingActive ||
      session.currentVentID ||
      this._selfDead ||
      this._killPopup
    ) {
      return false;
    }
    const spot = { name: 'SecurityMonitorDesk', x: desk.x, y: desk.y, bounds: desk };
    return distanceToStation(this._player, spot) <= MONITOR_DESK_REACH_PX;
  }

  /** Asks the server to let this player watch the cameras; the monitor opens when it agrees. */
  private _watchCameras(): void {
    const session = this._sessionController;
    if (session) {
      this._sendAction(() => session.watchCameras(), 'Cannot watch the cameras');
    }
  }

  /** Puts the monitors away at once and tells the server, which turns the red lights off. */
  private _putMonitorsAway(): void {
    this._monitorPutAway = true;
    this._cameraMonitor?.close();
    const session = this._sessionController;
    if (session) {
      this._sendAction(() => session.stopWatchingCameras(), 'Cannot put the monitors away');
    }
  }

  /** Whether this player stands at the admin map table (a dead player lying down cannot). */
  private _atAdminTable(): boolean {
    const table = this._adminTable;
    if (!table || this._selfDead) {
      return false;
    }
    const spot = { name: 'AdminMapTable', x: table.x, y: table.y, bounds: table };
    return distanceToStation(this._player, spot) <= EDGE_RANGE;
  }

  /**
   * Where every living player in the game is now, for the admin map's headcount: this player
   * (unless a ghost) and the others this browser knows about. Ghosts are never counted.
   */
  private _livingPositions(): Array<{ x: number; y: number }> {
    const session = this._sessionController;
    if (!session) {
      return [];
    }
    const ourID = this._townController.ourPlayer.id;
    const inMatch = session.status === 'IN_PROGRESS';
    const dead = new Set(inMatch ? session.deadPlayers.map(each => each.id) : []);
    const inGame = new Set(session.players.map(each => each.id));
    const positions: Array<{ x: number; y: number }> = [];
    if (!this._isGhost && !this._selfDead) {
      positions.push({ x: this._player.x, y: this._player.y });
    }
    this._townController.players.forEach(each => {
      if (each.id !== ourID && inGame.has(each.id) && !dead.has(each.id)) {
        positions.push(each.location);
      }
    });
    return positions;
  }

  /** The middle of a station on the map, for its mark on the ship map. */
  private _stationAt(name: string): { x: number; y: number } | undefined {
    const station = this._stations.find(each => each.name === name);
    if (!station) {
      return undefined;
    }
    const box = station.bounds;
    return box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : station;
  }

  /**
   * Shows the task HUD in a match (worked out again only when the tasks or the crew's count
   * change) and keeps the map up to date while it is open. A meeting closes the map.
   */
  private _updateTaskHudAndMap(): void {
    const session = this._sessionController;
    const inMatch = !!session && session.status === 'IN_PROGRESS' && session.isPlayer;
    const impostor = inMatch && session?.myRole === 'Impostor';
    if (!inMatch || !session) {
      this._taskHud?.update(undefined);
    } else {
      const from = [session.tasks, session.tasksCompleted, session.totalTasks, impostor];
      if (!this._taskHudView || from.some((value, i) => value !== this._taskHudFrom[i])) {
        this._taskHudFrom = from;
        this._taskHudView = {
          lines: taskLines(session.tasks, station => {
            const at = this._stationAt(station);
            return at ? roomOfPoint(at, this._blueprint) : undefined;
          }),
          impostor,
          share: taskBarShare(session.tasksCompleted, session.totalTasks),
        };
      }
      this._taskHud?.update(this._taskHudView);
    }
    this._taskHud?.place();
    if (this._townController.paused) {
      this._shipMap?.close();
    }
    if (this._shipMap?.isOpen) {
      this._shipMap.update({
        impostor,
        markers: inMatch && session ? taskMarkers(session.tasks, s => this._stationAt(s)) : [],
        headcounts:
          this._shipMap.mode === 'admin'
            ? roomHeadcounts(this._livingPositions(), this._blueprint)
            : undefined,
        me: {
          x: this._player.x,
          y: this._player.y,
          colour: crewColour(this._townController.ourPlayer.id),
        },
      });
    }
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Lets this player's ghost drift through walls (DS-13), or makes them solid again. The body
   * becomes a sensor: the physics still moves it, but walls no longer stop it.
   *
   * @param through true for a ghost
   */
  private _passThroughWalls(through: boolean): void {
    this._player?.setSensor(through);
  }

  /**
   * A ghost going through walls must stay inside the ship's outer line (Kush, Nov 11): a move
   * that would take it out slides along the hull or is undone. Without the ship's shape it is
   * held at the map's edge instead.
   */
  private _keepGhostInShip(): void {
    if (!this._isGhost || !this._player) {
      this._ghostSpot = undefined;
      return;
    }
    const here = { x: this._player.x, y: this._player.y };
    if (this._shipInterior) {
      // The drawn ghost stands on its feet below the collider's centre, floats up to its full
      // hover, and is about as wide as the collider.
      const reach = {
        abovePx: this._tuning.figureHeightMapPx + GHOST_HOVER_PX + GHOST_BOB_PX - FEET_BELOW_BODY,
        belowPx: FEET_BELOW_BODY,
        sidePx: GHOST_HALF_WIDTH_PX,
      };
      if (ghostFits(here, this._shipInterior, reach) || !this._ghostSpot) {
        this._ghostSpot = ghostFits(here, this._shipInterior, reach) ? here : undefined;
        return;
      }
      const spot = ghostPosition(this._ghostSpot, here, this._shipInterior, reach);
      this._player.setPosition(spot.x, spot.y);
      this._ghostSpot = spot;
      return;
    }
    if (this._mapSize.width === 0) {
      return;
    }
    const margin = 60;
    const x = Phaser.Math.Clamp(this._player.x, margin, this._mapSize.width - margin);
    const y = Phaser.Math.Clamp(this._player.y, margin, this._mapSize.height - margin);
    if (x !== this._player.x || y !== this._player.y) {
      this._player.setPosition(x, y);
    }
  }

  /**
   * Steps the physics in fixed steps for the time that passed. A fast screen has frames with no
   * step; a slow one runs several steps in a frame.
   *
   * @param delta milliseconds since the last frame
   */
  private _stepPhysics(delta: number): void {
    this._physicsBacklogMs += delta;
    let steps = 0;
    while (this._physicsBacklogMs >= PHYSICS_STEP_MS && steps < MAX_STEPS_PER_FRAME) {
      this.matter.world.step(PHYSICS_STEP_MS);
      this._physicsBacklogMs -= PHYSICS_STEP_MS;
      steps += 1;
    }
    if (steps === MAX_STEPS_PER_FRAME) {
      // Too far behind (a stall or a hidden tab): drop the rest rather than lurch forward.
      this._physicsBacklogMs = 0;
    }
  }

  /** The player's walking velocity per physics step (the tuning can change it live). */
  private get _stepSpeed(): number {
    return this._tuning.speedPxPerS / PHYSICS_STEPS_PER_S;
  }

  /**
   * Updates the player's position based on keyboard input (WASD)
   * and applies velocity to the player's Matter.js body.
   */
  private _updateInput(): void {
    this._syncLobbyDoor();
    this._reportFinishedTasks();
    this._syncBodies();
    this._updateGhost();
    this._updateVenting();
    this._updateActionHud();
    this._placeLobbyHUD();
    const atClock = this._atPunchClock();
    // At the admin map the player stands still; E (or Escape) puts it away.
    if (this._shipMap?.isOpen && this._shipMap.mode === 'admin') {
      const still = this._player.body as MatterJS.BodyType;
      this.matter.body.setVelocity(still, { x: 0, y: 0 });
      this._showWalk(0, 0);
      this._adminGlow?.setVisible(false);
      if (Phaser.Input.Keyboard.JustDown(this._interactKey)) {
        this._shipMap.close();
      }
      return;
    }
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    // At the security monitors the player sits still; E (or Escape) puts them away.
    if (this._cameraMonitor?.isOpen) {
      const seated = this._player.body as MatterJS.BodyType;
      this.matter.body.setVelocity(seated, { x: 0, y: 0 });
      this._showWalk(0, 0);
      this._securityGlow?.setVisible(false);
      if (Phaser.Input.Keyboard.JustDown(this._interactKey)) {
        this._putMonitorsAway();
      }
      return;
    }
    if (
      this._isPausedForDialog ||
      this._openTask() ||
      this._townController.paused ||
      lobbyUi.isOpen
    ) {
      const body = this._player.body as MatterJS.BodyType;
      this.matter.body.setVelocity(body, { x: 0, y: 0 });
      return;
    }

    // While the victim's pop-up plays, and once they are down, the player stays put.
    if (this._killPopup || this._selfDead || this._sessionController?.currentVentID) {
      const body = this._player.body as MatterJS.BodyType;
      this.matter.body.setVelocity(body, { x: 0, y: 0 });
      this._showWalk(0, 0);
      return;
    }

    if (this._autoWalk) {
      this._walkOn(this._autoWalk);
      return;
    }

    // Only stations this player may use can glow: those with a task screen, not finished yet, and
    // ready (see _isReady for the two pairs of tasks). In a match, also only the stations of this
    // player's own tasks (the server hands them out) and the sabotage fixes; the lobby is practice.
    // A sabotage repair station (O2 keypads, lights) glows only while its sabotage is on.
    const activeFixes = this._activeSabotageFixes();
    const usable = usableStations(
      this._sessionController?.myRole,
      this._tasks
        .filter(task => !sabotageFixes.has(task.objectName) || activeFixes.has(task.objectName))
        .map(task => ({
          name: task.objectName,
          completed: task.isCompleted,
          ready: this._isReady(task),
        })),
      this._allowedStations(),
    );
    this._stationInReach = stationInReach(
      this._player,
      this._stations,
      usable,
      undefined,
      this._stationInReach?.name,
    );
    this._highlights.forEach((outline, station) => {
      outline.setVisible(station === this._stationInReach?.name);
    });
    this._placeKeyHint();
    const spot = this._emergencySpot;
    this._popEmergencyButton(
      spot !== undefined &&
        stationInReach(this._player, [spot], new Set([spot.name]), EMERGENCY_REACH) !== undefined,
    );
    this._placeEmergencyButton();

    // Read every frame, so a press away from everything is not kept for the next thing reached.
    const pressedUse = Phaser.Input.Keyboard.JustDown(this._interactKey);
    if (this._stationInReach && pressedUse) {
      this._useStationInReach();
      return;
    }
    if (!this._stationInReach && atClock) {
      this._keyHint
        .setPosition(PUNCH_CLOCK_X + 46 + KEY_HINT_SIZE / 2, PUNCH_CLOCK_Y)
        .setVisible(true);
      if (pressedUse) {
        this._openLobby();
        return;
      }
    }
    const table = this._adminTable;
    const atTable = !this._stationInReach && !atClock && !!table && this._atAdminTable();
    this._adminGlow?.setVisible(atTable);
    if (atTable && table) {
      this._keyHint
        .setPosition(table.x + table.width + KEY_HINT_SIZE, table.y + table.height / 2)
        .setVisible(true);
      if (pressedUse) {
        this._shipMap?.open('admin');
        return;
      }
    }
    const desk = this._securityDesk;
    const atDesk = !this._stationInReach && !atClock && !atTable && this._canWatchCameras();
    this._securityGlow?.setVisible(atDesk);
    if (atDesk && desk) {
      this._keyHint
        .setPosition(desk.x + desk.width + KEY_HINT_SIZE, desk.y + desk.height / 2)
        .setVisible(true);
      if (pressedUse) {
        this._watchCameras();
        return;
      }
    }

    const body = this._player.body as MatterJS.BodyType;

    let dx = 0;
    let dy = 0;

    if (this._keys.A.isDown) dx -= 1;
    if (this._keys.D.isDown) dx += 1;
    if (this._keys.W.isDown) dy -= 1;
    if (this._keys.S.isDown) dy += 1;

    if (dx !== 0 || dy !== 0) {
      const length = Math.sqrt(dx * dx + dy * dy);
      dx /= length;
      dy /= length;
    }

    this.matter.body.setVelocity(body, {
      x: dx * this._stepSpeed,
      y: dy * this._stepSpeed,
    });
    this._showWalk(dx, dy);
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * The stations this player may use during a match: their own still to do and the sabotage
   * fixes. Undefined outside a match, where every station is open for practice.
   */
  private _allowedStations(): ReadonlySet<string> | undefined {
    const session = this._sessionController;
    if (session?.status !== 'IN_PROGRESS' || !session.isPlayer) {
      return undefined;
    }
    const tasks = session.tasks;
    if (tasks !== this._allowedFrom) {
      this._allowedFrom = tasks;
      this._allowed = new Set([...stationsToDo(tasks), ...this._activeSabotageFixes()]);
    }
    return this._allowed;
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * The sabotage repair stations to open now: those of a sabotage that is on. The game has no
   * running sabotage yet (Nick's sabotage system will add it), so for now there are none, and the
   * O2 keypads and the lights panel never glow, in the lobby or in a match (Kush, Nov 10).
   */
  private _activeSabotageFixes(): ReadonlySet<string> {
    return noSabotageFixes;
  }

  /** Records the direction walked; the crew figure faces it and plays its walk while it is set. */
  private _showWalk(dx: number, dy: number): void {
    this._walkIntent = { x: dx, y: dy };
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Draws the player as the crew figure: the physics sprite stays (collider, origin and movement
   * unchanged) but is hidden, and the figure follows its feet after every frame.
   */
  private _createCrew(): void {
    this._player.setVisible(false);
    this._crew = new CrewFigure(this, crewColour(this._townController.ourPlayer.id));
    this._remoteCrew = new RemoteCrew(this, this._textResolution, FEET_BELOW_BODY);
    this._sightMask = new SightMask(this, this._sightWalls);
    this._visionFog = new VisionFogLayer(this, this._sightMask);
    this._remoteCrew.useSight(this._sightMask);
    const draw = () => this._updateCrew();
    this.events.on('postupdate', draw);
    const devKeys = this._devCrewKeys();
    this.events.once('shutdown', () => {
      this.events.off('postupdate', draw);
      devKeys.forEach(([event, handler]) => this.input.keyboard?.off(event, handler));
      this._stopSendingShipPosition();
      this._remoteCrew?.destroy();
      this._remoteCrew = undefined;
      this._crew?.destroy();
      this._crew = undefined;
      this._clearKillTests();
    });
  }

  /** A colour other than this player's, for the stand-in in the dev kill tests. */
  private _otherColour(): number {
    const mine = crewColour(this._townController.ourPlayer.id);
    const others = CREW_COLOURS.filter(colour => colour !== mine);
    return others[Math.floor(Math.random() * others.length)];
  }

  /**
   * Dev test, this player as the Impostor: a stand-in crewmate beside them drops dead at once
   * (helmet snaps off, body falls) and the killer can run straight away. The real trigger will be
   * the server's kill flow.
   */
  private _playTestKill(): void {
    if (!this._crew || this._selfDead || this._killPopup) {
      return;
    }
    const gap = killGapMapPx(this, 'zap', this._tuning.figureHeightMapPx);
    this._soundscape?.killerSlash();
    const facingLeft = this._crew.facingLeft;
    const feet = { x: this._player.x, y: this._player.y + FEET_BELOW_BODY };
    this._deaths.push(
      new CrewDeath(
        this,
        { x: feet.x + (facingLeft ? -gap : gap), y: feet.y },
        !facingLeft,
        this._otherColour(),
        this._tuning.figureHeightMapPx,
      ),
    );
  }

  /**
   * Dev test, this player as the victim: a random kill animation pops up over everything (the
   * victim's own screen only), then their body drops where they stand.
   */
  private _playTestVictim(): void {
    if (!this._crew || this._selfDead || this._killPopup) {
      return;
    }
    const feet = { x: this._player.x, y: this._player.y + FEET_BELOW_BODY };
    this._killPopup = new KillPopup(this, {
      kill: this._victimKill,
      room: killRoom(feet, this._killRooms),
      killerColour: this._otherColour(),
      victimColour: crewColour(this._townController.ourPlayer.id),
    });
  }

  /** Ends the victim pop-up: fade it out and drop this player's body where they stand. */
  private _finishKillPopup(): void {
    const popup = this._killPopup;
    if (!popup || !this._crew) {
      return;
    }
    this._killPopup = undefined;
    popup.fadeOut();
    if (this._realDeathPlaying) {
      // In a real match the server's body is drawn by _syncBodies; this player walks on as a ghost.
      this._realDeathPlaying = false;
      this._becomeGhost();
      return;
    }
    this._selfDead = true;
    this._crew.setVisible(false);
    this._deaths.push(
      new CrewDeath(
        this,
        { x: this._player.x, y: this._player.y + FEET_BELOW_BODY },
        this._crew.facingLeft,
        crewColour(this._townController.ourPlayer.id),
        this._tuning.figureHeightMapPx,
      ),
    );
  }

  /** Clears every test body and pop-up, and stands this player back up. */
  private _clearKillTests(): void {
    this._killPopup?.destroy();
    this._killPopup = undefined;
    // Dev tests: the next "be killed" test shows another kill, loaded in the background now.
    const next = pickKill(Math.random());
    if (next !== this._victimKill) {
      freeSharpKill(this, this._victimKill);
      this._victimKill = next;
      prepareKillPopup(this, next);
    }
    this._deaths.forEach(death => death.destroy());
    this._deaths = [];
    this._selfDead = false;
    this._crew?.setVisible(true);
  }

  /** Poses the crew figure after this frame's physics step. */
  private _updateCrew(): void {
    const dtMs = this.game.loop.delta;
    if (this._killPopup) {
      this._killPopup.update(dtMs);
      if (this._killPopup.ended) {
        this._finishKillPopup();
      }
    }
    this._deaths.forEach(death => death.update(dtMs));
    this._bodies.forEach(body => body.update(dtMs));
    const intent = this._walkIntent;
    const walking = intent.x !== 0 || intent.y !== 0;
    const walkingNow = walking && !this._openTask() && !this._isPausedForDialog;
    this._crew?.setLook(lookOf(crewProfiles.profileOf(this._townController.ourPlayer.id)));
    this._crew?.update(
      this._player.x,
      this._player.y + FEET_BELOW_BODY,
      this.game.loop.delta,
      intent.x,
      walkingNow,
      this._tuning,
    );
    this._updateNameTag();
    this._sendShipPosition(walkingNow && !lobbyUi.isOpen && !this._townController.paused);
    this._drawRemoteCrew(dtMs);
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. A footstep
    // plays each time the figure's walk clock lands a foot, so sound and legs share one clock.
    this._soundscape?.update({
      feet: { x: this._player.x, y: this._player.y + FEET_BELOW_BODY },
      stepCount: this._crew?.stepCount ?? 0,
      grounded: !!this._crew && !this._crew.isGhost && !this._sessionController?.currentVentID,
      popup: this._killPopup,
      popupKill: this._victimKill,
      tasks: this._tasks,
    });
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Starts the ship's sounds and the speaker button beside the leave button (it, or the N key,
   * mutes them). Everything stops when the scene shuts down.
   */
  private _createSoundscape(): void {
    const board = new SoundBoard(
      this,
      () => (this._player ? { x: this._player.x, y: this._player.y + FEET_BELOW_BODY } : undefined),
      browserStore(),
    );
    this._soundscape = new ShipSoundscape(this, board, this._blueprint, this._sessionController);
    this._muteButton = new MuteButton(
      this,
      board,
      this._renderScale,
      { left: 16 + LEAVE_BUTTON_WIDTH * 0.5 + 12, bottom: 16 },
      () => this._townController.paused || this._isSettingsModalOpen,
    );
    this.events.once('shutdown', () => {
      this._soundscape = undefined;
      this._muteButton = undefined;
    });
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Tells the server where this player is in the ship, so the rest of the crew sees them walk.
   * Only a player in the game sends (the server keeps their ship positions out of town areas):
   * a start, a stop, a turn or a nudge at once, and while walking the movement heartbeat resends
   * every 100 ms. Before, the ship sent nothing, so nobody saw anyone else move.
   *
   * @param walking whether this player is walking this frame
   */
  private _sendShipPosition(walking: boolean): void {
    const session = this._sessionController;
    if (!session || !session.isPlayer || session.status === 'OVER') {
      this._stopSendingShipPosition();
      return;
    }
    const intent = walking ? this._walkIntent : { x: 0, y: 0 };
    const next = shipLocation(
      this._player.x,
      this._player.y,
      intent.x,
      intent.y,
      this._lastSentShip?.rotation,
    );
    this._shipLocation = next;
    if (!this._lastSentShip) {
      this._townController.startMovementHeartbeat(() => this._shipLocation);
    }
    if (shouldSendShipLocation(this._lastSentShip, next)) {
      this._townController.emitMovement(next);
      this._lastSentShip = next;
    }
  }

  /** Stops sending ship positions (leaving the ship, or the game ended). */
  private _stopSendingShipPosition(): void {
    if (this._lastSentShip) {
      this._townController.stopMovementHeartbeat();
    }
    this._lastSentShip = undefined;
    this._shipLocation = undefined;
  }

  /**
   * Draws the other crewmates aboard where the server last said they were, with their names. A
   * living player never sees a ghost; a ghost sees everyone, the other ghosts see-through. An
   * Impostor sees their fellow Impostors' names in red; everyone else's are white.
   *
   * @param dtMs milliseconds since the last frame
   */
  private _drawRemoteCrew(dtMs: number): void {
    const session = this._sessionController;
    if (!this._remoteCrew) {
      return;
    }
    if (!session) {
      this._remoteCrew.update([], dtMs, this._tuning);
      return;
    }
    const inMatch = session.status === 'IN_PROGRESS';
    const known = new Map(this._townController.players.map(each => [each.id, each]));
    const toDraw = crewToDraw({
      ourID: this._townController.ourPlayer.id,
      sessionPlayerIDs: session.players.map(each => each.id),
      knownIDs: new Set(known.keys()),
      inMatch,
      deadIDs: new Set(inMatch ? session.deadPlayers.map(each => each.id) : []),
      viewerIsGhost: inMatch && session.isGhost,
    });
    const role = inMatch ? session.myRole : undefined;
    const teammates = new Set(session.impostorTeammates.map(each => each.id));
    this._remoteCrew.update(
      toDraw.flatMap(({ id, ghost }) => {
        const player = known.get(id);
        // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
        // While someone's vent jump plays, the jumping figure stands in for them.
        return player && !this._ventFx?.hides(id)
          ? [
              {
                id,
                ghost,
                location: player.location,
                colour: crewColour(id),
                name: crewProfiles.displayNameOf(id, player.userName),
                nameColour: nameTagColour(role, teammates.has(id)),
                look: lookOf(crewProfiles.profileOf(id)),
              },
            ]
          : [];
      }),
      dtMs,
      this._tuning,
    );
  }

  /**
   * Dev mode only (NEXT_PUBLIC_DEV_SHIP_CREW=true): keys to tune the figure live. [ and ] slow
   * down or speed up the walk animation, - and = shrink or grow the figure, comma and period lower
   * or raise the walking speed (this browser only), H hides the lobby card.
   *
   * @returns the key listeners, to remove on shutdown
   */
  private _devCrewKeys(): Array<[string, () => void]> {
    if (process.env.NEXT_PUBLIC_DEV_SHIP_CREW !== 'true') {
      return [];
    }
    const step = (s: TuningStep) => () => {
      this._tuning = tune(this._tuning, s);
      const t = this._tuning;
      this._showToastNotice(
        `Walk cycle ${t.walkCycleS.toFixed(2)} s | height ${Math.round(
          t.figureHeightMapPx,
        )} px | ` + `speed ${t.speedPxPerS} px/s`,
      );
    };
    const keys: Array<[string, () => void]> = [
      ['keydown-OPEN_BRACKET', step('walkSlower')],
      ['keydown-CLOSED_BRACKET', step('walkFaster')],
      ['keydown-MINUS', step('smaller')],
      ['keydown-PLUS', step('bigger')],
      ['keydown-COMMA', step('speedDown')],
      ['keydown-PERIOD', step('speedUp')],
      // The lobby card is re-shown every frame, so fade it instead of hiding it.
      ['keydown-H', () => this._lobbyHUD?.setAlpha(this._lobbyHUD.alpha > 0 ? 0 : 1)],
      ['keydown-K', () => this._playTestKill()],
      ['keydown-V', () => this._playTestVictim()],
      ['keydown-R', () => this._clearKillTests()],
    ];
    keys.forEach(([event, handler]) => this.input.keyboard?.on(event, handler));
    this._showToastNotice(
      'Crew test: K kill, V be killed, R reset, [ ] walk, - = size, , . speed, H lobby card',
    );
    return keys;
  }

  /**
   * Walks the player one step towards an auto-walk target, and starts its task on arrival.
   * Gives up if something blocks the way for too long.
   *
   * @param walk where to go, what to start there, and when to give up
   */
  private _walkOn(walk: { x: number; y: number; task: ShipTask; giveUpAt: number }): void {
    const body = this._player.body as MatterJS.BodyType;
    const dx = walk.x - this._player.x;
    const dy = walk.y - this._player.y;
    const distance = Math.hypot(dx, dy);
    // A slow frame can run two physics steps, so arrive within two steps' reach.
    const arrived = distance <= 2 * this._stepSpeed;
    if (arrived || this.time.now > walk.giveUpAt) {
      this._autoWalk = undefined;
      this.matter.body.setVelocity(body, { x: 0, y: 0 });
      this._showWalk(0, 0);
      if (arrived) {
        walk.task.open();
      } else {
        this._showToastNotice('Could not reach the scanner pad');
      }
      return;
    }
    const stepX = dx / distance;
    const stepY = dy / distance;
    this.matter.body.setVelocity(body, {
      x: stepX * this._stepSpeed,
      y: stepY * this._stepSpeed,
    });
    if (Math.abs(stepX) > Math.abs(stepY)) {
      this._showWalk(stepX, 0);
    } else {
      this._showWalk(0, stepY);
    }
  }

  /**
   * Adds one hidden, pulsing outline per station from highlights.json. They are drawn above the
   * ship but below the player, and update() shows only the one in reach.
   */
  private _createHighlights(): void {
    const entries = (this.cache.json.get(HIGHLIGHT_MANIFEST_KEY) ?? []) as HighlightEntry[];
    entries.forEach(entry => {
      const key = `highlight-${entry.station}`;
      if (!this.textures.exists(key)) {
        return;
      }
      this.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
      // Light yellow, like every usable thing on the ship (Kush, Nov 10).
      const outline = this.add
        .image(entry.x, entry.y, key)
        .setOrigin(0, 0)
        .setTint(USABLE_GLOW)
        .setVisible(false);
      this.tweens.add({
        targets: outline,
        alpha: { from: 1, to: 0.45 },
        duration: 700,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.InOut',
      });
      this._highlights.set(entry.station, outline);
      this._highlightEntries.set(entry.station, entry);
    });
  }

  /**
   * Adds the emergency button (art kit Job A): hidden until the player stands at the emergency
   * button table, then it pops up in the bottom right corner; clicking it calls a meeting.
   */
  private _createEmergencyButton(): void {
    ['hud-use', 'hud-use-disabled'].forEach(key => {
      if (this.textures.exists(key)) {
        this.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR);
      }
    });
    this._emergencyButton = this.add
      .image(0, 0, 'hud-use')
      .setScrollFactor(0)
      .setDepth(950)
      .setVisible(false)
      .setInteractive({ useHandCursor: true });
    this._emergencyButton.on('pointerdown', () => {
      this._callMeeting();
    });
  }

  /**
   * Pops the emergency button in (or out) when the player comes to (or leaves) the table: it grows
   * from nothing with a slight overshoot and fades in, and shrinks and fades away.
   *
   * @param near whether the player is at the emergency button table
   */
  private _popEmergencyButton(near: boolean): void {
    if (near === this._emergencyButtonShown) {
      return;
    }
    this._emergencyButtonShown = near;
    this.tweens.killTweensOf(this._emergencyPop);
    this.tweens.add({
      targets: this._emergencyPop,
      value: near ? 1 : 0,
      duration: near ? 280 : 160,
      ease: near ? 'Back.Out' : 'Quad.In',
    });
  }

  /**
   * Keeps the emergency button in the view's bottom right corner at a fixed on-screen size, scaled
   * by its pop animation. Objects that ignore scrolling are still scaled by the camera zoom around
   * the view's centre, so the wanted screen position and size are converted back by the zoom. It
   * shows greyed out while no match is running, because only a running match can have meetings.
   */
  private _placeEmergencyButton(): void {
    const pop = this._emergencyPop.value;
    if (pop <= 0.01) {
      this._emergencyButton.setVisible(false);
      return;
    }
    const camera = this.cameras.main;
    const zoom = camera.zoom;
    const size = EMERGENCY_BUTTON_SIZE * this._renderScale;
    const margin = EMERGENCY_BUTTON_MARGIN * this._renderScale;
    const middleX = camera.width / 2;
    const middleY = camera.height / 2;
    const screenX = camera.width - margin - size / 2;
    const screenY = camera.height - margin - size / 2;
    const session = this._sessionController;
    const ourId = this._townController.ourPlayer.id;
    const isAlive = session?.alivePlayerIDs.includes(ourId) ?? true;
    const meetingsLeft = session?.emergencyMeetingsRemaining ?? 1;
    const isLive = session?.status === 'IN_PROGRESS';
    const canCall = isLive && !session?.isMeetingActive && isAlive && meetingsLeft > 0;
    const texture = canCall ? 'hud-use' : 'hud-use-disabled';
    if (this._emergencyButton.texture.key !== texture) {
      this._emergencyButton.setTexture(texture);
    }
    this._emergencyButton
      .setVisible(true)
      .setAlpha(Math.min(1, pop))
      .setPosition(middleX + (screenX - middleX) / zoom, middleY + (screenY - middleY) / zoom)
      .setDisplaySize((size * pop) / zoom, (size * pop) / zoom);
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /** Adds the Kill and Report buttons (art kit Job A) and their Q and R keys. */
  private _createActionHud(): void {
    this._actionHud = new ActionHud(
      this,
      {
        onKill: () => this._killNearest(),
        onReport: () => this._reportNearest(),
        onProtect: () => this._protectNearest(),
        onVent: () => this._toggleVent(),
      },
      this._renderScale,
    );
    // Q is Kill for an Impostor and Protect for a Crewmate ghost; a hidden button does nothing.
    const pressKill = () => {
      this._actionHud.pressKill();
      this._actionHud.pressProtect();
    };
    const pressReport = () => this._actionHud.pressReport();
    const pressVent = () => this._actionHud.pressVent();
    this.input.keyboard?.on('keydown-Q', pressKill);
    this.input.keyboard?.on('keydown-R', pressReport);
    if (process.env.NEXT_PUBLIC_DEV_SHIP_CREW !== 'true') {
      this.input.keyboard?.on('keydown-V', pressVent);
    }
    this.events.once('shutdown', () => {
      this.input.keyboard?.off('keydown-Q', pressKill);
      this.input.keyboard?.off('keydown-R', pressReport);
      this.input.keyboard?.off('keydown-V', pressVent);
      this._actionHud.destroy();
    });
  }

  /** The closest living player this Impostor may kill, if one is in range. */
  private get _killTarget() {
    const session = this._sessionController;
    if (!session) {
      return undefined;
    }
    const ourId = this._townController.ourPlayer.id;
    const teammates = new Set(session.impostorTeammates.map(player => player.id));
    const targets = session.alivePlayers.filter(
      player => player.id !== ourId && !teammates.has(player.id),
    );
    return nearestInRange(this._player, targets, KILL_RANGE_PX);
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /** The closest living player this Crewmate ghost may shield, if one is in range. */
  private get _protectTarget() {
    const session = this._sessionController;
    if (!session) {
      return undefined;
    }
    const ourId = this._townController.ourPlayer.id;
    const targets = session.alivePlayers.filter(player => player.id !== ourId);
    return nearestInRange(this._player, targets, PROTECT_RANGE_PX);
  }

  /** Shields the closest living player, then shows this ghost the bubble while it lasts. */
  private _protectNearest(): void {
    const session = this._sessionController;
    const target = this._protectTarget;
    if (!session || !target) {
      return;
    }
    this._sendAction(async () => {
      await session.protectCrewmate(target.id);
      showShieldBubble(
        this,
        () => this._townController.players.find(each => each.id === target.id)?.location,
        SHIELD_DURATION_MS,
      );
    }, 'Cannot protect');
  }

  /**
   * Shows this Impostor a shield shattering when a ghost shield stopped their kill. The server
   * tells only this Impostor, through their private state, so nobody else ever sees it.
   */
  private _showShieldBreaks(): void {
    const session = this._sessionController;
    const blockedAt = session?.shieldBlockedAt;
    if (blockedAt === undefined || blockedAt === this._shieldBreakSeen) {
      return;
    }
    this._shieldBreakSeen = blockedAt;
    const victim = this._townController.players.find(
      each => each.id === session?.shieldBlockedVictim,
    );
    if (victim) {
      showShieldBreak(this, victim.location, this._textResolution);
    }
  }

  /** The closest body on the floor, if one is in range. */
  private get _bodyInReach() {
    return nearestInRange(this._player, this._sessionController?.bodies ?? [], REPORT_RANGE_PX);
  }

  /** Tells the Kill and Report buttons how to look this frame. */
  private _updateActionHud(): void {
    const session = this._sessionController;
    const matchRunning =
      session?.status === 'IN_PROGRESS' &&
      session.isPlayer &&
      !session.isConcluding &&
      !session.isMeetingActive;
    const covered =
      this._isPausedForDialog ||
      this._openTask() !== undefined ||
      this._townController.paused ||
      this._killPopup !== undefined;
    const shipInView = matchRunning === true && !covered;
    const view = actionHudView({
      shipInView,
      alive: session?.isAlive ?? false,
      role: session?.myRole,
      killCooldownEndsAt: session?.killCooldownEndsAt,
      killCooldownSec: session?.settings.killCooldownSec ?? 0,
      nowMs: Date.now(),
      // No button can light up outside a running match, so nobody is searched for then.
      killTargetInRange:
        shipInView && session?.myRole === 'Impostor' && this._killTarget !== undefined,
      bodyInRange: shipInView && this._bodyInReach !== undefined,
      shieldUsed: session?.shieldUsed ?? false,
      protectTargetInRange:
        shipInView &&
        session?.myRole === 'Crewmate' &&
        session.isGhost &&
        this._protectTarget !== undefined,
      ventInRange:
        shipInView &&
        session?.myRole === 'Impostor' &&
        !session.isGhost &&
        !session.currentVentID &&
        findNearestVent(this._player.x, this._player.y) !== undefined,
      inVent: shipInView && session?.currentVentID !== undefined,
      // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
      ventCooldownEndsAt: session?.privateState?.ventCooldownEndsAt,
    });
    this._showShieldBreaks();
    // The buttons slide aside, on the same spring, when the emergency button pops into the corner.
    this._actionHud.update(
      view,
      this._emergencyPop.value * (EMERGENCY_BUTTON_SIZE + ACTION_BUTTON_GAP),
    );
  }

  /**
   * Keeps this player's name floating above their figure, as in Among Us. It is white, except
   * that an Impostor sees their own name in red during a match (see nameTagColour): the role
   * comes from this player's private state, so no other browser can colour it. The text is
   * redrawn only when the name or the colour changes.
   */
  private _updateNameTag(): void {
    const session = this._sessionController;
    const us = this._townController.ourPlayer;
    if (!this._nameTag) {
      this._nameTag = addNameTag(this, this._textResolution);
      this.events.once('shutdown', () => {
        this._nameTag = undefined;
        this._nameTagText = '';
        this._nameTagColour = '';
      });
    }
    const name = crewProfiles.displayNameOf(us.id, us.userName);
    if (name !== this._nameTagText) {
      this._nameTagText = name;
      this._nameTag.setText(name);
    }
    const role = session?.status === 'IN_PROGRESS' ? session.myRole : undefined;
    const colour = nameTagColour(role, true);
    if (colour !== this._nameTagColour) {
      this._nameTagColour = colour;
      this._nameTag.setColor(colour);
    }
    this._nameTag
      .setVisible(!this._killPopup && !this._selfDead && !this._sessionController?.currentVentID)
      .setAlpha(this._isGhost ? 0.6 : 1)
      .setPosition(
        this._player.x,
        this._player.y +
          FEET_BELOW_BODY -
          this._tuning.figureHeightMapPx -
          (this._crew?.nameLiftPx(this._tuning.figureHeightMapPx) ?? 0) -
          10,
      );
  }

  /**
   * Draws the server's bodies: a death drop for each new one, and removes the ones that are gone
   * (a meeting clears them). Outside a running match there are none.
   */
  private _syncBodies(): void {
    const session = this._sessionController;
    const bodies = session?.status === 'IN_PROGRESS' ? session.bodies : NO_BODIES;
    // The server sends a new list whenever it changes, so the same list means nothing to do.
    if (bodies === this._bodiesSeen) {
      return;
    }
    this._bodiesSeen = bodies;
    const onFloor = new Set(bodies.map(body => body.playerID));
    this._bodies.forEach((drawn, playerID) => {
      if (!onFloor.has(playerID)) {
        drawn.destroy();
        this._bodies.delete(playerID);
      }
    });
    bodies.forEach(({ playerID, location }) => {
      if (this._bodies.has(playerID)) {
        return;
      }
      this._bodies.set(
        playerID,
        new CrewDeath(
          this,
          { x: location.x, y: location.y + FEET_BELOW_BODY },
          playerID.charCodeAt(0) % 2 === 0,
          crewColour(playerID),
          this._tuning.figureHeightMapPx,
        ),
      );
    });
  }

  /**
   * Turns this player into a ghost once the server says they are dead: a killed player first sees
   * the kill pop-up, an ejected one does not. A new match makes them solid again.
   */
  private _updateGhost(): void {
    const session = this._sessionController;
    const dead = !!session && session.status === 'IN_PROGRESS' && session.isGhost;
    if (!dead) {
      if (this._isGhost) {
        this._isGhost = false;
        this._crew?.setGhost(false);
        this._crew?.setAlpha(1);
        this._passThroughWalls(false);
      }
      return;
    }
    if (this._isGhost || this._realDeathPlaying || this._killPopup || !this._crew) {
      return;
    }
    const ourId = this._townController.ourPlayer.id;
    if (!session.bodies.some(body => body.playerID === ourId)) {
      this._becomeGhost();
      return;
    }
    this._realDeathPlaying = true;
    const feet = { x: this._player.x, y: this._player.y + FEET_BELOW_BODY };
    this._killPopup = new KillPopup(this, {
      kill: this._victimKill,
      room: killRoom(feet, this._killRooms),
      killerColour: this._otherColour(),
      victimColour: crewColour(ourId),
    });
  }

  /** Shows this player as a see-through ghost who can keep walking. */
  private _becomeGhost(): void {
    this._isGhost = true;
    this._crew?.setVisible(true);
    // The floating ghost from the Blender rig (no legs, a waving tail), see-through, and it
    // drifts through walls.
    this._crew?.setGhost(true);
    this._crew?.setAlpha(GHOST_ALPHA);
    this._passThroughWalls(true);
  }

  /** Asks the server to kill the closest target; it decides whether the kill is allowed. */
  private _killNearest(): void {
    const session = this._sessionController;
    const target = this._killTarget;
    if (session && target) {
      this._sendAction(() => session.killPlayer(target.id), 'Cannot kill');
    }
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Draws the 14 Skeld floor vents with the art kit's vent art, plays other players' vent jumps
   * when the server sends them, and binds the travel keys for an Impostor inside a vent: 1 to 3
   * pick an arrow by its number, the arrow keys pick the vent that lies that way.
   */
  private _createVents(): void {
    this._ventFx = new VentFx(this, this._textResolution);
    const onVentEffect = (effect: ImpostorVentEffect) => {
      if (this._sessionController?.status === 'IN_PROGRESS') {
        this._playOthersVentJump(effect);
      }
    };
    this._townController.addListener('impostorVentEffect', onVentEffect);
    const byNumber = (keyNumber: number) => (event: KeyboardEvent) =>
      this._travelByKey(event, targets => ventForNumber(targets, keyNumber));
    const byDirection = (dx: number, dy: number) => (event: KeyboardEvent) =>
      this._travelByKey(event, (targets, from) => ventInDirection(from, targets, dx, dy));
    const keys: Array<[string, (event: KeyboardEvent) => void]> = [
      ['keydown-ONE', byNumber(1)],
      ['keydown-TWO', byNumber(2)],
      ['keydown-THREE', byNumber(3)],
      ['keydown-LEFT', byDirection(-1, 0)],
      ['keydown-RIGHT', byDirection(1, 0)],
      ['keydown-UP', byDirection(0, -1)],
      ['keydown-DOWN', byDirection(0, 1)],
    ];
    keys.forEach(([name, handler]) => this.input.keyboard?.on(name, handler));
    this.events.once('shutdown', () => {
      this._townController.removeListener('impostorVentEffect', onVentEffect);
      keys.forEach(([name, handler]) => this.input.keyboard?.off(name, handler));
    });
  }

  /** Enters the nearest vent or exits the current vent (called by the VENT HUD button / V key). */
  private _toggleVent(): void {
    const session = this._sessionController;
    if (
      !session ||
      session.status !== 'IN_PROGRESS' ||
      session.myRole !== 'Impostor' ||
      session.isGhost ||
      session.isMeetingActive
    ) {
      return;
    }
    if (session.currentVentID) {
      this._sendAction(() => session.exitVent(), 'Cannot exit vent');
      return;
    }
    const nearest = findNearestVent(this._player.x, this._player.y);
    if (nearest) {
      this._sendAction(() => session.enterVent(nearest.id), 'Cannot enter vent');
    }
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Asks the server to travel to a connected vent, unless a glide is still playing.
   *
   * @param target the vent to travel to
   */
  private _travelTo(target: VentNode): void {
    const session = this._sessionController;
    if (session && !this._ventFx?.travelling) {
      this._sendAction(() => session.travelVent(target.id), 'Cannot travel vent');
    }
  }

  /**
   * A travel key: picks a connected vent and travels there. Ignores held keys repeating, and keys
   * pressed just as the player went in (still held from walking up to the vent).
   *
   * @param event the key press
   * @param pick which of the connected vents the key means
   */
  private _travelByKey(
    event: KeyboardEvent,
    pick: (targets: ReadonlyArray<VentNode>, from: VentNode) => VentNode | undefined,
  ): void {
    const currentVentID = this._sessionController?.currentVentID;
    const current = currentVentID ? getVentNode(currentVentID) : undefined;
    if (
      !this._ventFx ||
      !current ||
      event.repeat ||
      this.time.now - this._ventEnteredAt < VENT_KEY_GRACE_MS
    ) {
      return;
    }
    const target = pick(this._ventFx.arrowTargets, current);
    if (target) {
      this._travelTo(target);
    }
  }

  /**
   * The server snapped this player onto a vent (reason VENT). From inside a vent to another spot
   * it is a trip through the ducts: the camera glides there with a whoosh. From outside it is the
   * way in: remember where they stood, so the jump starts there, and hide the figure until it
   * plays (or for a moment, if the server's next message never says they are in).
   *
   * @param to where the server put them
   */
  private _onVentSnap(to: { x: number; y: number }): void {
    const from = { x: this._player.x, y: this._player.y };
    const inVent = this._sessionController?.currentVentID !== undefined;
    if (isVentTrip(inVent, from, to)) {
      this._ventFx?.playTravel(from, to, this._player);
      this._soundscape?.play('ventWhoosh');
    } else if (!inVent) {
      this._ventEnterFrom = from;
      this._ownVentHideUntil = this.time.now + 1000;
      this._crew?.setVisible(false);
      this._ownVentHidden = true;
    }
  }

  /**
   * Updates this player's own vent state each frame: plays their jump in or out, keeps their
   * figure hidden while inside, rings the vent in reach and rebuilds the travel arrows.
   */
  private _updateVenting(): void {
    const session = this._sessionController;
    const fx = this._ventFx;
    const matchRunning = !!session && session.status === 'IN_PROGRESS';
    const canVent =
      matchRunning &&
      session?.myRole === 'Impostor' &&
      !session.isGhost &&
      !session.isMeetingActive;
    const currentVentID = canVent ? session?.currentVentID : undefined;
    const inVent = currentVentID !== undefined;
    if (!matchRunning || session?.isMeetingActive) {
      // A meeting or the end of the match stops every vent jump that was still hiding a figure.
      fx?.showAllFigures();
    }
    if (!canVent) {
      fx?.stopTravel(this._player);
    }

    let arrowDelayMs = fx?.travelling ? VENT_TRAVEL_MS : 0;
    if (currentVentID !== this._lastVentID) {
      const prevVentID = this._lastVentID;
      this._lastVentID = currentVentID;
      const prevVent = prevVentID ? getVentNode(prevVentID) : undefined;
      if (currentVentID && !prevVentID) {
        this._ventEnteredAt = this.time.now;
        arrowDelayMs = VENT_JUMP_MS;
        this._playOwnVentJump(currentVentID, 'enter');
      } else if (!currentVentID && prevVent) {
        // Only a real exit springs out: a meeting also clears the vent, with the player elsewhere.
        if (canVent && standsOnVent(this._player, [prevVent])) {
          this._playOwnVentJump(prevVent.id, 'exit');
        } else {
          this._ownVentHideUntil = 0;
        }
      }
    }

    if (inVent || this.time.now < this._ownVentHideUntil) {
      this._crew?.setVisible(false);
      this._ownVentHidden = true;
    } else if (this._ownVentHidden) {
      this._ownVentHidden = false;
      if (!this._isGhost) {
        this._crew?.setVisible(true);
      }
    }

    const nearestVent =
      canVent && !inVent ? findNearestVent(this._player.x, this._player.y) : undefined;
    fx?.highlight(nearestVent?.id);

    const arrowKey = currentVentID ?? '';
    if (fx && arrowKey !== this._lastVentArrowKey) {
      this._lastVentArrowKey = arrowKey;
      const current = currentVentID ? getVentNode(currentVentID) : undefined;
      fx.showArrows(
        current,
        current ? getConnectedVents(current.id) : [],
        target => this._travelTo(target),
        arrowDelayMs,
      );
    }
  }

  /**
   * Plays this player's own jump into or out of a vent, with its clank (the server does not send
   * a player their own vent event).
   *
   * @param ventID the vent
   * @param mode going in or coming out
   */
  private _playOwnVentJump(ventID: string, mode: 'enter' | 'exit'): void {
    const vent = getVentNode(ventID);
    const from = mode === 'enter' ? this._ventEnterFrom : undefined;
    this._ventEnterFrom = undefined;
    if (!vent || !this._ventFx) {
      return;
    }
    this._soundscape?.playAt('ventClank', vent);
    // The jump in starts where they stood before the snap, if that was near (it always is).
    const start =
      from && Math.hypot(from.x - vent.x, from.y - vent.y) <= 300 ? from : { x: vent.x, y: vent.y };
    if (mode === 'exit') {
      this._ownVentHideUntil = this.time.now + VENT_JUMP_MS;
    }
    this._ventFx.playJump(vent, mode, {
      colour: crewColour(this._townController.ourPlayer.id),
      figureHeightPx: this._tuning.figureHeightMapPx,
      feet: { x: start.x, y: start.y + FEET_BELOW_BODY },
    });
  }

  /**
   * Plays another player's jump into or out of a vent. The server sends this only to players
   * allowed to see it, never to the Impostor venting. The figure is drawn only if this browser
   * was already drawing that player (the server had told it where they are); otherwise only the
   * lid, the puff and the clank show, so the animation reveals no one. A ghost gets no figure: the
   * server keeps showing them the Impostor inside the vent (DS-5), so they see the lid move under
   * the Impostor standing there.
   *
   * @param effect who, which vent, and in or out
   */
  private _playOthersVentJump(effect: ImpostorVentEffect): void {
    const vent = getVentNode(effect.ventID);
    const fx = this._ventFx;
    if (!vent || !fx) {
      return;
    }
    this._soundscape?.playAt('ventClank', vent);
    const player = this._townController.players.find(each => each.id === effect.playerID);
    const jumper =
      player && !this._sessionController?.isGhost && this._drawsCrewmate(effect.playerID)
        ? {
            colour: crewColour(effect.playerID),
            figureHeightPx: this._tuning.figureHeightMapPx,
            feet: { x: player.location.x, y: player.location.y + FEET_BELOW_BODY },
          }
        : undefined;
    // While the jump plays, it stands in for their own figure. Going in, the server then stops
    // sending a living viewer their position; coming out, their figure is back as the jump lands.
    if (jumper) {
      fx.hideFigure(effect.playerID, VENT_JUMP_MS);
    }
    fx.playJump(vent, effect.action, jumper);
  }

  /**
   * Whether this browser draws another player in the ship now, by the same rule as
   * _drawRemoteCrew: in this session, and alive unless this player is a ghost.
   *
   * @param playerID who
   * @returns true if their figure is drawn
   */
  private _drawsCrewmate(playerID: string): boolean {
    const session = this._sessionController;
    if (!session || !session.players.some(each => each.id === playerID)) {
      return false;
    }
    return session.isGhost || !session.deadPlayers.some(each => each.id === playerID);
  }

  /** Asks the server to report the closest body; it decides whether the report is allowed. */
  private _reportNearest(): void {
    const session = this._sessionController;
    const body = this._bodyInReach;
    if (session && body) {
      this._sendAction(() => session.reportBody(body.playerID), 'Cannot report');
    }
  }

  /**
   * Sends one kill or report to the server, ignoring presses while one is on its way, and shows
   * the server's reason if it says no.
   *
   * @param send sends the request
   * @param failure the start of the message shown if it is refused
   */
  private async _sendAction(send: () => Promise<void>, failure: string): Promise<void> {
    if (this._actionPending) {
      return;
    }
    this._actionPending = true;
    try {
      await send();
    } catch (err) {
      this._showToastNotice(`${failure}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      this._actionPending = false;
    }
  }

  /** Asks the server for an emergency meeting; it decides whether this player may call one. */
  private async _callMeeting(): Promise<void> {
    if (this._isPausedForDialog || this._openTask() || !this._emergencyButtonShown) {
      return;
    }
    const session = this._sessionController;
    if ((session?.emergencyMeetingsRemaining ?? 1) <= 0) {
      this._showToastNotice('Cannot call a meeting: No emergency meetings remaining');
      return;
    }
    try {
      await this._sessionController?.callMeeting();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this._showToastNotice(`Cannot call a meeting: ${msg}`);
    }
  }

  /** Opens the station in reach, if any (the E key comes here). */
  private _useStationInReach(): void {
    if (this._isPausedForDialog || this._openTask()) {
      return;
    }

    const station = this._stationInReach;
    const task = this._tasks.find(each => each.objectName === station?.name);

    // Only stations this player may use now: in a match, their own next stations (in the order
    // the server accepts them) and the sabotage fixes.
    const allowed = this._allowedStations();
    if (!station || (allowed && !allowed.has(station.name))) {
      return;
    }
    if (!task || !this._isReady(task)) {
      return;
    }
    // The scan happens in the middle of the pad, so walk the player there first.
    if (task instanceof ScanTask && station?.bounds) {
      const pad = station.bounds;
      this._autoWalk = {
        x: pad.x + pad.width / 2,
        y: pad.y + pad.height / 2,
        task,
        giveUpAt: this.time.now + AUTO_WALK_LIMIT_MS,
      };
      return;
    }

    task.open();
  }

  /**
   * The task screen for a map station, if the client has one. Unlock Manifolds is made in
   * create(), because the scene also looks it up by name.
   *
   * @param station the TaskStation object's name
   * @returns a new task for that station, or undefined
   */
  private _taskFor(station: string): ShipTask | undefined {
    if (/^FixWiring\d+$/.test(station)) return new FixWiringTask(this, station);
    if (/^DownloadData\d+$/.test(station)) return new DownloadDataTask(this, station);
    if (station === 'StartReactor') return new ReactorTask(this, station);
    if (station === 'Fuel') return new FuelTask(this, station, 'can');
    if (station === 'FuelEngine' || station === 'FuelLowerEngine') {
      return new FuelTask(this, station, 'engine');
    }
    if (station === 'Leaves') {
      return new GarbageTask(this, station, 'EMPTY GARBAGE', () => {
        this._floatGarbageOut(station);
        this._sendTaskEffect('garbage', station);
      });
    }
    if (station === 'SwipeCard') return new SwipeCardTask(this, station);
    if (station === 'SabotageLights') return new LightsTask(this, station);
    if (station === 'AlignUpper' || station === 'AlignLower') return new AlignTask(this, station);
    if (station === 'StabilizeSteering') return new GyroTask(this, station);
    if (station === 'PrimeShields') return new ShieldsTask(this, station);
    if (station === 'DivertPower') {
      // In a match the power goes to the room the server picked for this player.
      return new DivertPowerTask(this, station, () =>
        this._sessionController?.status === 'IN_PROGRESS'
          ? assignedPowerRoom(this._sessionController.tasks)
          : undefined,
      );
    }
    const outlet = /^AcceptPower(Weapons|Shields|Security)$/.exec(station);
    if (outlet) return new AcceptPowerTask(this, station, outlet[1]);
    if (station === 'ClearAsteroids') {
      return new AsteroidsTask(this, station, () => {
        this._fireHullCannon();
        this._sendTaskEffect('asteroids', station);
      });
    }
    if (station === 'ChartCourse') return new ChartTask(this, station);
    if (station === 'CleanO2Filter') return new O2FilterTask(this, station);
    if (station === 'CalibrateDistributor') return new DistributorTask(this, station);
    if (station === 'InspectSample') return new SampleTask(this, station);
    // O2 sabotage fix: playable like a task until the sabotage system (Nick) exists.
    if (station === 'O2KeypadO2' || station === 'O2KeypadAdmin') {
      return new O2KeypadTask(this, station, () => this._o2Code);
    }
    if (station === 'SubmitScan') {
      return new ScanTask(
        this,
        station,
        () => ({ x: this._player.x, y: this._player.y }),
        scanning => {
          this._sendTaskEffect('scan', station, !scanning);
          // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
          const ourId = this._townController.ourPlayer.id;
          const pad = this._stationAt(station);
          if (scanning && pad) this._soundscape?.startScan(ourId, pad);
          else this._soundscape?.stopScan(ourId);
        },
      );
    }
    if (station === 'EmptyGarbage') return new GarbageTask(this, station);
    if (station === 'EmptyChute') return new GarbageTask(this, station, 'EMPTY CHUTE');
    return undefined;
  }

  /**
   * Whether a task may be done yet. Two tasks come in pairs: the upload needs a finished download
   * somewhere, and fuelling an engine needs the fuel can filled in Storage first.
   *
   * @param task the task
   * @returns false while the step it needs is not done
   */
  private _isReady(task: ShipTask): boolean {
    if (task instanceof DownloadDataTask && task.isUpload) {
      return this._tasks.some(
        other => other instanceof DownloadDataTask && !other.isUpload && other.isCompleted,
      );
    }
    if (task instanceof FuelTask && task.step === 'engine') {
      return this._tasks.some(
        other => other instanceof FuelTask && other.step === 'can' && other.isCompleted,
      );
    }
    if (task instanceof AcceptPowerTask) {
      return this._tasks.some(
        other =>
          other instanceof DivertPowerTask && other.isCompleted && other.targetRoom === task.room,
      );
    }
    if (task instanceof GarbageTask && task.objectName === 'Leaves') {
      return this._tasks.some(
        other =>
          (other.objectName === 'EmptyGarbage' || other.objectName === 'EmptyChute') &&
          other.isCompleted,
      );
    }
    return true;
  }

  /**
   * Throws a burst of garbage out of a station (the Storage hatch) into space. Only this player
   * sees it for now: showing it to everyone needs other players in the ship scene and a server
   * event.
   *
   * @param station the station the garbage leaves from
   */
  private _floatGarbageOut(station: string): void {
    const from = this._stations.find(each => each.name === station);
    if (!from) return;
    for (let i = 0; i < GARBAGE_BURST; i += 1) {
      const piece = this.add
        .image(from.x + Phaser.Math.Between(-50, 50), from.y, garbageTexture(i))
        .setDepth(650)
        .setScale(0.7)
        .setRotation(Math.random() * Math.PI * 2);
      this.tweens.add({
        targets: piece,
        x: piece.x + Phaser.Math.Between(-280, 280),
        y: from.y + Phaser.Math.Between(520, 820),
        rotation: piece.rotation + Phaser.Math.FloatBetween(-6, 6),
        scale: 0.35,
        alpha: 0,
        delay: i * 90,
        duration: Phaser.Math.Between(2200, 3200),
        ease: 'Sine.Out',
        onComplete: () => piece.destroy(),
      });
    }
  }

  /**
   * Draws the twin laser cannon on the outside of the Weapons hull, in the art's flat style
   * (plum outline, teal barrels, cream muzzles). It fires when Clear Asteroids shoots.
   */
  private _createHullCannon(): void {
    // Drawn once into a texture. As a Graphics shape its thirteen rounded shapes were rebuilt on
    // every frame, wherever the camera was. (ox, oy) is the cannon's pivot inside the texture.
    const ox = 48;
    const oy = 80;
    const key = bakeTexture(this, 'hull-cannon', 234, 160, Phaser.Textures.FilterMode.LINEAR, g => {
      g.fillStyle(0x2a1e35, 1);
      g.fillRoundedRect(ox - 46, oy - 78, 92, 156, 20);
      g.fillStyle(0x3d2a4f, 1);
      g.fillRoundedRect(ox - 38, oy - 70, 76, 140, 16);
      [-28, 28].forEach(dy => {
        g.fillStyle(0x2a1e35, 1);
        g.fillRoundedRect(ox + 8, oy + dy - 18, 158, 36, 12);
        g.fillStyle(0x2f6f73, 1);
        g.fillRoundedRect(ox + 14, oy + dy - 12, 140, 24, 9);
        g.fillStyle(0x2a1e35, 1);
        g.fillRoundedRect(ox + 146, oy + dy - 21, 38, 42, 10);
        g.fillStyle(0xf4e6c8, 1);
        g.fillRoundedRect(ox + 151, oy + dy - 15, 28, 30, 8);
      });
      g.fillStyle(0x2a1e35, 1);
      g.fillCircle(ox, oy, 42);
      g.fillStyle(0x2f6f73, 1);
      g.fillCircle(ox, oy, 34);
      g.fillStyle(0x7fc8b8, 1);
      g.fillCircle(ox - 9, oy - 11, 9);
    });
    const art = this.add.image(-ox, -oy, key).setOrigin(0, 0);
    this._hullCannon = this.add.container(hullCannon.x, hullCannon.y, [art]).setDepth(5);
  }

  /**
   * Fires the hull cannon once: a short recoil and two beams that shoot out into space and fade.
   * Only this player sees it for now; showing it to everyone needs other players in the ship.
   */
  private _fireHullCannon(): void {
    const cannon = this._hullCannon;
    if (!cannon) return;
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. Heard
    // by the shooter and by everyone the server shows it to, fading with distance.
    this._soundscape?.playAt('hullCannon', hullCannon);
    this.tweens.killTweensOf(cannon);
    cannon.x = hullCannon.x;
    this.tweens.add({ targets: cannon, x: hullCannon.x - 16, duration: 60, yoyo: true });
    const beam = this.add
      .graphics()
      .setPosition(hullCannon.x + 186, hullCannon.y)
      .setDepth(4);
    [-28, 28].forEach(dy => {
      beam.fillStyle(0xf5a54a, 0.45);
      beam.fillRect(0, dy - 13, BEAM_LENGTH, 26);
      beam.fillStyle(0xf4e6c8, 1);
      beam.fillRect(0, dy - 4, BEAM_LENGTH, 8);
    });
    beam.setScale(0.02, 1);
    this.tweens.add({
      targets: beam,
      scaleX: 1,
      duration: 110,
      ease: 'Quad.Out',
      onComplete: () => {
        this.tweens.add({
          targets: beam,
          alpha: 0,
          duration: 240,
          onComplete: () => beam.destroy(),
        });
      },
    });
  }

  /** The task whose panel is on screen, if any. */
  private _openTask(): ShipTask | undefined {
    return this._tasks.find(task => task.isOpen);
  }

  /** A new task for every map station that has a task screen (Unlock Manifolds is made apart). */
  private _stationTasks(): ShipTask[] {
    return this._stations
      .map(station => this._taskFor(station.name))
      .filter((task): task is ShipTask => task !== undefined);
  }

  /**
   * Starts every task over for a new match: closes any open panel, makes the tasks again and
   * forgets which were reported. The O2 keypads get a new code.
   */
  private _resetTasks(): void {
    this._autoWalk = undefined;
    this._tasks.forEach(task => task.close());
    this._unlockManifoldsTask.reset();
    this._o2Code = newO2Code();
    this._reportedTasks.clear();
    this._refusedTasks.clear();
    this._tasks = [this._unlockManifoldsTask, ...this._stationTasks()];
  }

  /**
   * Tells the server once about each task this player finishes during a match; the server counts
   * them towards the crewmates' task win. Unlock Manifolds reports itself, and the sabotage fixes
   * (lights and the O2 keypads) are not tasks, so they are never reported. A task finished outside
   * a match is only marked, so it does not count later.
   */
  private _reportFinishedTasks(): void {
    const session = this._sessionController;
    const isInMatch = session?.status === 'IN_PROGRESS' && session.isPlayer;

    if (!isInMatch || !session) {
      return;
    }

    this._tasks.forEach(task => {
      const station = task.objectName;
      if (
        !task.isCompleted ||
        task === this._unlockManifoldsTask ||
        sabotageFixes.has(station) ||
        this._reportedTasks.has(station) ||
        (this._refusedTasks.has(station) && this._stationInReach?.name !== station)
      ) {
        return;
      }
      this._reportedTasks.add(station);
      session
        .completeTask(station)
        .then(() => this._refusedTasks.delete(station))
        .catch(err => {
          // The server checks range and phase (G19). After a refusal the report waits until the
          // player is back at the console, so a task finished as a meeting began still counts
          // later, and nothing is re-sent every frame.
          this._reportedTasks.delete(station);
          this._refusedTasks.add(station);
          console.error('Error completing task:', err);
        });
    });
  }

  /** Builds the small "E" key cap (as Gurdeep suggested) shown beside the station in reach. */
  private _createKeyHint(): void {
    const size = KEY_HINT_SIZE;
    const cap = this.add.graphics();
    cap.fillStyle(0x2a1e35, 1);
    cap.fillRoundedRect(-size / 2 - 4, -size / 2 - 4, size + 8, size + 11, 11);
    cap.fillStyle(0xf4e6c8, 1);
    cap.fillRoundedRect(-size / 2, -size / 2, size, size, 8);
    const letter = this.add
      .text(0, 0, 'E', {
        fontFamily: HUD_FONT,
        fontSize: '36px',
        fontStyle: 'bold',
        color: '#2a1e35',
        resolution: this._textResolution,
      })
      .setOrigin(0.5);
    this._keyHint = this.add.container(0, 0, [cap, letter]).setDepth(600).setVisible(false);
  }

  /** Puts the E hint beside the outline of the station in reach (its right side), or hides it. */
  private _placeKeyHint(): void {
    const station = this._stationInReach;
    if (!station) {
      this._keyHint.setVisible(false);
      return;
    }
    const outline = this._highlightEntries.get(station.name);
    // The outline image has a transparent margin of about 25 px around the glow.
    const x = outline ? outline.x + outline.width - 10 + KEY_HINT_SIZE / 2 : station.x + 100;
    const y = outline ? outline.y + outline.height / 2 : station.y;
    this._keyHint.setPosition(x, y).setVisible(true);
  }

  /**
   * Resets the player sprite to their designated spawn seat position
   * and zeroes out their physics velocity.
   */
  public resetPlayerToSpawn(): void {
    if (this._player && this._spawnX !== undefined && this._spawnY !== undefined) {
      // A random spot on the lobby floor, kept apart from the crew already there (Kush, Nov 11).
      const ourId = this._townController?.ourPlayer?.id;
      const inGame = new Set(this._sessionController?.players.map(p => p.id) ?? []);
      const others = (this._townController?.players ?? [])
        .filter(p => p.id !== ourId && inGame.has(p.id))
        .map(p => p.location);
      const spot = this._lobbySpawnArea
        ? randomLobbySpot(this._lobbySpawnArea, others)
        : { x: this._spawnX, y: this._spawnY };
      this._player.setPosition(spot.x, spot.y);
      const body = this._player.body as MatterJS.BodyType;
      if (body) {
        this.matter.body.setVelocity(body, { x: 0, y: 0 });
      }
    }
  }

  /**
   * Spawns the player sprite at one of the 10 meeting seats in the cafeteria
   * corresponding to their index in the players list, and zeroes out velocity.
   */
  public spawnPlayerAtCafeteriaSeat(): void {
    if (!this._player || this._meetingSeats.length === 0) {
      return;
    }
    const ourId = this._townController?.ourPlayer?.id;
    const playerIndex = this._sessionController?.players.findIndex(p => p.id === ourId) ?? 0;
    const seatIndex = (playerIndex >= 0 ? playerIndex : 0) % this._meetingSeats.length;
    const seat = this._meetingSeats[seatIndex];
    if (seat) {
      this._player.setPosition(seat.x, seat.y);
      const body = this._player.body as MatterJS.BodyType;
      if (body) {
        this.matter.body.setVelocity(body, { x: 0, y: 0 });
      }
    }
  }

  /** Keeps the crew counter in the view's top left corner; update() calls this every frame. */
  private _placeLobbyHUD(): void {
    if (this._lobbyHUD) {
      this._lobbyCounter?.place();
    }
  }

  /**
   * Sets up the lobby blast door collider and visual graphic at the doorway between
   * the spawn/lobby room and the cafeteria (Task DS-3).
   *
   * Per the project plan specification ("Lobby door closes when a game starts and opens
   * when it ends"), the door starts open during the lobby phase, and is closed during
   * active matches to seal off the spawn room once players are placed at meeting seats.
   */
  private _createLobbyDoor(map: Phaser.Tilemaps.Tilemap): void {
    this._isLobbyDoorClosed = undefined;

    const doorObject = map.objects
      .flatMap(layer => layer.objects)
      .find(object => object.name === 'Door' || object.type === 'Door');

    const minX = 4608;
    const maxX = 4800;
    let minY = 958;
    let maxY = 1030;

    if (doorObject && doorObject.polygon && doorObject.polygon.length > 0) {
      const baseY = doorObject.y ?? 0;
      const ys = doorObject.polygon.map(p => baseY + (p.y ?? 0));
      minY = Math.min(...ys);
      maxY = Math.max(...ys);
    }

    const width = maxX - minX;
    const height = maxY - minY;
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;

    this._lobbyDoorBody = this.matter.add.rectangle(centerX, centerY, width, height, {
      isStatic: true,
      isSensor: true,
      friction: 0,
      restitution: 0,
    });
    this.matter.world.remove(this._lobbyDoorBody);

    const g = this.add.graphics();
    g.fillStyle(0x1e293b, 1);
    g.fillRect(minX, minY, width, height);

    const panelW = width / 2 - 3;
    const panelH = height - 4;

    // Left door panel
    g.fillStyle(0x334155, 1);
    g.fillRect(minX + 2, minY + 2, panelW, panelH);
    g.fillStyle(0x475569, 1);
    g.fillRect(minX + 4, minY + 4, panelW - 4, 8);
    g.fillStyle(0x1e293b, 1);
    g.fillRect(minX + 12, minY + 16, panelW - 20, panelH - 32);

    // Right door panel
    g.fillStyle(0x334155, 1);
    g.fillRect(centerX + 1, minY + 2, panelW, panelH);
    g.fillStyle(0x475569, 1);
    g.fillRect(centerX + 3, minY + 4, panelW - 4, 8);
    g.fillStyle(0x1e293b, 1);
    g.fillRect(centerX + 9, minY + 16, panelW - 20, panelH - 32);

    // Horizontal structural ribs
    g.fillStyle(0x1e293b, 1);
    g.fillRect(minX + 2, minY + 22, width - 4, 4);
    g.fillRect(minX + 2, maxY - 26, width - 4, 4);

    // Center vertical seam
    g.fillStyle(0x0f172a, 1);
    g.fillRect(centerX - 2, minY, 4, height);

    // Center lock housing and LED
    g.fillStyle(0x0f172a, 1);
    g.fillRect(centerX - 14, centerY - 14, 28, 28);
    g.fillStyle(0x334155, 1);
    g.fillRect(centerX - 11, centerY - 11, 22, 22);
    g.fillStyle(0xef4444, 1);
    g.fillCircle(centerX, centerY, 5);
    g.fillStyle(0xfca5a5, 0.7);
    g.fillCircle(centerX, centerY, 2);

    // Hazard threshold stripes at bottom
    const stripeH = 6;
    const stripeY = maxY - stripeH;
    g.fillStyle(0x1e293b, 1);
    g.fillRect(minX, stripeY, width, stripeH);
    for (let sx = minX; sx < maxX; sx += 16) {
      g.fillStyle(0xeab308, 0.85);
      g.fillRect(sx, stripeY, 8, stripeH);
    }

    g.setDepth(0.5 + maxY / 100000);
    g.setVisible(false);
    this._lobbyDoorGraphic = g;

    this._setLobbyDoorClosed(false);
  }

  /**
   * Toggles the lobby blast door collider and visual graphic (Task DS-3).
   *
   * When closed (during a match, status === 'IN_PROGRESS'), the door is collidable and visible,
   * blocking players from accessing or retreating into the inactive spawn/lobby room.
   * When open (in the lobby or post-game, status !== 'IN_PROGRESS'), the door is passable
   * and hidden.
   *
   * @param closed whether the lobby door should be closed and collidable
   */
  private _setLobbyDoorClosed(closed: boolean): void {
    if (this._isLobbyDoorClosed === closed) {
      return;
    }
    this._isLobbyDoorClosed = closed;

    if (this._lobbyDoorBody) {
      if (closed) {
        const bodies = this.matter.world.getAllBodies();
        if (!bodies.includes(this._lobbyDoorBody)) {
          this.matter.world.add(this._lobbyDoorBody);
        }
      } else {
        this.matter.world.remove(this._lobbyDoorBody);
      }
      const parts = this._lobbyDoorBody.parts || [this._lobbyDoorBody];
      parts.forEach(part => {
        part.isSensor = !closed;
        if (part.collisionFilter) {
          part.collisionFilter.mask = closed ? 0xffffffff : 0;
        }
      });
    }

    this._lobbyDoorGraphic?.setVisible(closed);
  }

  /**
   * Synchronizes the lobby door state with the match progress status.
   *
   * Per Task DS-3 ("Lobby door closes when a game starts and opens when it ends"), the door
   * is closed if and only if the session status is 'IN_PROGRESS'. In lobby states
   * ('WAITING_FOR_PLAYERS', 'WAITING_TO_START') and concluded states ('OVER'), the door is open.
   */
  private _syncLobbyDoor(): void {
    const isGameInProgress = this._sessionController?.status === 'IN_PROGRESS';
    this._setLobbyDoorClosed(isGameInProgress);
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion. The door
    // sounds only when it changes, never on the first look (a player arriving mid-match).
    this._soundscape?.lobbyDoor(
      isGameInProgress,
      this._sessionController !== undefined,
      this._lobbyDoorBody?.position,
    );
  }

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  /**
   * Adds the crew counter. The lobby itself is a React screen (LobbyScreen) that stays closed
   * until the player opens it from the counter or the punch clock. The counter's container is
   * visible exactly while the lobby is showing, which the match start and end logic relies on.
   */
  private _createLobbyHUD(): void {
    if (this._sessionController?.status === 'IN_PROGRESS') {
      return;
    }
    this._lobbyCounter = new LobbyCounter(this, this._renderScale, () => this._openLobby());
    this._lobbyHUD = this._lobbyCounter.root;
    this._placeLobbyHUD();
    this._updateLobbyHUD();
  }

  /**
   * Makes the clock painted on the lobby's back wall a punch clock: it glows while the lobby is
   * showing, and E beside it opens the lobby screen. Also keeps this scene's keys out of the way
   * while that screen is open, and repaints this player when they pick a new suit colour.
   */
  private _createPunchClock(): void {
    // Drawn once into a texture: a Graphics shape would be rebuilt on every frame.
    const glowKey = bakeTexture(
      this,
      'punch-clock-glow',
      116,
      128,
      Phaser.Textures.FilterMode.LINEAR,
      pen => {
        pen.lineStyle(20, 0xf5a54a, 0.28);
        pen.strokeRoundedRect(12, 12, 92, 104, 18);
        pen.lineStyle(7, 0xf5a54a, 1);
        pen.strokeRoundedRect(18, 18, 80, 92, 12);
      },
    );
    const glow = this.add.image(PUNCH_CLOCK_X, PUNCH_CLOCK_Y, glowKey).setDepth(0.4);
    this.tweens.add({
      targets: glow,
      alpha: { from: 1, to: 0.3 },
      duration: 800,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });
    this._clockGlow = glow;
    this._clockLabel = this.add
      .text(PUNCH_CLOCK_X, PUNCH_CLOCK_Y - 84, 'CLOCK IN', {
        fontFamily: KIT_DISPLAY_FONT,
        fontSize: '32px',
        color: '#f4e6c8',
        stroke: '#2a1e35',
        strokeThickness: 9,
        resolution: this._textResolution,
      })
      .setOrigin(0.5)
      .setDepth(600);
    this.tweens.add({
      targets: this._clockLabel,
      y: PUNCH_CLOCK_Y - 96,
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.InOut',
    });

    const stopLobbyUi = lobbyUi.subscribe(() => {
      // The lobby screen has a name box, which needs the letter keys this scene normally keeps.
      if (lobbyUi.isOpen) {
        this.input.keyboard?.disableGlobalCapture();
      } else {
        this.input.keyboard?.enableGlobalCapture();
        // An E typed into the name box must not count as "use" once the screen is closed.
        this._interactKey?.reset();
      }
    });
    const stopProfiles = crewProfiles.subscribe(() => {
      this._crew?.setColour(crewColour(this._townController.ourPlayer.id));
      this._updateLobbyHUD();
    });
    this.events.once('shutdown', () => {
      stopLobbyUi();
      stopProfiles();
      lobbyUi.close();
      this.input.keyboard?.enableGlobalCapture();
    });
    if (this._lobbyHUD?.visible) {
      this._showToastNotice('Press E at the wall clock to clock in');
    }
  }

  /**
   * Shows the punch clock's glow while the lobby is showing.
   *
   * @returns whether the lobby is showing and the player stands at the clock
   */
  private _atPunchClock(): boolean {
    const showing = this._lobbyHUD?.visible === true;
    this._clockGlow?.setVisible(showing);
    this._clockLabel?.setVisible(showing);
    return (
      showing &&
      Math.hypot(this._player.x - PUNCH_CLOCK_X, this._player.y - PUNCH_CLOCK_Y) <=
        PUNCH_CLOCK_REACH
    );
  }

  /**
   * Stops the scroll keys (arrows, Space, Page Up and Down, Home, End) from moving the page while
   * the ship is open. The page is a little taller than the window, so they would push the game up
   * out of view. Text boxes and focused buttons keep their keys (see isPageScrollKey).
   */
  private _keepPageStill(): void {
    window.scrollTo(0, 0);
    const onKeyDown = (event: KeyboardEvent) => {
      if (isPageScrollKey(event)) {
        event.preventDefault();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    this.events.once('shutdown', () => window.removeEventListener('keydown', onKeyDown));
  }

  /**
   * Stops the town scene from being drawn while the ship is open. It keeps running under the
   * ship and was still drawn, tile by tile, on every frame, although the ship's map covers all
   * of it. Only the drawing stops; it is drawn again as soon as the ship closes.
   *
   * The scene is found by its class: it is added as 'coveyBoard', but Phaser registers a scene
   * object under the key from its own constructor, so that name does not find it.
   */
  private _hideTownScene(): void {
    const town = this.scene.manager.getScenes(false).find(each => each instanceof TownGameScene);
    if (!town) {
      return;
    }
    town.sys.setVisible(false);
    this.events.once('shutdown', () => town.sys.setVisible(true));
  }

  /** Opens the lobby screen, unless something else already covers the ship. */
  private _openLobby(): void {
    if (this._isPausedForDialog || this._openTask() || this._isSettingsModalOpen) {
      return;
    }
    lobbyUi.open();
  }

  private _updateLobbyHUD(): void {
    this._syncLobbyDoor();
    if (!this._lobbyHUD) return;

    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    // A player who leaves the lobby (from the lobby screen or anywhere else) goes back to town
    // at once, not when the others start the match (PR #37 review).
    const lobbyStatus = this._sessionController?.status;
    const isPlayer = !!this._sessionController?.isPlayer;
    if (hasLeftLobby(this._wasLobbyPlayer, lobbyStatus, isPlayer)) {
      this._wasLobbyPlayer = false;
      this._leaveShip();
      return;
    }
    this._wasLobbyPlayer = isLobbyStatus(lobbyStatus) && isPlayer;

    if (this._sessionController?.status === 'IN_PROGRESS') {
      if (!this._sessionController.isPlayer) {
        this._leaveShip();
        return;
      }
      if (this._lobbyHUD.visible) {
        this._lobbyHUD.setVisible(false);
        if (this._sessionController.myRole === 'Impostor') {
          this._showToastNotice(
            'You are the Impostor. Eliminate the crewmates without getting caught!',
          );
        } else {
          this._showToastNotice('MATCH STARTED! Complete tasks or find the Impostor!');
        }
      }
      // Tasks done for practice in the lobby start over, so every task can count in the match.
      if (this._lastGameStatus !== 'IN_PROGRESS') {
        this._resetTasks();
        this.spawnPlayerAtCafeteriaSeat();
      }
      this._lastGameStatus = 'IN_PROGRESS';
      return;
    }

    if (this._sessionController?.status === 'OVER') {
      if (this._lobbyHUD.visible) {
        this._lobbyHUD.setVisible(false);
      }
      this._lastGameStatus = 'OVER';
      return;
    }

    const currentStatus = this._sessionController?.status;
    if (
      this._lastGameStatus &&
      this._lastGameStatus !== currentStatus &&
      (currentStatus === 'WAITING_FOR_PLAYERS' || currentStatus === 'WAITING_TO_START')
    ) {
      this.resetPlayerToSpawn();
      this._resetTasks();
    }
    this._lastGameStatus = currentStatus;

    this._lobbyHUD.setVisible(true);

    if (!this._sessionController && this._townController) {
      this._sessionController = this._townController.gameAreas.find(c =>
        isImpostorArea(c.toInteractableAreaModel()),
      ) as ImpostorSessionController | undefined;
    }

    const controller = this._sessionController;
    this._lobbyCounter?.setRoster(
      (controller?.players ?? []).map(player => ({
        id: player.id,
        name: crewProfiles.displayNameOf(player.id, player.userName),
      })),
      controller?.maxPlayers ?? 10,
      controller?.canStart ?? false,
    );
  }

  private _showLeaveConfirmDialog(): void {
    if (this._leaveConfirmDialog) return;

    this._isPausedForDialog = true;
    const camera = this.cameras.main;
    const centerX = camera.width / 2;
    const centerY = camera.height / 2;

    const dialog = this.add.container(0, 0).setDepth(2000).setScrollFactor(0);
    this._leaveConfirmDialog = dialog;

    const backdrop = this.add
      .rectangle(centerX, centerY, camera.width * 4, camera.height * 4, 0x000000, 0.75)
      .setScrollFactor(0)
      .setInteractive();
    dialog.add(backdrop);

    const cardW = 900;
    const cardH = 460;

    const cardBg = this.add
      .nineslice(
        centerX,
        centerY,
        'kit-panel-lg',
        undefined,
        cardW + 60,
        cardH + 70,
        80,
        80,
        80,
        112,
      )
      .setScrollFactor(0);
    dialog.add(cardBg);

    const inMatch = this._sessionController?.status === 'IN_PROGRESS';
    const title = this.add
      .text(centerX, centerY - 140, inMatch ? 'LEAVE MATCH?' : 'LEAVE THE SHIP?', {
        fontFamily: KIT_DISPLAY_FONT,
        fontSize: '48px',
        color: '#e8574a',
        resolution: this._textResolution,
      })
      .setOrigin(0.5);
    dialog.add(title);

    const desc = this.add
      .text(
        centerX,
        centerY - 40,
        inMatch
          ? 'Are you sure you want to leave the game in progress?\nYou will forfeit this match.'
          : 'Are you sure you want to leave the lobby?\nYou will go back to the town.',
        {
          fontFamily: HUD_FONT,
          fontSize: '28px',
          color: '#f4e6c8',
          align: 'center',
          lineSpacing: 10,
          resolution: this._textResolution,
        },
      )
      .setOrigin(0.5);
    dialog.add(desc);

    const btnW = 320;
    const btnH = 80;
    const leaveBtnX = centerX - 190;
    const leaveBtnY = centerY + 100;

    const leaveBtn = this._kitPill(leaveBtnX, leaveBtnY, btnW, btnH, 'danger');

    const leaveBtnText = this.add
      .text(leaveBtnX, leaveBtnY - 2, inMatch ? 'LEAVE MATCH' : 'LEAVE', {
        fontFamily: KIT_DISPLAY_FONT,
        fontSize: '28px',
        color: '#fff4e0',
        resolution: this._textResolution,
      })
      .setOrigin(0.5);

    leaveBtn.on('pointerdown', async () => {
      this._closeLeaveConfirmDialog();
      await this._leaveShip();
    });
    this._kitPillHover(leaveBtn);

    const cancelBtnX = centerX + 190;
    const cancelBtnY = centerY + 100;

    const cancelBtn = this._kitPill(cancelBtnX, cancelBtnY, btnW, btnH, 'idle');

    const cancelBtnText = this.add
      .text(cancelBtnX, cancelBtnY - 2, 'CANCEL', {
        fontFamily: KIT_DISPLAY_FONT,
        fontSize: '28px',
        color: '#2a1e35',
        resolution: this._textResolution,
      })
      .setOrigin(0.5);

    cancelBtn.on('pointerdown', () => {
      this._closeLeaveConfirmDialog();
    });
    this._kitPillHover(cancelBtn);

    dialog.add([leaveBtn, leaveBtnText, cancelBtn, cancelBtnText]);
  }

  /**
   * A pill button from the art kit (Job B), centred on its position, at an on-screen size.
   *
   * @param x where its centre goes
   * @param y where its centre goes
   * @param width its width
   * @param height its height
   * @param kind idle for an action, danger for leaving, disabled for one that cannot be used yet
   * @returns the clickable button
   */
  private _kitPill(
    x: number,
    y: number,
    width: number,
    height: number,
    kind: 'idle' | 'danger' | 'disabled',
  ): Phaser.GameObjects.NineSlice {
    const scale = height / KIT_STRIP_HEIGHT;
    return this.add
      .nineslice(
        x,
        y,
        `kit-pill-${kind}`,
        undefined,
        width / scale,
        KIT_STRIP_HEIGHT,
        KIT_PILL_CAP,
        KIT_PILL_CAP,
        0,
        0,
      )
      .setScale(scale)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });
  }

  /**
   * Grows a kit pill a little while the pointer is over it.
   *
   * @param pill the button
   */
  private _kitPillHover(pill: Phaser.GameObjects.NineSlice): void {
    const { scaleX } = pill;
    pill.on('pointerover', () => pill.setScale(scaleX * 1.04));
    pill.on('pointerout', () => pill.setScale(scaleX));
  }

  private _closeLeaveConfirmDialog(): void {
    if (this._leaveConfirmDialog) {
      this._leaveConfirmDialog.destroy();
      this._leaveConfirmDialog = undefined;
      this._isPausedForDialog = false;
    }
  }

  private _showToastNotice(message: string): void {
    if (this._toastNotice) {
      this._toastNotice.destroy();
      this._toastNotice = undefined;
    }
    const camera = this.cameras.main;
    const centerX = camera.width / 2;
    const toast = this.add.container(centerX, 80).setDepth(2100).setScrollFactor(0);
    this._toastNotice = toast;

    const txt = this.add
      .text(16, -1, message, {
        fontFamily: HUD_FONT,
        fontSize: '20px',
        color: '#2a1e35',
        fontStyle: 'bold',
        resolution: this._textResolution,
      })
      .setOrigin(0.5);

    // The cream toast banner (art kit Job B) grows with the message; its lamp sits on the left.
    const height = 56;
    const scale = height / KIT_STRIP_HEIGHT;
    const width = Math.max(560, txt.width + 130);
    const bg = this.add
      .nineslice(0, 0, 'kit-toast', undefined, width / scale, KIT_STRIP_HEIGHT, 120, 68, 0, 0)
      .setScale(scale);

    toast.add([bg, txt]);

    this.time.delayedCall(3000, () => {
      if (this._toastNotice === toast) {
        this._toastNotice.destroy();
        this._toastNotice = undefined;
      }
    });
  }

  private async _leaveShip(): Promise<void> {
    if (this._isLeaving) {
      return;
    }
    this._isLeaving = true;
    this._townController.exitShipScene();
    lobbyUi.close();
    this._closeLeaveConfirmDialog();
    if (this._toastNotice) {
      this._toastNotice.destroy();
      this._toastNotice = undefined;
    }
    if (this._lobbyHUD) {
      this._lobbyHUD.destroy();
      this._lobbyHUD = undefined;
    }
    if (this._lobbyDoorGraphic) {
      this._lobbyDoorGraphic.destroy();
      this._lobbyDoorGraphic = undefined;
    }
    if (this._lobbyDoorBody) {
      this.matter.world.remove(this._lobbyDoorBody);
      this._lobbyDoorBody = undefined;
    }
    this._isLobbyDoorClosed = undefined;
    if (this._sessionController && this._sessionController.isPlayer) {
      try {
        await this._sessionController.leaveGame();
      } catch (err) {
        console.error('Error leaving game:', err);
      }
    }
    if (this._gameUpdatedListener && this._sessionController) {
      this._sessionController.removeListener('gameUpdated', this._gameUpdatedListener);
      this._gameUpdatedListener = undefined;
    }
    this.scene.stop('impostorShip');
    const townGameScene = this.scene.get('coveyBoard') as TownGameScene;
    if (townGameScene) {
      this.scene.resume('coveyBoard');
      townGameScene.resume();
    }
    this._townController.unPause();
    this._isLeaving = false;
  }
}
