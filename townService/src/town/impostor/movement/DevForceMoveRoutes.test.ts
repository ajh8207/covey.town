// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import Express from 'express';
import { DEV_GHOST_TOWN_NAME, DevRouteRegistrar } from '../visibility/DevGhostRoutes';
import registerDevForceMoveRoutes, {
  DEV_FORCEMOVE_ENV_VAR,
  DevForceMoveHost,
  DevForceMoveTownSource,
} from './DevForceMoveRoutes';

type Handler = (req: Express.Request, res: Express.Response) => void;

describe('registerDevForceMoveRoutes', () => {
  const handlers = new Map<string, Handler>();
  const app: DevRouteRegistrar = {
    get: jest.fn((path: string, handler: Handler) => handlers.set(path, handler)),
  };
  let host: jest.Mocked<DevForceMoveHost>;
  let towns: jest.Mocked<DevForceMoveTownSource>;
  const switchedOn = { [DEV_FORCEMOVE_ENV_VAR]: 'true' };

  /** Calls the registered route and returns the status code and JSON body it answered with */
  function call(query: Record<string, unknown>) {
    const handler = handlers.get('/dev/forcemove');
    if (!handler) {
      throw new Error('/dev/forcemove was not registered');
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
      forceMove: jest.fn(),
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
    it.each([{}, { [DEV_FORCEMOVE_ENV_VAR]: 'false' }, { [DEV_FORCEMOVE_ENV_VAR]: '1' }])(
      'Registers nothing with the environment %j',
      env => {
        expect(registerDevForceMoveRoutes(app, towns, env)).toBe(false);
        expect(app.get).not.toHaveBeenCalled();
      },
    );
    it('Is off when the process environment does not set the variable', () => {
      const saved = process.env[DEV_FORCEMOVE_ENV_VAR];
      delete process.env[DEV_FORCEMOVE_ENV_VAR];
      try {
        expect(registerDevForceMoveRoutes(app, towns)).toBe(false);
      } finally {
        if (saved !== undefined) {
          process.env[DEV_FORCEMOVE_ENV_VAR] = saved;
        }
      }
    });
  });

  describe('When it is switched on', () => {
    beforeEach(() => {
      expect(registerDevForceMoveRoutes(app, towns, switchedOn)).toBe(true);
    });

    it('Registers one route', () => {
      expect([...handlers.keys()]).toEqual(['/dev/forcemove']);
    });
    it('Moves the nth player and answers with what it did', () => {
      const { status, body } = call({ player: '2', x: '120', y: '340', reason: 'KILL' });
      expect(status).toBe(200);
      expect(body).toEqual({ moved: 'bob', location: { x: 120, y: 340 }, reason: 'KILL' });
      expect(host.forceMove).toHaveBeenCalledTimes(1);
      expect(host.forceMove).toHaveBeenCalledWith('p2', { x: 120, y: 340 }, 'KILL');
    });
    it('Moves a player named by user name', () => {
      call({ name: 'alice', x: '1', y: '2' });
      expect(host.forceMove).toHaveBeenCalledWith('p1', { x: 1, y: 2 }, 'SPAWN');
    });
    it('Takes negative and decimal positions', () => {
      call({ player: '1', x: '-5.5', y: '0' });
      expect(host.forceMove).toHaveBeenCalledWith('p1', { x: -5.5, y: 0 }, 'SPAWN');
    });
    it.each(['MEETING', 'KILL', 'SPAWN'])('Accepts the reason %s', reason => {
      expect(call({ player: '1', x: '1', y: '1', reason }).status).toBe(200);
    });
    it.each([
      ['a reason that does not exist', { reason: 'TELEPORT' }],
      ['a lower case reason', { reason: 'kill' }],
      ['a reason given twice', { reason: ['KILL', 'SPAWN'] }],
    ])('Refuses %s and moves nobody', (_name, extra) => {
      expect(call({ player: '1', x: '1', y: '1', ...extra }).status).toBe(400);
      expect(host.forceMove).not.toHaveBeenCalled();
    });
    it.each([
      ['no x', { player: '1', y: '1' }],
      ['no y', { player: '1', x: '1' }],
      ['an x that is not a number', { player: '1', x: 'left', y: '1' }],
      ['an empty y', { player: '1', x: '1', y: '' }],
      ['an infinite x', { player: '1', x: 'Infinity', y: '1' }],
      ['an x given twice', { player: '1', x: ['1', '2'], y: '1' }],
    ])('Refuses %s and moves nobody', (_name, query) => {
      expect(call(query).status).toBe(400);
      expect(host.forceMove).not.toHaveBeenCalled();
    });
    it.each([
      ['no player named', { x: '1', y: '1' }],
      ['a player number past the last', { player: '3', x: '1', y: '1' }],
      ['player 0', { player: '0', x: '1', y: '1' }],
      ['a name nobody has', { name: 'carol', x: '1', y: '1' }],
    ])('Answers 404 for %s and moves nobody', (_name, query) => {
      expect(call(query).status).toBe(404);
      expect(host.forceMove).not.toHaveBeenCalled();
    });
    it('Answers 404 when there is no DEBUG_TOWN, and moves nobody', () => {
      towns.getTowns.mockReturnValue([{ friendlyName: 'Some other town', townID: 'other' }]);
      expect(call({ player: '1', x: '1', y: '1' }).status).toBe(404);
      expect(host.forceMove).not.toHaveBeenCalled();
    });
    it('Only ever looks at the DEBUG_TOWN, never another town', () => {
      call({ player: '1', x: '1', y: '1' });
      expect(towns.getTownByID).toHaveBeenCalledTimes(1);
      expect(towns.getTownByID).toHaveBeenCalledWith('dev');
    });
  });
});
