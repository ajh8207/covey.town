// Task DS-9: Multi-Machine Arcade Sessions Frontend Tests
import { mock, MockProxy } from 'jest-mock-extended';
import { nanoid } from 'nanoid';
import { LoginController } from '../../contexts/LoginControllerContext';
import { CoveyTownSocket, GameArea, ImpostorGameState } from '../../types/CoveyTownSocket';
import TownController from '../TownController';
import ImpostorSessionController from './ImpostorSessionController';

const mockSocket = mock<CoveyTownSocket>();
jest.mock('socket.io-client', () => {
  const actual = jest.requireActual('socket.io-client');
  return {
    ...actual,
    io: () => mockSocket,
  };
});

class FakeArcadeSessionController extends ImpostorSessionController {
  public mockIsPlayer = false;

  public constructor(id: string, townController: TownController) {
    const mockModel: GameArea<ImpostorGameState> = {
      id,
      occupants: [],
      history: [],
      type: 'ImpostorArcade',
      game: undefined,
    };
    super(id, mockModel, townController);
  }

  override get isPlayer(): boolean {
    return this.mockIsPlayer;
  }
}

describe('Multi-Machine Arcade Sessions Frontend (Task DS-9)', () => {
  let mockLoginController: MockProxy<LoginController>;
  let townController: TownController;
  let arcade1: FakeArcadeSessionController;
  let arcade2: FakeArcadeSessionController;

  beforeAll(() => {
    process.env.NEXT_PUBLIC_TOWNS_SERVICE_URL = 'test';
  });

  beforeEach(() => {
    mockLoginController = mock<LoginController>();
    townController = new TownController({
      userName: nanoid(),
      townID: nanoid(),
      loginController: mockLoginController,
    });

    arcade1 = new FakeArcadeSessionController('Graveyard Shift', townController);
    arcade2 = new FakeArcadeSessionController('Graveyard Shift 2', townController);
  });

  describe('TownController activeSessionController and launchShipScene', () => {
    it('Records activeSessionController and inShipScene when launching a specific cabinet', () => {
      const emitSpy = jest.spyOn(townController, 'emit');

      expect(townController.activeSessionController).toBeUndefined();
      expect(townController.inShipScene).toBe(false);

      townController.launchShipScene(arcade2);

      expect(townController.inShipScene).toBe(true);
      expect(townController.activeSessionController).toBe(arcade2);
      expect(emitSpy).toHaveBeenCalledWith('launchImpostorShip', arcade2);
    });

    it('Resets activeSessionController and inShipScene upon exitShipScene', () => {
      const emitSpy = jest.spyOn(townController, 'emit');

      townController.launchShipScene(arcade1);
      expect(townController.inShipScene).toBe(true);
      expect(townController.activeSessionController).toBe(arcade1);

      townController.exitShipScene();
      expect(townController.inShipScene).toBe(false);
      expect(townController.activeSessionController).toBeUndefined();
      expect(emitSpy).toHaveBeenCalledWith('exitImpostorShip');
    });
  });

  describe('Session Resolution for Town Modals', () => {
    function resolveActiveSession(
      controller: TownController,
      areas: ImpostorSessionController[],
    ): ImpostorSessionController | undefined {
      const joined = areas.find(a => a.isPlayer);
      if (joined) {
        return joined;
      }
      if (controller.activeSessionController) {
        return controller.activeSessionController;
      }
      return areas[0];
    }

    it('Selects the arcade cabinet where the player is currently joined', () => {
      arcade1.mockIsPlayer = false;
      arcade2.mockIsPlayer = true;

      const selected = resolveActiveSession(townController, [arcade1, arcade2]);
      expect(selected).toBe(arcade2);
    });

    it('Falls back to activeSessionController when player is not yet marked in game', () => {
      arcade1.mockIsPlayer = false;
      arcade2.mockIsPlayer = false;

      townController.launchShipScene(arcade2);
      const selected = resolveActiveSession(townController, [arcade1, arcade2]);
      expect(selected).toBe(arcade2);
    });

    it('Falls back to first arcade area when no player joined and none active', () => {
      arcade1.mockIsPlayer = false;
      arcade2.mockIsPlayer = false;

      const selected = resolveActiveSession(townController, [arcade1, arcade2]);
      expect(selected).toBe(arcade1);
    });
  });
});
