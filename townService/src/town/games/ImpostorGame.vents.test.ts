import { createPlayerForTesting } from '../../TestUtils';
import Player from '../../lib/Player';
import {
  ImpostorPrivateState,
  ImpostorVentEffect,
  PlayerID,
  PlayerLocation,
} from '../../types/CoveyTownSocket';
import FakeClock from '../impostor/FakeClock';
import { emergencyButtonSpot } from '../impostor/InteractionReach';
import { KILL_NOT_ALLOWED } from '../impostor/kills/KillValidator';
import SessionHost from '../impostor/SessionHost';
import VentNetwork from '../impostor/vents/VentNetwork';
import VisibilityPolicy from '../impostor/visibility/VisibilityPolicy';
import ImpostorGame from './ImpostorGame';

function makeLocation(x: number, y: number): PlayerLocation {
  return { x, y, rotation: 'front', moving: false };
}

describe('ImpostorGame Vent Network & Visibility (Task DS-5)', () => {
  let clock: FakeClock;
  let locations: Map<PlayerID, PlayerLocation>;
  let privateStates: Map<PlayerID, ImpostorPrivateState>;
  let activePolicy: VisibilityPolicy | undefined;
  let forceMoves: Array<{ playerID: PlayerID; location: Partial<PlayerLocation>; reason: string }>;
  let ventEffects: ImpostorVentEffect[];
  let resyncCount: number;
  let host: SessionHost;
  let game: ImpostorGame;
  let players: Player[];
  let impostor: Player;
  let crew1: Player;
  let crew2: Player;
  const network = new VentNetwork();

  beforeEach(() => {
    clock = new FakeClock(1_000_000);
    locations = new Map();
    privateStates = new Map();
    forceMoves = [];
    ventEffects = [];
    resyncCount = 0;
    activePolicy = undefined;

    host = {
      setVisibilityPolicy(policy) {
        activePolicy = policy;
      },
      resyncPositions() {
        resyncCount += 1;
      },
      forceMove(playerID, location, reason) {
        forceMoves.push({ playerID, location, reason });
        if (location.x !== undefined && location.y !== undefined) {
          locations.set(playerID, makeLocation(location.x, location.y));
        }
      },
      sendPrivateState(playerID, state) {
        privateStates.set(playerID, state);
      },
      sendTaskEffect() {},
      sendVentEffect(effect) {
        ventEffects.push(effect);
      },
      estimatedLocationOf(playerID) {
        return locations.get(playerID);
      },
      isInMatch: () => true,
      setPlayersInMatch() {},
      setPlayersAboard() {},
      setMeetingActive() {},
    };

    game = new ImpostorGame(host, clock);
    players = Array.from({ length: 4 }, () => createPlayerForTesting());
    players.forEach(p => game.join(p));
    game.startGame(players[0]);

    const impID = Array.from(game.impostorIDs())[0];
    impostor = players.find(p => p.id === impID) as Player;
    const crew = players.filter(p => p.id !== impID);
    [crew1, crew2] = crew;

    forceMoves = [];
    ventEffects = [];
    resyncCount = 0;
  });

  afterEach(() => {
    game.endGame();
  });

  it('enters a vent, hides from living crew, emits enter effect, and updates privateState', () => {
    const elec = network.getVent('VentElectrical');
    if (!elec) throw new Error('Expected VentElectrical');
    locations.set(impostor.id, makeLocation(elec.x + 20, elec.y));
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    // Within crew1's vision (EX-13), so only the vent rule can hide the Impostor
    locations.set(crew1.id, makeLocation(elec.x + 200, elec.y));

    expect(activePolicy?.canSee(crew1.id, impostor.id)).toBe(true);

    game.applyMove({
      playerID: impostor.id,
      gameID: game.id,
      move: { moveType: 'EnterVent', ventID: 'VentElectrical' },
    });

    expect(game.ventingPlayerIDs().has(impostor.id)).toBe(true);
    expect(privateStates.get(impostor.id)?.currentVentID).toBe('VentElectrical');
    expect(forceMoves[forceMoves.length - 1]).toEqual({
      playerID: impostor.id,
      location: { x: elec.x, y: elec.y },
      reason: 'VENT',
    });
    expect(resyncCount).toBe(1);
    expect(ventEffects).toEqual([
      { playerID: impostor.id, ventID: 'VentElectrical', action: 'enter' },
    ]);
    expect(activePolicy?.canSee(crew1.id, impostor.id)).toBe(false);
    expect(activePolicy?.canSee(impostor.id, impostor.id)).toBe(true);
  });

  it('keeps a venting Impostor visible to ghosts', () => {
    const elec = network.getVent('VentElectrical');
    if (!elec) throw new Error('Expected VentElectrical');
    locations.set(impostor.id, makeLocation(elec.x, elec.y));
    locations.set(crew2.id, makeLocation(elec.x + 20, elec.y));

    clock.advance(30_000);
    game.applyMove({
      playerID: impostor.id,
      gameID: game.id,
      move: { moveType: 'KillPlayer', victimID: crew2.id },
    });
    expect(game.state.deadPlayers).toContain(crew2.id);

    game.applyMove({
      playerID: impostor.id,
      gameID: game.id,
      move: { moveType: 'EnterVent', ventID: 'VentElectrical' },
    });

    expect(activePolicy?.canSee(crew1.id, impostor.id)).toBe(false);
    expect(activePolicy?.canSee(crew2.id, impostor.id)).toBe(true);
  });

  it('allows traveling between connected vents and rejects disconnected vents', () => {
    const elec = network.getVent('VentElectrical');
    const sec = network.getVent('VentSecurity');
    if (!elec || !sec) throw new Error('Expected vents');
    locations.set(impostor.id, makeLocation(elec.x, elec.y));

    game.applyMove({
      playerID: impostor.id,
      gameID: game.id,
      move: { moveType: 'EnterVent', ventID: 'VentElectrical' },
    });

    expect(() =>
      game.applyMove({
        playerID: impostor.id,
        gameID: game.id,
        move: { moveType: 'TravelVent', targetVentID: 'VentCafeteria' },
      }),
    ).toThrow('Target vent is not connected to current vent');

    game.applyMove({
      playerID: impostor.id,
      gameID: game.id,
      move: { moveType: 'TravelVent', targetVentID: 'VentSecurity' },
    });

    expect(privateStates.get(impostor.id)?.currentVentID).toBe('VentSecurity');
    expect(locations.get(impostor.id)?.x).toBe(sec.x);
    expect(locations.get(impostor.id)?.y).toBe(sec.y);
    // Traveling between vents does not emit enter/exit animations
    expect(ventEffects).toEqual([
      { playerID: impostor.id, ventID: 'VentElectrical', action: 'enter' },
    ]);
  });

  it('restores visibility and clears currentVentID when exiting a vent', () => {
    const elec = network.getVent('VentElectrical');
    if (!elec) throw new Error('Expected VentElectrical');
    locations.set(impostor.id, makeLocation(elec.x, elec.y));
    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    // Within crew1's vision (EX-13), so only the vent rule can hide the Impostor
    locations.set(crew1.id, makeLocation(elec.x + 200, elec.y));

    game.applyMove({
      playerID: impostor.id,
      gameID: game.id,
      move: { moveType: 'EnterVent', ventID: 'VentElectrical' },
    });
    expect(activePolicy?.canSee(crew1.id, impostor.id)).toBe(false);

    game.applyMove({
      playerID: impostor.id,
      gameID: game.id,
      move: { moveType: 'ExitVent' },
    });

    expect(game.ventingPlayerIDs().has(impostor.id)).toBe(false);
    expect(privateStates.get(impostor.id)?.currentVentID).toBeUndefined();
    expect(activePolicy?.canSee(crew1.id, impostor.id)).toBe(true);
    expect(resyncCount).toBe(2);
    expect(ventEffects).toEqual([
      { playerID: impostor.id, ventID: 'VentElectrical', action: 'enter' },
      { playerID: impostor.id, ventID: 'VentElectrical', action: 'exit' },
    ]);
  });

  it('rejects venting by Crewmates and out-of-range vent entry', () => {
    const elec = network.getVent('VentElectrical');
    if (!elec) throw new Error('Expected VentElectrical');
    locations.set(crew1.id, makeLocation(elec.x, elec.y));
    locations.set(impostor.id, makeLocation(elec.x + 500, elec.y));

    expect(() =>
      game.applyMove({
        playerID: crew1.id,
        gameID: game.id,
        move: { moveType: 'EnterVent', ventID: 'VentElectrical' },
      }),
    ).toThrow('Only living Impostors can use vents');

    expect(() =>
      game.applyMove({
        playerID: impostor.id,
        gameID: game.id,
        move: { moveType: 'EnterVent', ventID: 'VentElectrical' },
      }),
    ).toThrow('Vent is out of range');
  });

  it('blocks kills while inside a vent and pulls venting Impostors out on a meeting', () => {
    const elec = network.getVent('VentElectrical');
    if (!elec) throw new Error('Expected VentElectrical');
    locations.set(impostor.id, makeLocation(elec.x, elec.y));
    locations.set(crew1.id, makeLocation(elec.x + 20, elec.y));

    clock.advance(30_000);
    game.applyMove({
      playerID: impostor.id,
      gameID: game.id,
      move: { moveType: 'EnterVent', ventID: 'VentElectrical' },
    });

    expect(() =>
      game.applyMove({
        playerID: impostor.id,
        gameID: game.id,
        move: { moveType: 'KillPlayer', victimID: crew1.id },
      }),
    ).toThrow(KILL_NOT_ALLOWED);

    // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
    // The caller walks to the emergency button first: the server refuses a call from elsewhere.
    locations.set(crew1.id, makeLocation(emergencyButtonSpot.x, emergencyButtonSpot.y));
    game.applyMove({
      playerID: crew1.id,
      gameID: game.id,
      move: { moveType: 'CallMeeting' },
    });

    expect(game.ventingPlayerIDs().size).toBe(0);
    expect(privateStates.get(impostor.id)?.currentVentID).toBeUndefined();
    expect(activePolicy?.canSee(crew1.id, impostor.id)).toBe(true);
  });
});
