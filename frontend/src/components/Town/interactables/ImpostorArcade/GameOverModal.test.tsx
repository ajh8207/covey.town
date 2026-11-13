import { ChakraProvider } from '@chakra-ui/react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { mock } from 'jest-mock-extended';
import { nanoid } from 'nanoid';
import React from 'react';
import ImpostorSessionController from '../../../../classes/interactable/ImpostorSessionController';
import PlayerController from '../../../../classes/PlayerController';
import TownController from '../../../../classes/TownController';
import TownControllerContext from '../../../../contexts/TownControllerContext';
import {
  GameArea,
  GameStatus,
  ImpostorGameState,
  ImpostorRole,
  ImpostorTeam,
  ImpostorWinReason,
} from '../../../../types/CoveyTownSocket';
import GameOverModal from './GameOverModal';

class MockImpostorSessionController extends ImpostorSessionController {
  public mockPlayers: PlayerController[] = [];

  public mockDeadPlayers: PlayerController[] = [];

  public mockStatus: GameStatus = 'OVER';

  public mockWinner: ImpostorTeam | undefined = undefined;

  public mockWinReason: ImpostorWinReason | undefined = undefined;

  public mockFinalRoles: Record<string, ImpostorRole> | undefined = undefined;

  public mockMyRole: ImpostorRole | undefined = undefined;

  public constructor(townController: TownController) {
    const mockModel: GameArea<ImpostorGameState> = {
      id: nanoid(),
      occupants: [],
      history: [],
      type: 'ImpostorArcade',
      game: undefined,
    };
    super(mockModel.id, mockModel, townController);
  }

  get players(): PlayerController[] {
    return this.mockPlayers;
  }

  get deadPlayers(): PlayerController[] {
    return this.mockDeadPlayers;
  }

  get status(): GameStatus {
    return this.mockStatus;
  }

  get winner(): ImpostorTeam | undefined {
    return this.mockWinner;
  }

  get winReason(): ImpostorWinReason | undefined {
    return this.mockWinReason;
  }

  get finalRoles(): Readonly<Record<string, ImpostorRole>> | undefined {
    return this.mockFinalRoles;
  }

  get myRole(): ImpostorRole | undefined {
    return this.mockMyRole;
  }
}

describe('GameOverModal', () => {
  let townController: TownController;
  let controller: MockImpostorSessionController;

  const ourPlayer = new PlayerController('our-id', 'Our Player', {
    x: 0,
    y: 0,
    rotation: 'front',
    moving: false,
  });
  const teammate = new PlayerController('p2', 'Teammate Bob', {
    x: 0,
    y: 0,
    rotation: 'front',
    moving: false,
  });
  const opponent1 = new PlayerController('p3', 'Enemy Alice', {
    x: 0,
    y: 0,
    rotation: 'front',
    moving: false,
  });
  const opponent2 = new PlayerController('p4', 'Enemy Charlie', {
    x: 0,
    y: 0,
    rotation: 'front',
    moving: false,
  });

  const allPlayers = [ourPlayer, teammate, opponent1, opponent2];

  beforeEach(() => {
    townController = mock<TownController>();
    Object.defineProperty(townController, 'ourPlayer', {
      value: ourPlayer,
      writable: true,
    });
    townController.pause = jest.fn();

    controller = new MockImpostorSessionController(townController);
    controller.mockPlayers = allPlayers;
    controller.mockDeadPlayers = [opponent2];
    controller.mockStatus = 'OVER';
    controller.mockWinner = 'Crewmates';
    controller.mockWinReason = 'TASKS_COMPLETED';
    controller.mockMyRole = 'Crewmate';
    controller.mockFinalRoles = {
      'our-id': 'Crewmate',
      'p2': 'Crewmate',
      'p3': 'Impostor',
      'p4': 'Impostor',
    };
  });

  const renderComponent = (props: Partial<React.ComponentProps<typeof GameOverModal>> = {}) =>
    render(
      <ChakraProvider>
        <TownControllerContext.Provider value={townController}>
          <GameOverModal controller={controller} {...props} />
        </TownControllerContext.Provider>
      </ChakraProvider>,
    );

  it('renders VICTORY for Crewmate when Crewmates win', () => {
    controller.mockMyRole = 'Crewmate';
    controller.mockWinner = 'Crewmates';

    renderComponent();

    const outcome = screen.getByTestId('game-over-outcome-title');
    expect(outcome).toHaveTextContent('VICTORY');
    expect(screen.getByTestId('game-over-winner-announcement')).toHaveTextContent('Crewmates Win!');
  });

  it('renders DEFEAT for Crewmate when Impostors win', () => {
    controller.mockMyRole = 'Crewmate';
    controller.mockWinner = 'Impostors';

    renderComponent();

    const outcome = screen.getByTestId('game-over-outcome-title');
    expect(outcome).toHaveTextContent('DEFEAT');
    expect(screen.getByTestId('game-over-winner-announcement')).toHaveTextContent('Impostors Win!');
  });

  it('renders VICTORY for Impostor when Impostors win', () => {
    controller.mockMyRole = 'Impostor';
    controller.mockWinner = 'Impostors';

    renderComponent();

    const outcome = screen.getByTestId('game-over-outcome-title');
    expect(outcome).toHaveTextContent('VICTORY');
  });

  it('renders DEFEAT for Impostor when Crewmates win', () => {
    controller.mockMyRole = 'Impostor';
    controller.mockWinner = 'Crewmates';

    renderComponent();

    const outcome = screen.getByTestId('game-over-outcome-title');
    expect(outcome).toHaveTextContent('DEFEAT');
  });

  it('renders MATCH CONCLUDED for observers without a secret role', () => {
    controller.mockMyRole = undefined;

    renderComponent();

    const outcome = screen.getByTestId('game-over-outcome-title');
    expect(outcome).toHaveTextContent('MATCH CONCLUDED');
  });

  it('formats win reason for all win conditions', () => {
    // 1. Tasks completed
    controller.mockWinReason = 'TASKS_COMPLETED';
    const { rerender } = renderComponent();
    expect(screen.getByTestId('game-over-win-reason')).toHaveTextContent(
      'All tasks have been completed by the Crewmates!',
    );

    // 2. Impostors ejected
    controller.mockWinReason = 'ALL_IMPOSTORS_EJECTED';
    act(() => {
      controller.emit('gameUpdated');
    });
    rerender(
      <ChakraProvider>
        <TownControllerContext.Provider value={townController}>
          <GameOverModal controller={controller} />
        </TownControllerContext.Provider>
      </ChakraProvider>,
    );
    expect(screen.getByTestId('game-over-win-reason')).toHaveTextContent(
      'All Impostors were identified and ejected from the ship!',
    );

    // 3. Crewmates eliminated
    controller.mockWinReason = 'CREWMATES_ELIMINATED';
    act(() => {
      controller.emit('gameUpdated');
    });
    rerender(
      <ChakraProvider>
        <TownControllerContext.Provider value={townController}>
          <GameOverModal controller={controller} />
        </TownControllerContext.Provider>
      </ChakraProvider>,
    );
    expect(screen.getByTestId('game-over-win-reason')).toHaveTextContent(
      'The Impostors have successfully eliminated the Crew!',
    );

    // 4. Opponent disconnected
    controller.mockWinReason = 'OPPONENT_DISCONNECTED';
    act(() => {
      controller.emit('gameUpdated');
    });
    rerender(
      <ChakraProvider>
        <TownControllerContext.Provider value={townController}>
          <GameOverModal controller={controller} />
        </TownControllerContext.Provider>
      </ChakraProvider>,
    );
    expect(screen.getByTestId('game-over-win-reason')).toHaveTextContent(
      'Match concluded due to player departure.',
    );
  });

  it('renders complete final role and status reveal for all players', () => {
    renderComponent();

    // Player names
    // The winners also stand on the stage with their names, so look in the roster table.
    const roster = within(screen.getByTestId('game-over-roster-body'));
    expect(roster.getByText('Our Player')).toBeInTheDocument();
    expect(roster.getByText('Teammate Bob')).toBeInTheDocument();
    expect(roster.getByText('Enemy Alice')).toBeInTheDocument();
    expect(roster.getByText('Enemy Charlie')).toBeInTheDocument();

    // Revealed roles
    expect(screen.getByTestId('role-badge-our-id')).toHaveTextContent('CREWMATE');
    expect(screen.getByTestId('role-badge-p2')).toHaveTextContent('CREWMATE');
    expect(screen.getByTestId('role-badge-p3')).toHaveTextContent('IMPOSTOR');
    expect(screen.getByTestId('role-badge-p4')).toHaveTextContent('IMPOSTOR');

    // Alive vs Eliminated status
    expect(screen.getAllByText('Alive')).toHaveLength(3);
    expect(screen.getByText('Eliminated')).toBeInTheDocument();
  });

  it('invokes onReturnToLobby callback when clicking Return to Lobby button', () => {
    const onReturnToLobby = jest.fn();
    renderComponent({ onReturnToLobby });

    const btn = screen.getByTestId('game-over-return-lobby-btn');
    fireEvent.click(btn);

    expect(onReturnToLobby).toHaveBeenCalledTimes(1);
  });

  it('invokes onExitToTown callback when clicking Exit to Town button', () => {
    const onExitToTown = jest.fn();
    renderComponent({ onExitToTown });

    const btn = screen.getByTestId('game-over-exit-town-btn');
    fireEvent.click(btn);

    expect(onExitToTown).toHaveBeenCalledTimes(1);
  });

  it('automatically triggers onExitToTown when the 10-second timer expires', () => {
    jest.useFakeTimers();
    const onExitToTown = jest.fn();
    renderComponent({ onExitToTown });

    expect(screen.getByText(/Auto-returning to Covey Town in 10s/)).toBeInTheDocument();

    act(() => {
      jest.advanceTimersByTime(10000);
    });

    expect(onExitToTown).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });
});
