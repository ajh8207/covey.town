// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import {
  SHIP_MOVEMENT_SPEED_PX_PER_S,
  TOWN_MOVEMENT_SPEED_PX_PER_S,
} from '../src/town/impostor/movement/MovementSpeeds';
import { createSeededRandom } from '../src/town/impostor/SeededRandom';
import type { Direction } from '../src/types/CoveyTownSocket';

/**
 * The pure parts of the bot script (scripts/bot.ts): option parsing and the walk planner. Nothing
 * here touches a socket, a timer or the clock, so jest can test it directly.
 */

/** How often a bot sends its position while it walks, in milliseconds (the client heartbeat). */
export const BOT_TICK_MS = 100;

/**
 * The longest time one step may cover, in milliseconds. A stalled timer would otherwise produce
 * one huge step; capping it keeps every step below what the real heartbeat would send.
 */
export const MAX_STEP_MS = 250;

/** Half the side of the square a bot walks in once the match has put it on the ship, in pixels. */
export const SHIP_WALK_HALF_PX = 150;

/** The most bots one run may start (the EX-6 load test raises the count, not the limit). */
export const MAX_BOT_COUNT = 1000;

/** A square, in map pixels, that a bot walks around in. */
export interface WalkBox {
  /** Center x */
  centerX: number;
  /** Center y */
  centerY: number;
  /** Half the side length: the bot stays within centerX ± half and centerY ± half */
  half: number;
}

/** Everything a run of the bot script can be told, after defaults are filled in. */
export interface BotOptions {
  /** Base URL of the town service */
  url: string;
  /** A town ID or a friendly name (DEBUG_TOWN is created if it does not exist yet) */
  town: string;
  /** How many bots to start */
  bots: number;
  /** Bot names are the prefix plus a running number: Bot1, Bot2, ... */
  prefix: string;
  /** Whether each bot sends JoinGame to the Impostor arcade after joining the town */
  joinGame: boolean;
  /** Whether the first bot sends StartGame once the lobby has enough players */
  startGame: boolean;
  /** The arcade's interactable ID, or undefined to take the first one in the `initialize` list */
  arcade?: string;
  /** How long to run, in seconds; 0 runs until Ctrl+C */
  durationS: number;
  /** The town walking area (the default is around the Tiled map's Spawn Point in indoors.json) */
  box: WalkBox;
  /** Fraction of the legal speed to walk at, in (0, 1]: a margin so jitter never exceeds it */
  speedFraction: number;
  /** Seed of the walk's random numbers, so a run can be repeated */
  seed: string;
  /** Pause between starting one bot and the next, in milliseconds */
  joinDelayMs: number;
}

/** The options when nothing is given. */
export const defaultBotOptions: BotOptions = {
  url: 'http://localhost:8081',
  town: 'DEBUG_TOWN',
  bots: 3,
  prefix: 'Bot',
  joinGame: false,
  startGame: false,
  durationS: 30,
  box: { centerX: 3110, centerY: 855, half: 120 },
  speedFraction: 0.8,
  seed: 'bot',
  joinDelayMs: 200,
};

/** The text printed for --help. */
export const BOT_USAGE = [
  'Usage: npm run bot -- [options]   (in townService; the town service must be running)',
  '  --url <url>           town service URL           (env BOT_URL, default http://localhost:8081)',
  '  --town <id|name>      town ID or friendly name    (env BOT_TOWN, default DEBUG_TOWN)',
  '  --bots <n>            number of bots, 1-1000      (env BOT_COUNT, default 3)',
  '  --prefix <text>       bot name prefix             (env BOT_PREFIX, default Bot)',
  '  --join-game           join the Impostor arcade lobby   (env BOT_JOIN_GAME=true)',
  '  --start-game          first bot starts the match once 4 are in the lobby',
  '                        (env BOT_START_GAME=true; implies --join-game)',
  '  --arcade <id>         arcade interactable ID      (env BOT_ARCADE, default: first listed)',
  '  --duration <seconds>  run time, 0 = until Ctrl+C  (env BOT_DURATION_S, default 30)',
  '  --box <x,y,half>      town walking square         (env BOT_BOX, default 3110,855,120)',
  '  --speed-fraction <f>  share of legal speed, 0<f<=1  (env BOT_SPEED_FRACTION, default 0.8)',
  '  --seed <text>         random seed                 (env BOT_SEED, default bot)',
  '  --join-delay <ms>     delay between bot joins     (env BOT_JOIN_DELAY_MS, default 200)',
  '  --help                show this text',
].join('\n');

const flagToEnv: Record<string, string> = {
  'url': 'BOT_URL',
  'town': 'BOT_TOWN',
  'bots': 'BOT_COUNT',
  'prefix': 'BOT_PREFIX',
  'join-game': 'BOT_JOIN_GAME',
  'start-game': 'BOT_START_GAME',
  'arcade': 'BOT_ARCADE',
  'duration': 'BOT_DURATION_S',
  'box': 'BOT_BOX',
  'speed-fraction': 'BOT_SPEED_FRACTION',
  'seed': 'BOT_SEED',
  'join-delay': 'BOT_JOIN_DELAY_MS',
};

const booleanFlags = new Set(['join-game', 'start-game', 'help']);

function numberFrom(name: string, text: string): number {
  const value = Number(text);
  if (text.trim() === '' || !Number.isFinite(value)) {
    throw new Error(`${name} must be a number, got "${text}"`);
  }
  return value;
}

function booleanFrom(name: string, text: string): boolean {
  if (['true', '1', 'yes'].includes(text.toLowerCase())) return true;
  if (['false', '0', 'no'].includes(text.toLowerCase())) return false;
  throw new Error(`${name} must be true or false, got "${text}"`);
}

/**
 * Reads a walking square written as `x,y,half`.
 *
 * @param text e.g. `3110,855,120`
 * @throws Error if it is not three numbers or the half side is not positive
 */
export function parseWalkBox(text: string): WalkBox {
  const parts = text.split(',');
  if (parts.length !== 3) {
    throw new Error(`box must be x,y,half, got "${text}"`);
  }
  const [centerX, centerY, half] = parts.map(part => numberFrom('box', part));
  if (half <= 0) {
    throw new Error('box half size must be positive');
  }
  return { centerX, centerY, half };
}

/**
 * Builds the run's options. A command-line flag wins over an environment variable, which wins
 * over the default.
 *
 * @param argv the arguments after the script name, e.g. `['--bots', '5', '--join-game']`
 * @param env the environment variables to read (process.env)
 * @returns the options, plus `help` when --help was given
 * @throws Error naming the bad flag or value
 */
export function parseBotOptions(
  argv: ReadonlyArray<string>,
  env: Readonly<Record<string, string | undefined>>,
): BotOptions & { help: boolean } {
  const given = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      throw new Error(`unexpected argument "${arg}" (see --help)`);
    }
    const name = arg.slice(2);
    if (name !== 'help' && !(name in flagToEnv)) {
      throw new Error(`unknown option --${name} (see --help)`);
    }
    if (booleanFlags.has(name)) {
      given.set(name, 'true');
    } else {
      i += 1;
      if (i >= argv.length) {
        throw new Error(`--${name} needs a value`);
      }
      given.set(name, argv[i]);
    }
  }
  const read = (name: string): string | undefined => {
    const fromFlag = given.get(name);
    if (fromFlag !== undefined) return fromFlag;
    const fromEnv = env[flagToEnv[name]];
    return fromEnv !== undefined && fromEnv !== '' ? fromEnv : undefined;
  };

  const options: BotOptions = { ...defaultBotOptions, box: { ...defaultBotOptions.box } };
  options.url = read('url') ?? options.url;
  options.town = read('town') ?? options.town;
  options.prefix = read('prefix') ?? options.prefix;
  options.seed = read('seed') ?? options.seed;
  options.arcade = read('arcade');
  const bots = read('bots');
  if (bots !== undefined) options.bots = numberFrom('bots', bots);
  const duration = read('duration');
  if (duration !== undefined) options.durationS = numberFrom('duration', duration);
  const fraction = read('speed-fraction');
  if (fraction !== undefined) options.speedFraction = numberFrom('speed-fraction', fraction);
  const delay = read('join-delay');
  if (delay !== undefined) options.joinDelayMs = numberFrom('join-delay', delay);
  const box = read('box');
  if (box !== undefined) options.box = parseWalkBox(box);
  const startGame = read('start-game');
  if (startGame !== undefined) options.startGame = booleanFrom('start-game', startGame);
  const joinGame = read('join-game');
  if (joinGame !== undefined) options.joinGame = booleanFrom('join-game', joinGame);
  if (options.startGame) options.joinGame = true;

  if (!Number.isInteger(options.bots) || options.bots < 1 || options.bots > MAX_BOT_COUNT) {
    throw new Error(`bots must be a whole number from 1 to ${MAX_BOT_COUNT}`);
  }
  if (options.durationS < 0) throw new Error('duration must be 0 or more');
  if (options.joinDelayMs < 0) throw new Error('join-delay must be 0 or more');
  if (options.speedFraction <= 0 || options.speedFraction > 1) {
    throw new Error('speed-fraction must be above 0 and at most 1 (bots never exceed the limit)');
  }
  return { ...options, help: given.has('help') };
}

/**
 * Finds the town a run should join.
 *
 * @param towns the publicly listed towns (GET /towns)
 * @param wanted a town ID or a friendly name
 * @returns the town's ID, or undefined when no listed town matches by ID or by name. A private
 * town is not listed, so the caller may still try `wanted` as an ID.
 */
export function resolveTownID(
  towns: ReadonlyArray<{ townID: string; friendlyName: string }>,
  wanted: string,
): string | undefined {
  const byID = towns.find(town => town.townID === wanted);
  if (byID) return byID.townID;
  return towns.find(town => town.friendlyName === wanted)?.townID;
}

/** Where a bot walks: in the town, or on the ship once a match has started. */
export type WalkMode = 'town' | 'ship';

/**
 * @param mode where the bot is
 * @param fraction the share of the legal speed to use, in (0, 1]
 * @returns the walking speed in pixels per second, never above the server's limit for that mode
 */
export function walkSpeed(mode: WalkMode, fraction: number): number {
  const limit = mode === 'ship' ? SHIP_MOVEMENT_SPEED_PX_PER_S : TOWN_MOVEMENT_SPEED_PX_PER_S;
  return limit * Math.min(Math.max(fraction, 0), 1);
}

/** A bot's walk: where it is and where it is heading. */
export interface WalkerState {
  /** Center x */
  x: number;
  /** Center y */
  y: number;
  /** The way the sprite faces */
  rotation: Direction;
  /** True while this step moved the bot */
  moving: boolean;
  /** The point it is walking to, if any */
  target?: { x: number; y: number };
  /** How much longer it stands still, in milliseconds */
  pauseMs: number;
}

/** The facing for a movement of (dx, dy): sideways wins ties; y grows downwards. */
function facing(dx: number, dy: number, previous: Direction): Direction {
  if (dx === 0 && dy === 0) return previous;
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'front' : 'back';
}

function pointInBox(box: WalkBox, rng: () => number): { x: number; y: number } {
  return {
    x: box.centerX + (rng() * 2 - 1) * box.half,
    y: box.centerY + (rng() * 2 - 1) * box.half,
  };
}

/**
 * Starts a walk at a random point inside the box, standing still.
 *
 * @param box the walking square
 * @param rng random numbers in [0, 1)
 */
export function createWalker(box: WalkBox, rng: () => number): WalkerState {
  const start = pointInBox(box, rng);
  return { x: start.x, y: start.y, rotation: 'front', moving: false, pauseMs: 0 };
}

/**
 * Puts a walk at a new spot (where the server forced the bot to, say) and makes it choose a new
 * target from there.
 *
 * @param state the walk so far
 * @param x the new x
 * @param y the new y
 */
export function relocateWalker(state: WalkerState, x: number, y: number): WalkerState {
  return { ...state, x, y, moving: false, target: undefined, pauseMs: 0 };
}

/**
 * One step of a random walk: head for a random point in the box in a straight line, sometimes
 * stand still for a moment on arrival, then pick another point.
 *
 * The distance covered is at most speed * dt (Euclidean), so a diagonal is never faster than a
 * straight line. Targets are always inside the box; a bot that starts outside it (after a forced
 * move) walks to a target inside it and so comes back in.
 *
 * @param state the walk so far (not changed)
 * @param box the walking square
 * @param speedPxPerS the speed to walk at, in pixels per second (see walkSpeed)
 * @param dtMs the time since the last step, in milliseconds (capped to MAX_STEP_MS)
 * @param rng random numbers in [0, 1)
 * @returns the new state; `moving` is false for a step spent standing still
 */
export function stepWalker(
  state: WalkerState,
  box: WalkBox,
  speedPxPerS: number,
  dtMs: number,
  rng: () => number,
): WalkerState {
  const elapsedMs = Math.min(Math.max(dtMs, 0), MAX_STEP_MS);
  if (state.pauseMs > 0) {
    return { ...state, moving: false, pauseMs: Math.max(0, state.pauseMs - elapsedMs) };
  }
  const target = state.target ?? pointInBox(box, rng);
  const dx = target.x - state.x;
  const dy = target.y - state.y;
  const distance = Math.hypot(dx, dy);
  const reach = (speedPxPerS * elapsedMs) / 1000;
  if (distance <= reach) {
    // Arrived: stop here, and now and then stand a while before the next target.
    const pauseMs = rng() < 0.3 ? 500 + rng() * 1500 : 0;
    return {
      x: target.x,
      y: target.y,
      rotation: facing(dx, dy, state.rotation),
      moving: distance > 0,
      target: undefined,
      pauseMs,
    };
  }
  return {
    x: state.x + (dx / distance) * reach,
    y: state.y + (dy / distance) * reach,
    rotation: facing(dx, dy, state.rotation),
    moving: true,
    target,
    pauseMs: 0,
  };
}

/**
 * Builds the random number generator for one bot, so that a bot's walk depends only on the seed
 * and its own number (not on how many other bots run).
 *
 * @param seed the run's seed
 * @param botNumber the bot's number, 1 or more
 */
export function botRandom(seed: string, botNumber: number): () => number {
  return createSeededRandom(`${seed}:${botNumber}`);
}

/**
 * Turns event counts into the one line per event type printed when a run ends.
 *
 * @param label what the counts are about, e.g. `received`
 * @param counts how many times each event type happened
 * @returns lines such as `received playerMoved x120`, sorted by event name
 */
export function summaryLines(label: string, counts: ReadonlyMap<string, number>): string[] {
  return [...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([event, count]) => `${label} ${event} x${count}`);
}
