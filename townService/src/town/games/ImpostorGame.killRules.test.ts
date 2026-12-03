// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import assert from 'assert';
import { mock } from 'jest-mock-extended';
import { emergencyButtonSpot } from '../impostor/InteractionReach';
import { createPlayerForTesting } from '../../TestUtils';
import Player from '../../lib/Player';
import { PlayerLocation } from '../../types/CoveyTownSocket';
import FakeClock from '../impostor/FakeClock';
import { KILL_INVALID_TARGET, KILL_WRONG_PHASE } from '../impostor/kills/KillValidator';
import SessionHost from '../impostor/SessionHost';
import ImpostorGame from './ImpostorGame';

/**
 * DS-16 on the real session: the kill rules hold through `applyMove`, the same entry point a
 * socket request takes, with a mocked host and two Impostors among six players.
 */
describe('ImpostorGame kill rules (DS-16)', () => {
  let host: SessionHost;
  let clock: FakeClock;
  let game: ImpostorGame;
  let impostors: Player[];
  let crewmates: Player[];
  const locations = new Map<string, PlayerLocation>();

  const standAt = (player: Player, x: number) =>
    locations.set(player.id, { x, y: 4000, moving: false, rotation: 'front' });

  const kill = (killer: Player, victim: Player) =>
    game.applyMove({
      gameID: game.id,
      playerID: killer.id,
      move: { moveType: 'KillPlayer', victimID: victim.id },
    });

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['performance'] });
    host = mock<SessionHost>();
    host.estimatedLocationOf = jest.fn((id: string) => locations.get(id));
    clock = new FakeClock(1000000);
    locations.clear();
    game = new ImpostorGame(host, clock);
    const players = Array.from({ length: 6 }, () => createPlayerForTesting());
    players.forEach(eachPlayer => game.join(eachPlayer));
    game.updateSettings(players[0], { impostorCount: 2 });
    game.startGame(players[0]);

    impostors = players.filter(p => game.assignedRoles?.[p.id] === 'Impostor');
    crewmates = players.filter(p => game.assignedRoles?.[p.id] === 'Crewmate');
    assert(impostors.length === 2);
    assert(crewmates.length === 4);
    // Both Impostors and the first Crewmate stand next to each other, well inside kill range.
    standAt(impostors[0], 5000);
    standAt(impostors[1], 5100);
    standAt(crewmates[0], 5050);
    standAt(crewmates[1], 5060);
    clock.advance(game.settings.killCooldownSec * 1000);
    (host.forceMove as jest.Mock).mockClear();
    (host.resyncPositions as jest.Mock).mockClear();
  });

  afterEach(() => {
    game.endGame();
    jest.useRealTimers();
  });

  it('Starts the match with two Impostors, who are both alive', () => {
    expect(game.impostorIDs().size).toBe(2);
    impostors.forEach(eachImpostor =>
      expect(game.livingPlayerIDs().has(eachImpostor.id)).toBe(true),
    );
  });

  describe('Impostors cannot eliminate other Impostors', () => {
    it('Throws KILL_INVALID_TARGET and leaves the other Impostor alive', () => {
      expect(() => kill(impostors[0], impostors[1])).toThrow(KILL_INVALID_TARGET);
      expect(() => kill(impostors[1], impostors[0])).toThrow(KILL_INVALID_TARGET);
      impostors.forEach(eachImpostor =>
        expect(game.livingPlayerIDs().has(eachImpostor.id)).toBe(true),
      );
      expect(game.state.deadPlayers).toEqual([]);
    });
    it('Changes nothing: no body, no cooldown, no move, no resync', () => {
      const cooldownBefore = game.killCooldownEndsAtOf(impostors[0].id);
      expect(() => kill(impostors[0], impostors[1])).toThrow(KILL_INVALID_TARGET);
      expect(game.state.bodies).toHaveLength(0);
      expect(game.killCooldownEndsAtOf(impostors[0].id)).toBe(cooldownBefore);
      expect(host.forceMove).not.toHaveBeenCalled();
      expect(host.resyncPositions).not.toHaveBeenCalled();
    });
    it('Gives the same answer when the partner is far away or the killer is on cooldown', () => {
      standAt(impostors[1], 90000);
      expect(() => kill(impostors[0], impostors[1])).toThrow(KILL_INVALID_TARGET);
      kill(impostors[0], crewmates[0]);
      // Impostor 0 is now on cooldown; the partner is still refused with the same message.
      expect(() => kill(impostors[0], impostors[1])).toThrow(KILL_INVALID_TARGET);
    });
    it('Still lets an Impostor kill a Crewmate with the partner standing there', () => {
      kill(impostors[0], crewmates[0]);
      expect(game.livingPlayerIDs().has(crewmates[0].id)).toBe(false);
    });
  });

  describe('Nobody can be eliminated during a meeting', () => {
    beforeEach(() => {
      // The caller stands at the emergency button: the server refuses a meeting called from
      // anywhere else (G19 range check).
      locations.set(crewmates[1].id, {
        x: emergencyButtonSpot.x,
        y: emergencyButtonSpot.y,
        moving: false,
        rotation: 'front',
      });
      game.applyMove({
        gameID: game.id,
        playerID: crewmates[1].id,
        move: { moveType: 'CallMeeting' },
      });
      expect(game.state.isMeetingActive).toBe(true);
    });
    it('Throws KILL_WRONG_PHASE for an Impostor aiming at a Crewmate', () => {
      expect(() => kill(impostors[0], crewmates[0])).toThrow(KILL_WRONG_PHASE);
      expect(game.livingPlayerIDs().has(crewmates[0].id)).toBe(true);
    });
    it('Throws KILL_WRONG_PHASE whoever the killer and the victim are', () => {
      expect(() => kill(impostors[0], impostors[1])).toThrow(KILL_WRONG_PHASE);
      expect(() => kill(crewmates[0], impostors[0])).toThrow(KILL_WRONG_PHASE);
    });
    it('Changes nothing: no body, no death, no move', () => {
      expect(() => kill(impostors[0], crewmates[0])).toThrow(KILL_WRONG_PHASE);
      expect(game.state.bodies).toHaveLength(0);
      expect(game.state.deadPlayers).toEqual([]);
      expect(host.forceMove).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), 'KILL');
    });
  });

  describe('Simultaneous eliminations of the same player register once', () => {
    it('Kills once for two requests from two Impostors back to back, with one body', () => {
      kill(impostors[0], crewmates[0]);
      expect(() => kill(impostors[1], crewmates[0])).toThrow(KILL_INVALID_TARGET);
      expect(game.state.deadPlayers).toEqual([crewmates[0].id]);
      expect(game.state.bodies).toHaveLength(1);
      expect(game.state.bodies[0].playerID).toBe(crewmates[0].id);
    });
    it('Moves only the first killer, resyncs once and starts only the first cooldown', () => {
      const secondCooldownBefore = game.killCooldownEndsAtOf(impostors[1].id);
      kill(impostors[0], crewmates[0]);
      expect(() => kill(impostors[1], crewmates[0])).toThrow(KILL_INVALID_TARGET);
      expect(host.forceMove).toHaveBeenCalledTimes(1);
      expect(host.forceMove).toHaveBeenCalledWith(impostors[0].id, { x: 5050, y: 4000 }, 'KILL');
      expect(host.resyncPositions).toHaveBeenCalledTimes(1);
      expect(game.killCooldownEndsAtOf(impostors[1].id)).toBe(secondCooldownBefore);
    });
    it('Rejects the same Impostor asking twice, as soon as the first kill is done', () => {
      kill(impostors[0], crewmates[0]);
      clock.advance(game.settings.killCooldownSec * 1000);
      expect(() => kill(impostors[0], crewmates[0])).toThrow(KILL_INVALID_TARGET);
      expect(game.state.bodies).toHaveLength(1);
    });
  });
});
