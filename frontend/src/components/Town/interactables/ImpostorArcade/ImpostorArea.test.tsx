import { ChakraProvider } from '@chakra-ui/react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { mock, mockReset } from 'jest-mock-extended';
import { nanoid } from 'nanoid';
import React from 'react';
import ImpostorSessionController from '../../../../classes/interactable/ImpostorSessionController';
import PlayerController from '../../../../classes/PlayerController';
import TownController, * as TownControllerHooks from '../../../../classes/TownController';
import TownControllerContext from '../../../../contexts/TownControllerContext';
import { GameArea, GameStatus, ImpostorGameState } from '../../../../types/CoveyTownSocket';
import ImpostorArea from './ImpostorArea';

const mockToast = jest.fn();
jest.mock('@chakra-ui/react', () => {
  const ui = jest.requireActual('@chakra-ui/react');
  const mockUseToast = () => mockToast;
  return {
    ...ui,
    useToast: mockUseToast,
  };
});

const useInteractableAreaControllerSpy = jest.spyOn(
  TownControllerHooks,
  'useInteractableAreaController',
);

class MockImpostorSessionController extends ImpostorSessionController {
  public mockPlayers: PlayerController[] = [];

  public mockStatus: GameStatus = 'WAITING_FOR_PLAYERS';

  public mockIsPlayer = false;

  public mockIsHost = false;

  public mockIsLobbyFull = false;

  public mockCanStart = false;

  public joinGame = jest.fn();

  public leaveGame = jest.fn();

  public startGame = jest.fn();

  public constructor() {
    const mockModel: GameArea<ImpostorGameState> = {
      id: nanoid(),
      occupants: [],
      history: [],
      type: 'ImpostorArcade',
      game: undefined,
    };
    super(mockModel.id, mockModel, mock<TownController>());
  }

  get players(): PlayerController[] {
    return this.mockPlayers;
  }

  get status(): GameStatus {
    return this.mockStatus;
  }

  get host(): PlayerController | undefined {
    return this.mockPlayers[0];
  }

  get isPlayer(): boolean {
    return this.mockIsPlayer;
  }

  get isHost(): boolean {
    return this.mockIsHost;
  }

  get isLobbyFull(): boolean {
    return this.mockIsLobbyFull;
  }

  get canStart(): boolean {
    return this.mockCanStart;
  }
}

describe('ImpostorArea', () => {
  let controller: MockImpostorSessionController;
  let townController: TownController;
  let ourPlayer: PlayerController;
  let player1: PlayerController;
  let player2: PlayerController;
  let player3: PlayerController;

  const renderComponent = () =>
    render(
      <ChakraProvider>
        <TownControllerContext.Provider value={townController}>
          <ImpostorArea interactableID={controller.id} />
        </TownControllerContext.Provider>
      </ChakraProvider>,
    );

  beforeEach(() => {
    mockReset(mockToast);
    controller = new MockImpostorSessionController();
    useInteractableAreaControllerSpy.mockReturnValue(controller);

    ourPlayer = new PlayerController(nanoid(), 'OurUser', {
      x: 0,
      y: 0,
      rotation: 'front',
      moving: false,
    });
    player1 = new PlayerController(nanoid(), 'Alice', {
      x: 0,
      y: 0,
      rotation: 'front',
      moving: false,
    });
    player2 = new PlayerController(nanoid(), 'Bob', {
      x: 0,
      y: 0,
      rotation: 'front',
      moving: false,
    });
    player3 = new PlayerController(nanoid(), 'Charlie', {
      x: 0,
      y: 0,
      rotation: 'front',
      moving: false,
    });

    townController = mock<TownController>();
    Object.defineProperty(townController, 'ourPlayer', {
      get: () => ourPlayer,
    });
  });

  describe('Lobby Header & Status Badges', () => {
    it('Renders the lobby title and default waiting status badge', () => {
      renderComponent();
      expect(screen.getByText('Graveyard Shift Lobby')).toBeInTheDocument();
      expect(screen.getByText('Waiting for players')).toBeInTheDocument();
      expect(screen.getByText('0 / 10 joined (min 4 required)')).toBeInTheDocument();
    });

    it('Renders Ready to start badge when status is WAITING_TO_START', () => {
      controller.mockStatus = 'WAITING_TO_START';
      renderComponent();
      expect(screen.getByText('Ready to start')).toBeInTheDocument();
    });

    it('Renders Match in progress badge when status is IN_PROGRESS', () => {
      controller.mockStatus = 'IN_PROGRESS';
      renderComponent();
      expect(screen.getByText('Match in progress')).toBeInTheDocument();
    });

    it('Renders Match concluded badge when status is OVER', () => {
      controller.mockStatus = 'OVER';
      renderComponent();
      expect(screen.getByText('Match concluded')).toBeInTheDocument();
    });
  });

  describe('Player List and Badges', () => {
    it('Displays empty message when no players are in the lobby', () => {
      renderComponent();
      expect(screen.getByText(/No players in lobby yet/i)).toBeInTheDocument();
    });

    it('Lists players with HOST badge for player 1 and YOU badge for ourPlayer', () => {
      controller.mockPlayers = [ourPlayer, player1, player2];
      controller.mockIsPlayer = true;
      controller.mockIsHost = true;

      renderComponent();
      expect(screen.getByText('OurUser')).toBeInTheDocument();
      expect(screen.getByText('Alice')).toBeInTheDocument();
      expect(screen.getByText('Bob')).toBeInTheDocument();

      expect(screen.getByText('HOST')).toBeInTheDocument();
      expect(screen.getByText('YOU')).toBeInTheDocument();
    });

    it('Hands off HOST badge to the next player when player 1 changes', () => {
      controller.mockPlayers = [player1, ourPlayer];
      controller.mockIsPlayer = true;
      controller.mockIsHost = false;

      const { rerender } = renderComponent();
      expect(screen.getByText('Alice')).toBeInTheDocument();

      // Host leaves, now ourPlayer is first
      act(() => {
        controller.mockPlayers = [ourPlayer];
        controller.mockIsHost = true;
        controller.emit('gameUpdated');
      });

      rerender(
        <ChakraProvider>
          <TownControllerContext.Provider value={townController}>
            <ImpostorArea interactableID={controller.id} />
          </TownControllerContext.Provider>
        </ChakraProvider>,
      );

      expect(screen.getByText('HOST')).toBeInTheDocument();
      expect(screen.getByText('YOU')).toBeInTheDocument();
    });
  });

  describe('Join Lobby Interaction', () => {
    it('Displays Join Lobby button when not in game, and calls joinGame on click', async () => {
      controller.mockIsPlayer = false;
      controller.joinGame.mockResolvedValue(undefined);

      renderComponent();
      const joinBtn = screen.getByRole('button', { name: 'Join Lobby' });
      expect(joinBtn).toBeEnabled();

      fireEvent.click(joinBtn);
      await waitFor(() => {
        expect(controller.joinGame).toHaveBeenCalledTimes(1);
      });
    });

    it('Disables Join Lobby when lobby is full (10/10)', () => {
      controller.mockIsPlayer = false;
      controller.mockIsLobbyFull = true;

      renderComponent();
      const joinBtn = screen.getByRole('button', { name: 'Lobby Full (10/10)' });
      expect(joinBtn).toBeDisabled();
    });

    it('Toasts an error when joinGame fails', async () => {
      controller.mockIsPlayer = false;
      controller.joinGame.mockRejectedValue(new Error('Game is full'));

      renderComponent();
      const joinBtn = screen.getByRole('button', { name: 'Join Lobby' });
      fireEvent.click(joinBtn);

      await waitFor(() => {
        expect(mockToast).toHaveBeenCalledWith(
          expect.objectContaining({
            title: 'Error joining lobby',
            status: 'error',
          }),
        );
      });
    });
  });

  describe('Leave Lobby Interaction', () => {
    it('Displays Leave Lobby button when in game, and calls leaveGame on click', async () => {
      controller.mockIsPlayer = true;
      controller.mockPlayers = [ourPlayer];
      controller.leaveGame.mockResolvedValue(undefined);

      renderComponent();
      const leaveBtn = screen.getByRole('button', { name: 'Leave Lobby' });
      expect(leaveBtn).toBeInTheDocument();

      fireEvent.click(leaveBtn);
      await waitFor(() => {
        expect(controller.leaveGame).toHaveBeenCalledTimes(1);
      });
    });

    it('Toasts an error when leaveGame fails', async () => {
      controller.mockIsPlayer = true;
      controller.leaveGame.mockRejectedValue(new Error('Cannot leave'));

      renderComponent();
      const leaveBtn = screen.getByRole('button', { name: 'Leave Lobby' });
      fireEvent.click(leaveBtn);

      await waitFor(() => {
        expect(mockToast).toHaveBeenCalledWith(
          expect.objectContaining({
            title: 'Error leaving lobby',
            status: 'error',
          }),
        );
      });
    });
  });

  describe('Start Game Interaction', () => {
    it('Does not display Start Game button for non-host players', () => {
      controller.mockIsPlayer = true;
      controller.mockIsHost = false;
      controller.mockPlayers = [player1, ourPlayer];

      renderComponent();
      expect(screen.queryByRole('button', { name: /Start Game/i })).not.toBeInTheDocument();
    });

    it('Displays disabled Start Game button for host when fewer than 4 players', () => {
      controller.mockIsPlayer = true;
      controller.mockIsHost = true;
      controller.mockPlayers = [ourPlayer, player1];
      controller.mockCanStart = false;

      renderComponent();
      const startBtn = screen.getByRole('button', {
        name: 'Waiting for players (2/4)',
      });
      expect(startBtn).toBeDisabled();
    });

    it('Enables Start Game button for host when at least 4 players join', async () => {
      controller.mockIsPlayer = true;
      controller.mockIsHost = true;
      controller.mockPlayers = [ourPlayer, player1, player2, player3];
      controller.mockStatus = 'WAITING_TO_START';
      controller.mockCanStart = true;
      controller.startGame.mockResolvedValue(undefined);

      renderComponent();
      const startBtn = screen.getByRole('button', { name: 'Start Game' });
      expect(startBtn).toBeEnabled();

      fireEvent.click(startBtn);
      await waitFor(() => {
        expect(controller.startGame).toHaveBeenCalledTimes(1);
      });
    });

    it('Toasts an error when startGame fails', async () => {
      controller.mockIsPlayer = true;
      controller.mockIsHost = true;
      controller.mockPlayers = [ourPlayer, player1, player2, player3];
      controller.mockStatus = 'WAITING_TO_START';
      controller.mockCanStart = true;
      controller.startGame.mockRejectedValue(new Error('Only the host can start'));

      renderComponent();
      const startBtn = screen.getByRole('button', { name: 'Start Game' });
      fireEvent.click(startBtn);

      await waitFor(() => {
        expect(mockToast).toHaveBeenCalledWith(
          expect.objectContaining({
            title: 'Error starting game',
            status: 'error',
          }),
        );
      });
    });
  });
});
