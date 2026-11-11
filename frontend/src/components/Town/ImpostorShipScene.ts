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
import ScanTask from '../../classes/impostor/tasks/ScanTask';
import O2KeypadTask from '../../classes/impostor/tasks/O2KeypadTask';
import { newO2Code } from '../../classes/impostor/tasks/O2KeypadEngine';
import { ShipTask } from '../../classes/impostor/tasks/ShipTask';
import { preloadTaskPanelFrame } from '../../classes/impostor/tasks/TaskPanelFrame';
import {
  StationSpot,
  stationInReach,
  usableStations,
} from '../../classes/impostor/highlights/StationReach';
import ImpostorSessionController, {
  defaultImpostorSettings,
} from '../../classes/interactable/ImpostorSessionController';
import { isImpostorArea } from '../../types/TypeUtils';
import TownGameScene from './TownGameScene';
import CrewFigure, { preloadCrewFigure } from '../../classes/impostor/crew/CrewFigure';
import { killGapMapPx, preloadCrewKills } from '../../classes/impostor/crew/CrewKill';
import KillPopup, {
  freeSharpKill,
  preloadKillFloors,
  prepareKillPopup,
} from '../../classes/impostor/crew/KillPopup';
import { RoomOutline, floorRoomOutlines, killRoom } from '../../classes/impostor/crew/KillRoom';
import CrewDeath, { preloadCrewDeath } from '../../classes/impostor/crew/CrewDeath';
import {
  CREW_COLOURS,
  CrewTuning,
  KillName,
  TuningStep,
  crewColour,
  defaultTuning,
  pickKill,
  tune,
} from '../../classes/impostor/crew/CrewLook';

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

const HUD_FONT =
  'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const HUD_RES = 3;

/** Camera zoom of the ship view: the whole 8842 px wide ship is shown at this scale. */
const SHIP_ZOOM = 0.4;

/** Height of the base view in pixels (the same value as VIEW_HEIGHT in TownMap). */
const BASE_VIEW_HEIGHT = 600;

/** Most pixels the sharp ship view may use, as a multiple of the base 600 px view height. */
const MAX_RENDER_SCALE = 2;

/** Width of the lobby card, in view units before the camera zoom. */
const LOBBY_HUD_WIDTH = 900;

/** Height of the lobby card, in view units before the camera zoom. */
const LOBBY_HUD_HEIGHT = 550;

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

  private _lastGameStatus?: string;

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

  /** The emergency button's pop animation, from 0 (hidden) to 1 (full size); tweened. */
  private readonly _emergencyPop = { value: 0 };

  /** Every task this client can open, one per station that has a task screen. */
  private _tasks: ShipTask[] = [];

  /** Stations whose finished task is already reported (or was finished outside a match). */
  private readonly _reportedTasks = new Set<string>();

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

  /** In-game task progress HUD, separate from the lobby. */
  private _taskHUD?: Phaser.GameObjects.Container;

  /** Refreshes the private task list when assignments or progress change. */
  private _tasksChangedListener?: () => void;

  /** Refreshes the shared taskbar when overall progress changes. */
  private _taskProgressChangedListener?: () => void;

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

  private _lobbyStatusText?: Phaser.GameObjects.Text;

  private _lobbyRosterText?: Phaser.GameObjects.Text;

  private _lobbySettingsSummaryText?: Phaser.GameObjects.Text;

  private _lobbySettingsBtnContainer?: Phaser.GameObjects.Container;

  private _lobbyStartBtnContainer?: Phaser.GameObjects.Container;

  private _isSettingsModalOpen = false;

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
    preloadCrewKills(this);
    preloadCrewDeath(this);
    preloadKillFloors(this);
    this.load.image('hud-use', '/assets/ui/hud/btn_use.png');
    this.load.image('hud-use-disabled', '/assets/ui/hud/btn_use_disabled.png');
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
          true,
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

    this._gameUpdatedListener = () => {
      this._updateLobbyHUD();
      this._updateTaskHUD();
    };
    this._tasksChangedListener = () => {
      this._updateTaskHUD();
    };

    this._taskProgressChangedListener = () => {
      this._updateTaskHUD();
    };
    const onExitShip = () => {
      this._leaveShip();
    };
    const onForceMove = (payload: { location: { x?: number; y?: number }; seq: number }) => {
      if (this._player && payload.location.x !== undefined && payload.location.y !== undefined) {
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

    this._sessionController?.addListener('tasksChanged', this._tasksChangedListener);
    this._sessionController?.addListener('taskProgressChanged', this._taskProgressChangedListener);
    this._updateLobbyHUD();
    this._updateTaskHUD();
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
      if (this._tasksChangedListener) {
        this._sessionController?.removeListener('tasksChanged', this._tasksChangedListener);
        this._tasksChangedListener = undefined;
      }

      if (this._taskProgressChangedListener) {
        this._sessionController?.removeListener(
          'taskProgressChanged',
          this._taskProgressChangedListener,
        );
        this._taskProgressChangedListener = undefined;
      }
      if (this._taskHUD) {
        this._taskHUD.destroy();
        this._taskHUD = undefined;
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
      if (this._leaveConfirmDialog) {
        this._closeLeaveConfirmDialog();
        return;
      }

      const openTask = this._openTask();
      if (openTask) {
        openTask.close();
        return;
      }

      const status = this._sessionController?.status;
      if (status === 'IN_PROGRESS') {
        this._showLeaveConfirmDialog();
      } else {
        await this._leaveShip();
      }
    });

    this.input.keyboard?.on('keydown-ENTER', async () => {
      if (this._isPausedForDialog || this._townController.paused || this._isSettingsModalOpen) {
        return;
      }
      if (this._leaveConfirmDialog) {
        this._closeLeaveConfirmDialog();
        await this._leaveShip();
        return;
      }
      if (!this._openTask() && this._lobbyHUD?.visible && this._sessionController?.isHost) {
        if (this._sessionController.canStart) {
          try {
            await this._sessionController.startGame();
          } catch (err) {
            console.error('Failed to start game:', err);
            this._showToastNotice(`Error starting match: ${(err as Error).message}`);
          }
        } else {
          const players = this._sessionController.players;
          const minPlayers = this._sessionController.minPlayers;
          this._showToastNotice(
            `Need at least ${minPlayers} players to start ` +
              `(${players.length}/${minPlayers} joined)`,
          );
        }
      }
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
    this._placeLobbyHUD();
    if (this._isPausedForDialog || this._openTask() || this._townController.paused) {
      const body = this._player.body as MatterJS.BodyType;
      this.matter.body.setVelocity(body, { x: 0, y: 0 });
      return;
    }

    // While the victim's pop-up plays, and once they are down, the player stays put.
    if (this._killPopup || this._selfDead) {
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
    // ready (see _isReady for the two pairs of tasks).
    const usable = usableStations(
      this._sessionController?.myRole,
      this._tasks.map(task => ({
        name: task.objectName,
        completed: task.isCompleted,
        ready:
          this._mayUseStation(task.objectName) &&
          this._isReady(task) &&
          this._isNextWiringStation(task),
      })),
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

    if (this._stationInReach && Phaser.Input.Keyboard.JustDown(this._interactKey)) {
      this._useStationInReach();
      return;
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

  /** Determines whether the player may use a given station.
   *  Returns true if the station is usable by the player. */
  private _mayUseStation(name: string): boolean {
    const session = this._sessionController;
    return (
      session?.status !== 'IN_PROGRESS' ||
      sabotageFixes.has(name) ||
      session.tasks.some(task => task.stationIds.includes(name))
    );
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
    const draw = () => this._updateCrew();
    this.events.on('postupdate', draw);
    const devKeys = this._devCrewKeys();
    this.events.once('shutdown', () => {
      this.events.off('postupdate', draw);
      devKeys.forEach(([event, handler]) => this.input.keyboard?.off(event, handler));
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
    const intent = this._walkIntent;
    const walking = intent.x !== 0 || intent.y !== 0;
    this._crew?.update(
      this._player.x,
      this._player.y + FEET_BELOW_BODY,
      this.game.loop.delta,
      intent.x,
      walking && !this._openTask() && !this._isPausedForDialog,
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
      const outline = this.add.image(entry.x, entry.y, key).setOrigin(0, 0).setVisible(false);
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

    // Only allow stations this player may use.
    if (!station || !this._mayUseStation(station.name)) {
      return;
    }
    if (!task || !this._isReady(task) || !this._isNextWiringStation(task)) return;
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
      return new GarbageTask(this, station, 'EMPTY GARBAGE', () => this._floatGarbageOut(station));
    }
    if (station === 'SwipeCard') return new SwipeCardTask(this, station);
    if (station === 'SabotageLights') return new LightsTask(this, station);
    if (station === 'AlignUpper' || station === 'AlignLower') return new AlignTask(this, station);
    if (station === 'StabilizeSteering') return new GyroTask(this, station);
    if (station === 'PrimeShields') return new ShieldsTask(this, station);
    if (station === 'DivertPower') return new DivertPowerTask(this, station);
    const outlet = /^AcceptPower(Weapons|Shields|Security)$/.exec(station);
    if (outlet) return new AcceptPowerTask(this, station, outlet[1]);
    if (station === 'ClearAsteroids') {
      return new AsteroidsTask(this, station, () => this._fireHullCannon());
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
      return new ScanTask(this, station, () => ({ x: this._player.x, y: this._player.y }));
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
    const g = this.add.graphics();
    g.fillStyle(0x2a1e35, 1);
    g.fillRoundedRect(-46, -78, 92, 156, 20);
    g.fillStyle(0x3d2a4f, 1);
    g.fillRoundedRect(-38, -70, 76, 140, 16);
    [-28, 28].forEach(dy => {
      g.fillStyle(0x2a1e35, 1);
      g.fillRoundedRect(8, dy - 18, 158, 36, 12);
      g.fillStyle(0x2f6f73, 1);
      g.fillRoundedRect(14, dy - 12, 140, 24, 9);
      g.fillStyle(0x2a1e35, 1);
      g.fillRoundedRect(146, dy - 21, 38, 42, 10);
      g.fillStyle(0xf4e6c8, 1);
      g.fillRoundedRect(151, dy - 15, 28, 30, 8);
    });
    g.fillStyle(0x2a1e35, 1);
    g.fillCircle(0, 0, 42);
    g.fillStyle(0x2f6f73, 1);
    g.fillCircle(0, 0, 34);
    g.fillStyle(0x7fc8b8, 1);
    g.fillCircle(-9, -11, 9);
    this._hullCannon = this.add.container(hullCannon.x, hullCannon.y, [g]).setDepth(5);
  }

  /**
   * Fires the hull cannon once: a short recoil and two beams that shoot out into space and fade.
   * Only this player sees it for now; showing it to everyone needs other players in the ship.
   */
  private _fireHullCannon(): void {
    const cannon = this._hullCannon;
    if (!cannon) return;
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
        this._reportedTasks.has(station)
      ) {
        return;
      }
      this._reportedTasks.add(station);
      session.completeTask(station).catch(err => {
        this._reportedTasks.delete(station);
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
      this._player.setPosition(this._spawnX, this._spawnY);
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

  /**
   * Centres the lobby card in the view. Objects that ignore scrolling are scaled by the camera zoom
   * around the view's centre, so a card centred before the zoom stays centred after it. update()
   * calls this every frame because the view's width follows the window.
   * AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
   */
  private _placeLobbyHUD(): void {
    const camera = this.cameras.main;
    this._lobbyHUD?.setPosition(
      Math.round((camera.width - LOBBY_HUD_WIDTH) / 2),
      Math.round((camera.height - LOBBY_HUD_HEIGHT) / 2),
    );
    this._placeTaskHUD();
  }

  /** Repositions the task HUD when the camera dimensions change. */
  private _placeTaskHUD(): void {
    const camera = this.cameras.main;
    this._taskHUD?.setPosition(
      camera.width / 2 - camera.width / (2 * camera.zoom) + 20,
      camera.height / 2 - camera.height / (2 * camera.zoom) + 20,
    );
  }

  /**
   * Refreshes the in-game task HUD.
   * Everyone in the match sees overall progress; only Crewmates see their assignments.
   */
  private _updateTaskHUD(): void {
    const session = this._sessionController;

    if (!session || session.status !== 'IN_PROGRESS' || !session.isPlayer) {
      this._taskHUD?.setVisible(false);
      return;
    }

    if (!this._taskHUD) {
      const camera = this.cameras.main;

      this._taskHUD = this.add
        .container(0, 0)
        .setDepth(850)
        .setScrollFactor(0)
        .setScale(1 / camera.zoom);
      this._placeTaskHUD();
    }

    this._taskHUD.removeAll(true);
    this._taskHUD.setVisible(true);

    const width = 420;
    const tasks = session.myRole === 'Crewmate' ? session.tasks : [];
    const rows = Math.ceil(tasks.length / 2);
    const height = session.myRole === 'Crewmate' ? Math.max(150, 110 + rows * 28) : 95;
    const completed = session.tasksCompleted;
    const total = session.totalTasks;
    const percentage = total > 0 ? Math.min(1, completed / total) : 0;

    // Background panel
    const background = this.add.graphics();
    background.fillStyle(0x2a1e35, 0.92);
    background.fillRoundedRect(0, 0, width, height, 12);
    background.lineStyle(3, 0xf5a54a, 1);
    background.strokeRoundedRect(0, 0, width, height, 12);
    this._taskHUD.add(background);

    // Shared task progress
    const title = this.add.text(16, 12, 'CREW TASKS', {
      fontFamily: HUD_FONT,
      fontSize: '24px',
      fontStyle: 'bold',
      color: '#f4e6c8',
      resolution: this._textResolution * 2,
    });

    const count = this.add
      .text(width - 16, 12, `${completed} / ${total}`, {
        fontFamily: HUD_FONT,
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#f5a54a',
        resolution: this._textResolution * 2,
      })
      .setOrigin(1, 0);

    this._taskHUD.add([title, count]);

    // Progress bar
    const bar = this.add.graphics();
    bar.fillStyle(0x51445c, 1);
    bar.fillRoundedRect(16, 55, width - 32, 24, 8);

    if (percentage > 0) {
      bar.fillStyle(0x22a06b, 1);
      bar.fillRoundedRect(16, 55, (width - 32) * percentage, 24, 8);
    }

    this._taskHUD.add(bar);

    // Personal task list is private to Crewmates.
    if (session.myRole === 'Crewmate') {
      const taskLines = tasks.map(task => {
        const marker = task.completed ? '[✓]' : '[ ]';
        const requiredStationCount = task.requiredCount ?? task.stationIds.length;

        const progress =
          requiredStationCount > 1
            ? `  ${task.completedStations?.length ?? 0}/${requiredStationCount}`
            : '';

        return `${marker} ${task.name}${progress}`;
      });
      const columns = 2;
      for (let column = 0; column < columns; column++) {
        const columnLines = taskLines.slice(column * rows, (column + 1) * rows);

        const taskList = this.add.text(
          16 + column * ((width - 32) / columns),
          95,
          columnLines.join('\n'),
          {
            fontFamily: HUD_FONT,
            fontSize: '18px',
            color: '#f4e6c8',
            lineSpacing: 7,
            resolution: this._textResolution * 2,
            wordWrap: { width: (width - 32) / columns - 8 },
          },
        );

        this._taskHUD.add(taskList);
      }
    }
  }

  private _isNextWiringStation(task: ShipTask): boolean {
    if (this._sessionController?.status !== 'IN_PROGRESS') return true;
    if (!(task instanceof FixWiringTask)) return true;

    const assignment = this._sessionController?.tasks.find(each => each.taskID === 'Wiring');

    const nextStation = assignment?.stationIds.find(stationId => {
      const assignedTask = this._tasks.find(each => each.objectName === stationId);
      return assignedTask && !assignedTask.isCompleted;
    });

    return task.objectName === nextStation;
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
  }

  private _createLobbyHUD(): void {
    if (this._sessionController?.status === 'IN_PROGRESS') {
      return;
    }

    const hud = this.add.container(0, 0).setDepth(900).setScrollFactor(0);
    this._lobbyHUD = hud;
    this._placeLobbyHUD();

    const bg = this.add.graphics();
    bg.fillStyle(0x0f172a, 0.88);
    bg.fillRoundedRect(0, 0, LOBBY_HUD_WIDTH, LOBBY_HUD_HEIGHT, 16);
    bg.lineStyle(3, 0x3b82f6, 0.9);
    bg.strokeRoundedRect(0, 0, LOBBY_HUD_WIDTH, LOBBY_HUD_HEIGHT, 16);
    hud.add(bg);

    const title = this.add
      .text(450, 40, 'GRAVEYARD SHIFT LOBBY', {
        fontFamily: HUD_FONT,
        fontSize: '34px',
        fontStyle: 'bold',
        color: '#60a5fa',
        resolution: this._textResolution,
      })
      .setOrigin(0.5);
    hud.add(title);

    const statusText = this.add
      .text(450, 85, '', {
        fontFamily: HUD_FONT,
        fontSize: '22px',
        fontStyle: 'bold',
        color: '#facc15',
        resolution: this._textResolution,
      })
      .setOrigin(0.5);
    hud.add(statusText);
    this._lobbyStatusText = statusText;

    const divider = this.add.graphics();
    divider.lineStyle(2, 0x334155, 0.8);
    divider.lineBetween(40, 115, LOBBY_HUD_WIDTH - 40, 115);
    divider.lineBetween(450, 125, 450, 390);
    hud.add(divider);

    const rosterHeader = this.add.text(50, 130, 'PLAYERS IN LOBBY:', {
      fontFamily: HUD_FONT,
      fontSize: '20px',
      fontStyle: 'bold',
      color: '#94a3b8',
      resolution: this._textResolution,
    });
    hud.add(rosterHeader);

    const rosterText = this.add.text(50, 165, '', {
      fontFamily: HUD_FONT,
      fontSize: '22px',
      color: '#e2e8f0',
      lineSpacing: 10,
      resolution: this._textResolution,
    });
    hud.add(rosterText);
    this._lobbyRosterText = rosterText;

    const settingsHeader = this.add.text(480, 130, 'MATCH SETTINGS:', {
      fontFamily: HUD_FONT,
      fontSize: '20px',
      fontStyle: 'bold',
      color: '#60a5fa',
      resolution: this._textResolution,
    });
    hud.add(settingsHeader);

    const settingsSummaryText = this.add.text(480, 165, '', {
      fontFamily: HUD_FONT,
      fontSize: '19px',
      color: '#93c5fd',
      lineSpacing: 8,
      resolution: this._textResolution,
    });
    hud.add(settingsSummaryText);
    this._lobbySettingsSummaryText = settingsSummaryText;

    const settingsBtnContainer = this.add.container(665, 360).setScrollFactor(0);
    hud.add(settingsBtnContainer);
    this._lobbySettingsBtnContainer = settingsBtnContainer;

    const startBtnContainer = this.add.container(450, 445).setScrollFactor(0);
    hud.add(startBtnContainer);
    this._lobbyStartBtnContainer = startBtnContainer;

    const leavePrompt = this.add
      .text(450, 515, 'Press [ESC] to Leave Lobby', {
        fontFamily: HUD_FONT,
        fontSize: '20px',
        color: '#94a3b8',
        fontStyle: 'italic',
        resolution: this._textResolution,
      })
      .setOrigin(0.5);
    hud.add(leavePrompt);

    this._updateLobbyHUD();
  }

  private _updateLobbyHUD(): void {
    this._syncLobbyDoor();
    if (!this._lobbyHUD) return;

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
    const players = controller?.players ?? [];
    const minPlayers = controller?.minPlayers ?? 4;
    const maxPlayers = controller?.maxPlayers ?? 10;
    const isHost = controller?.isHost ?? false;
    const canStart = controller?.canStart ?? false;

    const statusText = this._lobbyStatusText;
    const canStartStatus = canStart ? 'Ready to Start' : 'Waiting for Players';
    statusText?.setText(`${players.length} / ${maxPlayers} Players (${canStartStatus})`);
    statusText?.setColor(canStart ? '#4ade80' : '#facc15');

    const rosterText = this._lobbyRosterText;
    const ourPlayerId = this._townController?.ourPlayer?.id;
    const hostId = controller?.host?.id;

    if (players.length === 0) {
      rosterText?.setText('Waiting for players to join...');
    } else {
      const names = players.slice(0, 5).map(p => {
        let tag = p.userName;
        if (p.id === hostId) tag += ' [HOST]';
        if (p.id === ourPlayerId) tag += ' [YOU]';
        return tag;
      });
      if (players.length > 5) {
        names.push(`...and ${players.length - 5} more`);
      }
      rosterText?.setText(names.join('\n'));
    }

    const settings = controller?.settings ?? defaultImpostorSettings;
    if (this._lobbySettingsSummaryText) {
      const impostorLabel =
        settings.impostorCount !== undefined ? `${settings.impostorCount}` : 'Auto (1-2)';
      const lines = [
        `• Tasks / Crew: ${settings.tasksPerCrewmate}`,
        `• Impostors: ${impostorLabel}`,
        `• Kill Cooldown: ${settings.killCooldownSec}s`,
        `• Sabotage Cooldown: ${settings.sabotageCooldownSec}s`,
        `• Meetings / Player: ${settings.emergencyMeetingsPerPlayer}`,
        `• Voting Duration: ${settings.votingDurationSec}s`,
      ];
      this._lobbySettingsSummaryText.setText(lines.join('\n'));
    }

    if (this._lobbySettingsBtnContainer) {
      this._lobbySettingsBtnContainer.removeAll(true);
      const sBtnW = 260;
      const sBtnH = 44;
      const sBtn = this.add
        .rectangle(0, 0, sBtnW, sBtnH, isHost ? 0x2563eb : 0x334155)
        .setScrollFactor(0)
        .setInteractive({ useHandCursor: true });

      const sBtnText = this.add
        .text(0, 0, isHost ? '⚙️ CONFIGURE SETTINGS' : '⚙️ VIEW SETTINGS', {
          fontFamily: HUD_FONT,
          fontSize: '17px',
          fontStyle: 'bold',
          color: '#ffffff',
          resolution: this._textResolution,
        })
        .setOrigin(0.5);

      sBtn.on('pointerdown', () => {
        if (this._isPausedForDialog || this._townController?.paused || this._isSettingsModalOpen) {
          return;
        }
        this._sessionController?.emit('openSettings');
      });
      sBtn.on('pointerover', () => {
        sBtn.setFillStyle(isHost ? 0x3b82f6 : 0x475569);
      });
      sBtn.on('pointerout', () => {
        sBtn.setFillStyle(isHost ? 0x2563eb : 0x334155);
      });

      this._lobbySettingsBtnContainer.add([sBtn, sBtnText]);
    }

    const startBtnContainer = this._lobbyStartBtnContainer;
    if (!startBtnContainer) return;
    startBtnContainer.removeAll(true);

    if (isHost) {
      const btnW = 360;
      const btnH = 62;

      if (canStart) {
        const startBtn = this.add
          .rectangle(0, 0, btnW, btnH, 0x16a34a)
          .setScrollFactor(0)
          .setInteractive({ useHandCursor: true });

        const btnText = this.add
          .text(0, -9, 'START GAME', {
            fontFamily: HUD_FONT,
            fontSize: '24px',
            fontStyle: 'bold',
            color: '#ffffff',
            resolution: this._textResolution,
          })
          .setOrigin(0.5);

        const subText = this.add
          .text(0, 16, '(Click or Press ENTER)', {
            fontFamily: HUD_FONT,
            fontSize: '15px',
            color: '#bbf7d0',
            resolution: this._textResolution,
          })
          .setOrigin(0.5);

        startBtn.on('pointerdown', async () => {
          if (
            this._isPausedForDialog ||
            this._townController?.paused ||
            this._isSettingsModalOpen
          ) {
            return;
          }
          try {
            await this._sessionController?.startGame();
          } catch (err) {
            console.error('Failed to start game:', err);
            this._showToastNotice(`Error starting match: ${(err as Error).message}`);
          }
        });
        startBtn.on('pointerover', () => {
          startBtn.setFillStyle(0x22c55e);
        });
        startBtn.on('pointerout', () => {
          startBtn.setFillStyle(0x16a34a);
        });

        startBtnContainer.add([startBtn, btnText, subText]);
      } else {
        const waitingBtn = this.add
          .rectangle(0, 0, btnW, btnH, 0x475569, 0.85)
          .setScrollFactor(0)
          .setInteractive({ useHandCursor: true });

        const btnText = this.add
          .text(0, 0, `START GAME (${players.length}/${minPlayers} Players)`, {
            fontFamily: HUD_FONT,
            fontSize: '20px',
            fontStyle: 'bold',
            color: '#cbd5e1',
            resolution: this._textResolution,
          })
          .setOrigin(0.5);

        waitingBtn.on('pointerdown', () => {
          if (
            this._isPausedForDialog ||
            this._townController?.paused ||
            this._isSettingsModalOpen
          ) {
            return;
          }
          this._showToastNotice(
            `Need at least ${minPlayers} players to start ` +
              `(${players.length}/${minPlayers} joined)`,
          );
        });
        waitingBtn.on('pointerover', () => {
          waitingBtn.setFillStyle(0x64748b, 0.95);
        });
        waitingBtn.on('pointerout', () => {
          waitingBtn.setFillStyle(0x475569, 0.85);
        });

        startBtnContainer.add([waitingBtn, btnText]);
      }
    } else {
      const waitingNotice = this.add
        .text(0, 0, 'Waiting for host to start match...', {
          fontFamily: HUD_FONT,
          fontSize: '22px',
          color: '#94a3b8',
          resolution: this._textResolution,
        })
        .setOrigin(0.5);
      startBtnContainer.add(waitingNotice);
    }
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

    const cardBg = this.add.graphics();
    cardBg.fillStyle(0x1e293b, 0.98);
    cardBg.fillRoundedRect(centerX - cardW / 2, centerY - cardH / 2, cardW, cardH, 20);
    cardBg.lineStyle(4, 0xef4444, 1);
    cardBg.strokeRoundedRect(centerX - cardW / 2, centerY - cardH / 2, cardW, cardH, 20);
    dialog.add(cardBg);

    const title = this.add
      .text(centerX, centerY - 140, 'LEAVE MATCH?', {
        fontFamily: HUD_FONT,
        fontSize: '48px',
        fontStyle: 'bold',
        color: '#ef4444',
        resolution: this._textResolution,
      })
      .setOrigin(0.5);
    dialog.add(title);

    const desc = this.add
      .text(
        centerX,
        centerY - 40,
        'Are you sure you want to leave the game in progress?\nYou will forfeit this match.',
        {
          fontFamily: HUD_FONT,
          fontSize: '28px',
          color: '#cbd5e1',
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

    const leaveBtn = this.add
      .rectangle(leaveBtnX, leaveBtnY, btnW, btnH, 0xdc2626)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });

    const leaveBtnText = this.add
      .text(leaveBtnX, leaveBtnY, 'Leave Match', {
        fontFamily: HUD_FONT,
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#ffffff',
        resolution: this._textResolution,
      })
      .setOrigin(0.5);

    leaveBtn.on('pointerdown', async () => {
      this._closeLeaveConfirmDialog();
      await this._leaveShip();
    });
    leaveBtn.on('pointerover', () => {
      leaveBtn.setFillStyle(0xef4444);
    });
    leaveBtn.on('pointerout', () => {
      leaveBtn.setFillStyle(0xdc2626);
    });

    const cancelBtnX = centerX + 190;
    const cancelBtnY = centerY + 100;

    const cancelBtn = this.add
      .rectangle(cancelBtnX, cancelBtnY, btnW, btnH, 0x475569)
      .setScrollFactor(0)
      .setInteractive({ useHandCursor: true });

    const cancelBtnText = this.add
      .text(cancelBtnX, cancelBtnY, 'Cancel', {
        fontFamily: HUD_FONT,
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#ffffff',
        resolution: this._textResolution,
      })
      .setOrigin(0.5);

    cancelBtn.on('pointerdown', () => {
      this._closeLeaveConfirmDialog();
    });
    cancelBtn.on('pointerover', () => {
      cancelBtn.setFillStyle(0x64748b);
    });
    cancelBtn.on('pointerout', () => {
      cancelBtn.setFillStyle(0x475569);
    });

    dialog.add([leaveBtn, leaveBtnText, cancelBtn, cancelBtnText]);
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

    const bg = this.add.graphics();
    bg.fillStyle(0x1e293b, 0.95);
    bg.fillRoundedRect(-280, -25, 560, 50, 10);
    bg.lineStyle(2, 0xeab308, 1);
    bg.strokeRoundedRect(-280, -25, 560, 50, 10);

    const txt = this.add
      .text(0, 0, message, {
        fontFamily: HUD_FONT,
        fontSize: '20px',
        color: '#fef08a',
        fontStyle: 'bold',
        resolution: this._textResolution,
      })
      .setOrigin(0.5);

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
