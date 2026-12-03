// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { randomUUID } from 'crypto';
import { request as httpRequest } from 'http';
import { request as httpsRequest } from 'https';
import { io, Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  ForceMovePayload,
  ImpostorGameState,
  Interactable,
  InteractableCommand,
  PlayerLocation,
  ServerToClientEvents,
  TownJoinResponse,
} from '../src/types/CoveyTownSocket';
import {
  BOT_TICK_MS,
  BOT_USAGE,
  BotOptions,
  SHIP_WALK_HALF_PX,
  WalkBox,
  WalkMode,
  WalkerState,
  botRandom,
  createWalker,
  parseBotOptions,
  relocateWalker,
  resolveTownID,
  stepWalker,
  summaryLines,
  walkSpeed,
} from './botPlanner';
import { defaultSessionSettings } from '../src/town/impostor/SessionSettings';

/**
 * Bot script (plan task DS-8): joins a town like a real browser does and walks around, so a
 * game can be tried with fewer people. Run it from townService with `npm run bot -- --help`.
 *
 * A bot connects with `io(url, { auth: { userName, townID } })`, waits for `initialize`, then
 * every 100 ms sends `playerMovement` while it walks (what the client heartbeat does). It answers
 * every `forceMove` by moving to the spot and sending `forceMoveAck` with the same `seq`, because
 * the server ignores a player's moves until that arrives. With `--join-game` it also sends the
 * `JoinGame` command to the Impostor arcade, so the bots show up in the lobby.
 *
 * Bots walk at most 80% (by default) of the speeds in impostor/movement/MovementSpeeds.ts, so a
 * server speed check never flags them.
 */

type BotSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** How long to wait for `initialize` or a command answer before giving up, in milliseconds. */
const WAIT_MS = 10000;

/** Writes one line to standard output (the script prints through streams, not `console`). */
function print(message: string): void {
  process.stdout.write(`${message}
`);
}

function log(message: string): void {
  print(`[${new Date().toISOString().slice(11, 23)}] ${message}`);
}

function count(counts: Map<string, number>, event: string): void {
  counts.set(event, (counts.get(event) ?? 0) + 1);
}

/** One fake player: its socket, its walk and what it has seen. */
class Bot {
  public readonly name: string;

  private readonly _number: number;

  private readonly _options: BotOptions;

  private readonly _rng: () => number;

  private readonly _homeBox: WalkBox;

  private _box: WalkBox;

  private _mode: WalkMode = 'town';

  private _walker: WalkerState;

  private _socket?: BotSocket;

  private _userID?: string;

  private _arcadeID?: string;

  private _gameState?: ImpostorGameState;

  private _gamePlayers: string[] = [];

  private _hasSentStart = false;

  private _lastTickMs = 0;

  private _wasMoving = false;

  private _forceMovesAnswered = 0;

  private _stepsStanding = 0;

  private _tickTimer?: ReturnType<typeof setInterval>;

  private readonly _pending = new Map<string, (error?: string, payload?: unknown) => void>();

  /** Events this bot received, by name */
  public readonly received = new Map<string, number>();

  /** Events this bot sent, by name */
  public readonly sent = new Map<string, number>();

  /**
   * @param number the bot's number, 1 or more
   * @param options the run's options
   */
  constructor(number: number, options: BotOptions) {
    this._number = number;
    this._options = options;
    this.name = `${options.prefix}${number}`;
    this._rng = botRandom(options.seed, number);
    this._homeBox = options.box;
    this._box = this._homeBox;
    this._walker = createWalker(this._box, this._rng);
  }

  /** True once the bot joined the arcade lobby. */
  public get inGame(): boolean {
    return this._userID !== undefined && this._gamePlayers.includes(this._userID);
  }

  /**
   * Connects to the town and waits for `initialize`.
   *
   * @param url the town service URL
   * @param townID the town to join
   * @throws Error if the server drops the connection first (unknown town ID) or is too slow
   */
  public async connect(url: string, townID: string): Promise<void> {
    const socket: BotSocket = io(url, { auth: { userName: this.name, townID } });
    this._socket = socket;
    socket.onAny(event => count(this.received, event));
    socket.on('forceMove', payload => this._onForceMove(payload));
    socket.on('interactableUpdate', update => this._onInteractableUpdate(update));
    socket.on('commandResponse', response => {
      const done = this._pending.get(response.commandID);
      if (done) {
        this._pending.delete(response.commandID);
        done(response.isOK ? undefined : response.error ?? 'command failed', response.payload);
      }
    });
    const initial = await new Promise<TownJoinResponse>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('no initialize event')), WAIT_MS);
      socket.once('initialize', data => {
        clearTimeout(timer);
        resolve(data);
      });
      socket.once('disconnect', () => {
        clearTimeout(timer);
        reject(new Error(`disconnected before initialize (is "${townID}" a town ID?)`));
      });
      socket.once('connect_error', error => {
        clearTimeout(timer);
        reject(new Error(`cannot connect to ${url}: ${error.message}`));
      });
    });
    this._userID = initial.userID;
    const arcade = initial.interactables.find(
      area => area.type === 'ImpostorArcade' || area.type === 'ImpostorArea',
    );
    this._arcadeID = this._options.arcade ?? arcade?.id;
    log(
      `${this.name} joined as ${initial.userID.slice(0, 8)}, ` +
        `${initial.currentPlayers.length} players seen`,
    );
    // A real client sends where its sprite starts; until then the server has the origin.
    this._send('playerMovement', this._location(false));
  }

  /** Sends JoinGame to the arcade (the bot then shows up in the lobby). */
  public async joinGame(): Promise<void> {
    if (!this._arcadeID) {
      log(`${this.name}: no Impostor arcade in this town, staying in the town`);
      return;
    }
    const payload = (await this._command({ type: 'JoinGame' })) as { gameID: string };
    log(`${this.name} joined the lobby of game ${payload.gameID.slice(0, 8)}`);
  }

  private _command(command: InteractableCommand): Promise<unknown> {
    const socket = this._socket;
    const interactableID = this._arcadeID;
    if (!socket || !interactableID) return Promise.reject(new Error('not connected'));
    const commandID = randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this._pending.delete(commandID);
        reject(new Error(`${command.type} timed out`));
      }, WAIT_MS);
      this._pending.set(commandID, (error, payload) => {
        clearTimeout(timer);
        if (error) reject(new Error(`${command.type} refused: ${error}`));
        else resolve(payload);
      });
      this._send('interactableCommand', { ...command, commandID, interactableID });
    });
  }

  /** Starts sending the walk every BOT_TICK_MS. */
  public startWalking(): void {
    this._lastTickMs = Date.now();
    this._tickTimer = setInterval(() => this._tick(), BOT_TICK_MS);
  }

  /** Whether the match or its state says the bot should stand still. */
  private _mustStand(): boolean {
    const state = this._gameState;
    if (!state || !this._userID || state.status !== 'IN_PROGRESS') return false;
    return state.isMeetingActive || state.deadPlayers.includes(this._userID);
  }

  private _tick(): void {
    const now = Date.now();
    const dtMs = now - this._lastTickMs;
    this._lastTickMs = now;
    if (this._mustStand()) {
      if (this._wasMoving) this._send('playerMovement', this._location(false));
      this._wasMoving = false;
      this._stepsStanding += 1;
      return;
    }
    this._walker = stepWalker(
      this._walker,
      this._box,
      walkSpeed(this._mode, this._options.speedFraction),
      dtMs,
      this._rng,
    );
    if (this._walker.moving || this._wasMoving) {
      this._send('playerMovement', this._location(this._walker.moving));
    }
    this._wasMoving = this._walker.moving;
  }

  private _location(moving: boolean): PlayerLocation {
    return { x: this._walker.x, y: this._walker.y, rotation: this._walker.rotation, moving };
  }

  private _send<E extends keyof ClientToServerEvents>(
    event: E,
    ...args: Parameters<ClientToServerEvents[E]>
  ): void {
    count(this.sent, event);
    // The socket's generic emit type cannot express "this event with its own arguments"
    (this._socket as unknown as { emit(name: string, ...rest: unknown[]): void }).emit(
      event,
      ...args,
    );
  }

  /**
   * The server moved this bot: take the spot, tell the server (it ignores moves until the ack),
   * and from a match spawn on walk on the ship at the ship's speed around that spot.
   */
  private _onForceMove(payload: ForceMovePayload): void {
    const { x = this._walker.x, y = this._walker.y } = payload.location;
    if (payload.reason === 'SPAWN' && this.inGame) {
      // A match started with this bot aboard: from here on its coordinates are the ship's
      this._mode = 'ship';
    }
    if (this._mode === 'ship') {
      this._box = { centerX: x, centerY: y, half: SHIP_WALK_HALF_PX };
    }
    this._walker = relocateWalker(this._walker, x, y);
    if (payload.location.rotation) this._walker.rotation = payload.location.rotation;
    this._wasMoving = false;
    this._forceMovesAnswered += 1;
    this._send('forceMoveAck', payload.seq);
    log(
      `${this.name} forceMove ${payload.reason} to (${Math.round(x)}, ${Math.round(y)}), ` +
        `seq ${payload.seq}, acked`,
    );
  }

  private _onInteractableUpdate(update: Interactable): void {
    if (update.id !== this._arcadeID) return;
    const { game } = update as {
      game?: { id: string; state: ImpostorGameState; players: string[] };
    };
    this._gameState = game?.state;
    this._gamePlayers = game?.players ?? [];
    if (this._mode === 'ship' && (!game || game.state.status === 'OVER' || !this.inGame)) {
      // The match is over for this bot: back to the town walk.
      this._mode = 'town';
      this._box = this._homeBox;
      this._walker = relocateWalker(this._walker, this._homeBox.centerX, this._homeBox.centerY);
      log(`${this.name} left the ship, walking in the town again`);
    }
    if (
      this._options.startGame &&
      this._number === 1 &&
      !this._hasSentStart &&
      game?.state.status === 'WAITING_TO_START' &&
      game.players.length >= defaultSessionSettings.minPlayers
    ) {
      this._hasSentStart = true;
      this._command({ type: 'StartGame', gameID: game.id }).then(
        () => log(`${this.name} started the match`),
        error => log(`${this.name}: ${error.message}`),
      );
    }
  }

  /** One line about this bot for the end of the run. */
  public describe(): string {
    const w = this._walker;
    return (
      `${this.name}: at (${Math.round(w.x)}, ${Math.round(w.y)}) in ${this._mode} mode, ` +
      `${this.inGame ? 'in the lobby/match' : 'not in a game'}, ` +
      `${this._forceMovesAnswered} forceMove(s) answered, ${this._stepsStanding} idle steps`
    );
  }

  /** Stops walking and leaves the town. */
  public stop(): void {
    if (this._tickTimer) clearInterval(this._tickTimer);
    this._socket?.disconnect();
  }
}

/** Sends one JSON request to the town service (Node 18's types have no global fetch). */
function requestJson(url: string, method: 'GET' | 'POST', body?: unknown): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const send = url.startsWith('https') ? httpsRequest : httpRequest;
    const request = send(url, { method, headers: { 'Content-Type': 'application/json' } }, res => {
      let text = '';
      res.on('data', chunk => {
        text += chunk;
      });
      res.on('end', () => {
        if (res.statusCode && res.statusCode >= 400) {
          reject(new Error(`${method} ${url} answered ${res.statusCode}: ${text}`));
        } else {
          resolve(JSON.parse(text));
        }
      });
    });
    request.on('error', error => reject(new Error(`cannot reach ${url}: ${error.message}`)));
    if (body !== undefined) request.write(JSON.stringify(body));
    request.end();
  });
}

/** Looks a town up by ID or friendly name; DEBUG_TOWN is created when it does not exist. */
async function findTownID(url: string, wanted: string): Promise<string> {
  const listed = (await requestJson(`${url}/towns`, 'GET')) as {
    townID: string;
    friendlyName: string;
  }[];
  const found = resolveTownID(listed, wanted);
  if (found) return found;
  if (wanted !== 'DEBUG_TOWN') return wanted;
  const created = (await requestJson(`${url}/towns`, 'POST', {
    friendlyName: wanted,
    isPubliclyListed: true,
  })) as { townID: string };
  return created.townID;
}

async function main(): Promise<void> {
  const options = parseBotOptions(process.argv.slice(2), process.env);
  if (options.help) {
    print(BOT_USAGE);
    return;
  }
  const townID = await findTownID(options.url, options.town);
  log(`town ${options.town} is ${townID}; starting ${options.bots} bot(s) at ${options.url}`);

  const bots: Bot[] = [];
  const state = { stopping: false };
  let finished!: () => void;
  const done = new Promise<void>(resolve => {
    finished = resolve;
  });
  const stop = () => {
    if (state.stopping) return;
    state.stopping = true;
    log('stopping: disconnecting the bots');
    bots.forEach(bot => bot.stop());
    finished();
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  if (options.durationS > 0) setTimeout(stop, options.durationS * 1000);

  // Bots join one after another (the lobby order and the join delay depend on it), so each one
  // starts the next when it is done, until the last bot or until the run is stopped.
  const launchFrom = async (n: number): Promise<void> => {
    if (n > options.bots || state.stopping) return;
    const bot = new Bot(n, options);
    bots.push(bot);
    await bot.connect(options.url, townID);
    if (options.joinGame) {
      await bot.joinGame().catch(error => log(`${bot.name}: ${error.message}`));
    }
    bot.startWalking();
    if (options.joinDelayMs > 0) {
      await new Promise(resolve => {
        setTimeout(resolve, options.joinDelayMs);
      });
    }
    await launchFrom(n + 1);
  };
  await launchFrom(1);
  await done;

  const received = new Map<string, number>();
  const sent = new Map<string, number>();
  bots.forEach(bot => {
    bot.received.forEach((n, event) => received.set(event, (received.get(event) ?? 0) + n));
    bot.sent.forEach((n, event) => sent.set(event, (sent.get(event) ?? 0) + n));
  });
  log(`summary for ${bots.length} bot(s), all bots together:`);
  [...summaryLines('sent', sent), ...summaryLines('received', received)].forEach(line =>
    log(`  ${line}`),
  );
  bots.forEach(bot => log(`  ${bot.describe()}`));
  // Let the disconnects reach the server before the process ends.
  await new Promise(resolve => {
    setTimeout(resolve, 200);
  });
}

main().catch(error => {
  process.stderr.write(`bot: ${error.message}
`);
  process.exitCode = 1;
});
