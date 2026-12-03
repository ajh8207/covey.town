import Express from 'express';
import * as http from 'http';
import CORS from 'cors';
import { AddressInfo } from 'net';
import swaggerUi from 'swagger-ui-express';
import { ValidateError } from 'tsoa';
import fs from 'fs/promises';
import { Server as SocketServer } from 'socket.io';
import { RegisterRoutes } from '../generated/routes';
import TownsStore from './lib/TownsStore';
import { ClientToServerEvents, ServerToClientEvents } from './types/CoveyTownSocket';
import registerDevForceMoveRoutes from './town/impostor/movement/DevForceMoveRoutes';
import registerDevPositionRoutes from './town/impostor/movement/DevPositionRoutes';
import registerDevGhostRoutes from './town/impostor/visibility/DevGhostRoutes';
import { TownsController } from './town/TownsController';
import { logError } from './Utils';

// Create the server instances
const app = Express();
app.use(CORS());
const server = http.createServer(app);
const socketServer = new SocketServer<ClientToServerEvents, ServerToClientEvents>(server, {
  cors: { origin: '*' },
});

// Initialize the towns store with a factory that creates a broadcast emitter for a town
TownsStore.initializeTownsStore((townID: string) => socketServer.to(townID));

// Connect the socket server to the TownsController. We use here the same pattern as tsoa
// (the library that we use for REST), which creates a new controller instance for each request
socketServer.on('connection', socket => {
  new TownsController().joinTown(socket);
});

// Set the default content-type to JSON
app.use(Express.json());

// Add a /docs endpoint that will display swagger auto-generated documentation
app.use('/docs', swaggerUi.serve, async (_req: Express.Request, res: Express.Response) => {
  const swaggerSpec = await fs.readFile('../shared/generated/swagger.json', 'utf-8');
  return res.send(swaggerUi.generateHTML(JSON.parse(swaggerSpec)));
});

// Register the TownsController routes with the express server
RegisterRoutes(app);

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Dev only: lets a browser tab turn a player in DEBUG_TOWN into a ghost. Does nothing unless the
// server is started with DEV_GHOST_ROUTES=true.
registerDevGhostRoutes(app, TownsStore.getInstance());

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Dev only: lets a browser tab make the server move a player in DEBUG_TOWN (a forceMove). Does
// nothing unless the server is started with DEV_FORCEMOVE_ROUTES=true.
registerDevForceMoveRoutes(app, TownsStore.getInstance());

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Dev only: lets a browser tab read what the server knows about a player's position in DEBUG_TOWN
// (last accepted position, its age, the estimate). Does nothing unless the server is started with
// DEV_POSITION_ROUTES=true.
registerDevPositionRoutes(app, TownsStore.getInstance());

// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
// Defence in depth (G19): an error that escapes a socket listener or a promise must not stop the
// whole server and every town on it. It is logged and the server keeps running; the listeners
// check their payloads and catch their own errors first.
process.on('uncaughtException', err => logError(err));
process.on('unhandledRejection', reason => logError(reason));

// Add a middleware for Express to handle errors
app.use(
  (
    err: unknown,
    _req: Express.Request,
    res: Express.Response,
    next: Express.NextFunction,
  ): Express.Response | void => {
    if (err instanceof ValidateError) {
      return res.status(422).json({
        message: 'Validation Failed',
        details: err?.fields,
      });
    }
    if (err instanceof Error) {
      logError(err);
      return res.status(500).json({
        message: 'Internal Server Error',
      });
    }

    return next();
  },
);

// Start the configured server, defaulting to port 8081 if $PORT is not set
server.listen(process.env.PORT || 8081, () => {
  const address = server.address() as AddressInfo;
  // eslint-disable-next-line no-console
  console.log(`Listening on ${address.port}`);
  if (process.env.DEMO_TOWN_ID) {
    TownsStore.getInstance().createTown(process.env.DEMO_TOWN_ID, false);
  }
});
