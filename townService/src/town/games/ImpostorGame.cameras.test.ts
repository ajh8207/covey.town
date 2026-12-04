// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { createPlayerForTesting } from '../../TestUtils';
import Player from '../../lib/Player';
import { ImpostorPrivateState, PlayerID, PlayerLocation } from '../../types/CoveyTownSocket';
import { SECURITY_CAMERAS, monitorDesk } from '../impostor/cameras/SecurityCameras';
import FakeClock from '../impostor/FakeClock';
import { emergencyButtonSpot } from '../impostor/InteractionReach';
import SessionHost from '../impostor/SessionHost';
import VisibilityPolicy from '../impostor/visibility/VisibilityPolicy';
import ImpostorGame from './ImpostorGame';

function at(x: number, y: number): PlayerLocation {
  return { x, y, rotation: 'front', moving: false };
}

/** Where a player sits at the monitor desk. */
const chair = at(monitorDesk.x, monitorDesk.y + 150);

describe('Security cameras (watching, the red light and what a watcher is sent)', () => {
  let clock: FakeClock;
  let locations: Map<PlayerID, PlayerLocation>;
  let privateStates: Map<PlayerID, ImpostorPrivateState>;
  let policy: VisibilityPolicy | undefined;
  let resyncCount: number;
  let game: ImpostorGame;
  let impostor: Player;
  let watcher: Player;
  let other: Player;
  let third: Player;

  /** A spot in the upper hallway, in the first camera's picture */
  const onCamera = at(SECURITY_CAMERAS[0].focusX, SECURITY_CAMERAS[0].focusY);
  /** A spot far from every camera and from the monitor desk */
  const offCamera = at(5100, 2400);

  const watch = (player: Player) =>
    game.applyMove({ playerID: player.id, gameID: game.id, move: { moveType: 'WatchCameras' } });
  const stop = (player: Player) =>
    game.applyMove({
      playerID: player.id,
      gameID: game.id,
      move: { moveType: 'StopWatchingCameras' },
    });

  beforeEach(() => {
    clock = new FakeClock(1_000_000);
    locations = new Map();
    privateStates = new Map();
    resyncCount = 0;
    policy = undefined;
    const host: SessionHost = {
      setVisibilityPolicy(next) {
        policy = next;
      },
      resyncPositions() {
        resyncCount += 1;
      },
      forceMove(playerID, location) {
        if (location.x !== undefined && location.y !== undefined) {
          locations.set(playerID, at(location.x, location.y));
        }
      },
      sendPrivateState(playerID, state) {
        privateStates.set(playerID, state);
      },
      sendTaskEffect() {},
      sendVentEffect() {},
      estimatedLocationOf: playerID => locations.get(playerID),
      isInMatch: () => true,
      setPlayersInMatch() {},
      setPlayersAboard() {},
      setMeetingActive() {},
    };
    game = new ImpostorGame(host, clock);
    const players = Array.from({ length: 4 }, () => createPlayerForTesting());
    players.forEach(p => game.join(p));
    game.startGame(players[0]);
    const impostorID = Array.from(game.impostorIDs())[0];
    impostor = players.find(p => p.id === impostorID) as Player;
    [watcher, other, third] = players.filter(p => p.id !== impostorID);
    locations.set(watcher.id, chair);
    locations.set(other.id, offCamera);
    locations.set(third.id, offCamera);
    locations.set(impostor.id, offCamera);
    resyncCount = 0;
  });

  afterEach(() => {
    game.endGame();
  });

  it('lights the cameras while a living player watches, and darkens them when they stop', () => {
    expect(game.state.camerasWatched).toBe(false);
    watch(watcher);
    expect(game.state.camerasWatched).toBe(true);
    expect(privateStates.get(watcher.id)?.watchingCameras).toBe(true);
    expect(resyncCount).toBe(1);
    stop(watcher);
    expect(game.state.camerasWatched).toBe(false);
    expect(privateStates.get(watcher.id)?.watchingCameras).toBeUndefined();
  });

  it('never says who is watching: nobody else gets the private flag', () => {
    const before = { ...game.state, camerasWatched: undefined };
    watch(watcher);
    expect(privateStates.get(other.id)?.watchingCameras).toBeUndefined();
    // The public state changes in one field only: the light, which carries no player
    expect({ ...game.state, camerasWatched: undefined }).toEqual(before);
  });

  it('keeps the lights on until the last living watcher leaves', () => {
    locations.set(other.id, chair);
    watch(watcher);
    watch(other);
    stop(watcher);
    expect(game.state.camerasWatched).toBe(true);
    stop(other);
    expect(game.state.camerasWatched).toBe(false);
  });

  it('refuses to watch from far away from the monitor desk', () => {
    locations.set(watcher.id, at(monitorDesk.x + 900, monitorDesk.y));
    expect(() => watch(watcher)).toThrow('out of range');
    expect(game.state.camerasWatched).toBe(false);
  });

  it('refuses to watch when the player position is unknown', () => {
    locations.delete(watcher.id);
    expect(() => watch(watcher)).toThrow();
  });

  it('refuses to watch during a meeting', () => {
    locations.set(other.id, at(emergencyButtonSpot.x, emergencyButtonSpot.y));
    game.applyMove({ playerID: other.id, gameID: game.id, move: { moveType: 'CallMeeting' } });
    locations.set(watcher.id, chair);
    expect(() => watch(watcher)).toThrow('while the crew roams');
  });

  it('ignores a stop from a player who is not watching', () => {
    expect(() => stop(watcher)).not.toThrow();
    expect(resyncCount).toBe(0);
  });

  it('watching twice does not resync twice', () => {
    watch(watcher);
    watch(watcher);
    expect(resyncCount).toBe(1);
  });

  describe('what a watcher is sent', () => {
    it('sends a living watcher a player in a camera picture, far beyond their own sight', () => {
      locations.set(other.id, onCamera);
      expect(policy?.canSee(watcher.id, other.id)).toBe(false);
      watch(watcher);
      expect(policy?.canSee(watcher.id, other.id)).toBe(true);
    });

    it('sends a watcher nobody who stands outside every camera picture', () => {
      watch(watcher);
      expect(policy?.canSee(watcher.id, other.id)).toBe(false);
    });

    it('covers all four cameras', () => {
      watch(watcher);
      SECURITY_CAMERAS.forEach(camera => {
        locations.set(other.id, at(camera.focusX, camera.focusY));
        expect(policy?.canSee(watcher.id, other.id)).toBe(true);
      });
    });

    it('sends nothing more to somebody who is not watching', () => {
      locations.set(other.id, onCamera);
      watch(watcher);
      expect(policy?.canSee(third.id, other.id)).toBe(false);
    });

    it('takes the extra sight away when the watcher stops', () => {
      locations.set(other.id, onCamera);
      watch(watcher);
      stop(watcher);
      expect(policy?.canSee(watcher.id, other.id)).toBe(false);
    });

    it('takes the extra sight away from a watcher who walks away from the desk', () => {
      const far = SECURITY_CAMERAS[1];
      locations.set(other.id, at(far.focusX, far.focusY));
      watch(watcher);
      expect(policy?.canSee(watcher.id, other.id)).toBe(true);
      locations.set(watcher.id, at(monitorDesk.x + 900, monitorDesk.y));
      expect(policy?.canSee(watcher.id, other.id)).toBe(false);
    });

    it('does not show a player who is dead to a living watcher (ghosts stay hidden)', () => {
      locations.set(other.id, onCamera);
      game.markDead(other.id);
      watch(watcher);
      expect(policy?.canSee(watcher.id, other.id)).toBe(false);
    });
  });

  describe('when the watch ends by itself', () => {
    it('ends for everyone and darkens the lights when a meeting starts', () => {
      watch(watcher);
      locations.set(other.id, at(emergencyButtonSpot.x, emergencyButtonSpot.y));
      game.applyMove({ playerID: other.id, gameID: game.id, move: { moveType: 'CallMeeting' } });
      expect(game.state.camerasWatched).toBe(false);
      expect(privateStates.get(watcher.id)?.watchingCameras).toBeUndefined();
    });

    it('ends when the watcher is killed, and the lights go out', () => {
      watch(watcher);
      locations.set(impostor.id, at(chair.x + 20, chair.y));
      clock.advance(30_000);
      game.applyMove({
        playerID: impostor.id,
        gameID: game.id,
        move: { moveType: 'KillPlayer', victimID: watcher.id },
      });
      expect(game.state.deadPlayers).toContain(watcher.id);
      expect(game.state.camerasWatched).toBe(false);
    });

    it('ends when the game ends', () => {
      watch(watcher);
      game.endGame();
      expect(game.state.camerasWatched).toBe(false);
    });

    it('ends when the watcher leaves the game', () => {
      watch(watcher);
      game.leave(watcher);
      expect(game.state.camerasWatched).toBe(false);
    });
  });

  describe('ghosts', () => {
    it('lets a ghost watch but leaves the lights off, as in Among Us', () => {
      game.markDead(other.id);
      locations.set(other.id, chair);
      watch(other);
      expect(privateStates.get(other.id)?.watchingCameras).toBe(true);
      expect(game.state.camerasWatched).toBe(false);
    });

    it('does not let a ghost darken a light a living watcher put on', () => {
      watch(watcher);
      game.markDead(other.id);
      locations.set(other.id, chair);
      watch(other);
      stop(other);
      expect(game.state.camerasWatched).toBe(true);
    });
  });
});
