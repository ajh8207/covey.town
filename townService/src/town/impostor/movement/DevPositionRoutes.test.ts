// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import Express from 'express';
import { DEV_GHOST_TOWN_NAME, DevRouteRegistrar } from '../visibility/DevGhostRoutes';
import registerDevPositionRoutes, {
  DEV_POSITION_ENV_VAR,
  DevPositionHost,
  DevPositionTownSource,
  WATCH_PAGE,
} from './DevPositionRoutes';
import { SHIP_MOVEMENT_SPEED_PX_PER_S, TOWN_MOVEMENT_SPEED_PX_PER_S } from './MovementSpeeds';

type Handler = (req: Express.Request, res: Express.Response) => void;

describe('registerDevPositionRoutes', () => {
  const handlers = new Map<string, Handler>();
  const app: DevRouteRegistrar = {
    get: jest.fn((path: string, handler: Handler) => handlers.set(path, handler)),
  };
  const nowMs = 50000;
  const now = () => nowMs;
  let host: jest.Mocked<DevPositionHost>;
  let towns: jest.Mocked<DevPositionTownSource>;
  const switchedOn = { [DEV_POSITION_ENV_VAR]: 'true' };
  const walking = { x: 100, y: 200, rotation: 'right' as const, moving: true };

  /** Calls the registered route and returns the status code and JSON body it answered with */
  function call(query: Record<string, unknown>) {
    const handler = handlers.get('/dev/position');
    if (!handler) {
      throw new Error('/dev/position was not registered');
    }
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    handler({ query } as unknown as Express.Request, res as unknown as Express.Response);
    return { status: res.status.mock.calls[0][0], body: res.json.mock.calls[0][0] };
  }

  beforeEach(() => {
    handlers.clear();
    (app.get as jest.Mock).mockClear();
    host = {
      players: [
        { id: 'p1', userName: 'alice' },
        { id: 'p2', userName: 'bob' },
      ],
      lastRecordedPositionOf: jest.fn(id =>
        id === 'p1' ? { location: walking, atMs: nowMs - 80 } : undefined,
      ),
      estimatedLocationOf: jest.fn(id => (id === 'p1' ? { ...walking, x: 114 } : undefined)),
      isInMatch: jest.fn<boolean, [string]>(() => false),
    };
    towns = {
      getTowns: jest.fn(() => [
        { friendlyName: 'Some other town', townID: 'other' },
        { friendlyName: DEV_GHOST_TOWN_NAME, townID: 'dev' },
      ]),
      getTownByID: jest.fn((townID: string) => (townID === 'dev' ? host : undefined)),
    };
  });

  describe('When it is not switched on', () => {
    it.each([{}, { [DEV_POSITION_ENV_VAR]: 'false' }, { [DEV_POSITION_ENV_VAR]: '1' }])(
      'Registers nothing with the environment %j',
      env => {
        expect(registerDevPositionRoutes(app, towns, env, now)).toBe(false);
        expect(app.get).not.toHaveBeenCalled();
      },
    );
    it('Is off when the process environment does not set the variable', () => {
      const saved = process.env[DEV_POSITION_ENV_VAR];
      delete process.env[DEV_POSITION_ENV_VAR];
      try {
        expect(registerDevPositionRoutes(app, towns)).toBe(false);
      } finally {
        if (saved !== undefined) {
          process.env[DEV_POSITION_ENV_VAR] = saved;
        }
      }
    });
  });

  describe('When it is switched on', () => {
    beforeEach(() => {
      expect(registerDevPositionRoutes(app, towns, switchedOn, now)).toBe(true);
    });

    it('Registers the JSON route and its live page', () => {
      expect([...handlers.keys()]).toEqual(['/dev/position', '/dev/position/watch']);
    });
    it('Serves a static page that polls /dev/position with its own query', () => {
      const handler = handlers.get('/dev/position/watch') as Handler;
      const res = { status: jest.fn().mockReturnThis(), type: jest.fn().mockReturnThis() };
      const send = jest.fn();
      Object.assign(res, { send });
      handler(
        { query: { player: '<script>' } } as unknown as Express.Request,
        res as unknown as Express.Response,
      );
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.type).toHaveBeenCalledWith('html');
      expect(send).toHaveBeenCalledWith(WATCH_PAGE);
      expect(WATCH_PAGE).toContain("fetch('/dev/position' + location.search)");
      expect(towns.getTowns).not.toHaveBeenCalled();
    });
    it('Answers with the recorded position, its age, the estimate and the town speed', () => {
      const { status, body } = call({ player: '1' });
      expect(status).toBe(200);
      expect(body).toEqual({
        player: 'alice',
        inMatch: false,
        speedPxPerS: TOWN_MOVEMENT_SPEED_PX_PER_S,
        recorded: walking,
        recordedAgeMs: 80,
        estimate: { ...walking, x: 114 },
      });
      expect(host.lastRecordedPositionOf).toHaveBeenCalledWith('p1');
      expect(host.estimatedLocationOf).toHaveBeenCalledWith('p1');
    });
    it('Shows the ship speed for a player in the match', () => {
      host.isInMatch.mockReturnValue(true);
      const { body } = call({ name: 'alice' });
      expect(body.inMatch).toBe(true);
      expect(body.speedPxPerS).toBe(SHIP_MOVEMENT_SPEED_PX_PER_S);
    });
    it('Answers with nulls for a player the server has no position for yet', () => {
      const { status, body } = call({ name: 'bob' });
      expect(status).toBe(200);
      expect(body).toMatchObject({ recorded: null, recordedAgeMs: null, estimate: null });
    });
    it.each([
      ['no player named', {}],
      ['a player number past the last', { player: '3' }],
      ['player 0', { player: '0' }],
      ['a name nobody has', { name: 'carol' }],
    ])('Answers 404 for %s', (_name, query) => {
      expect(call(query).status).toBe(404);
      expect(host.lastRecordedPositionOf).not.toHaveBeenCalled();
    });
    it('Answers 404 when there is no DEBUG_TOWN', () => {
      towns.getTowns.mockReturnValue([{ friendlyName: 'Some other town', townID: 'other' }]);
      expect(call({ player: '1' }).status).toBe(404);
    });
    it('Only ever looks at the DEBUG_TOWN, never another town', () => {
      call({ player: '1' });
      expect(towns.getTownByID).toHaveBeenCalledTimes(1);
      expect(towns.getTownByID).toHaveBeenCalledWith('dev');
    });
  });
});
