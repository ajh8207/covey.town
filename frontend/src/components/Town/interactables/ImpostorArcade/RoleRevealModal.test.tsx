import { ChakraProvider } from '@chakra-ui/react';
import { act, render, screen } from '@testing-library/react';
import { mock } from 'jest-mock-extended';
import { nanoid } from 'nanoid';
import React from 'react';
import ImpostorSessionController, {
  defaultImpostorSettings,
} from '../../../../classes/interactable/ImpostorSessionController';
import PlayerController from '../../../../classes/PlayerController';
import TownController from '../../../../classes/TownController';
import {
  GameArea,
  GameStatus,
  ImpostorGameSettings,
  ImpostorGameState,
  ImpostorRole,
} from '../../../../types/CoveyTownSocket';
import RoleRevealModal from './RoleRevealModal';

class MockImpostorSessionController extends ImpostorSessionController {
  public mockPlayers: PlayerController[] = [];

  public mockStatus: GameStatus = 'WAITING_FOR_PLAYERS';

  public mockMyRole: ImpostorRole | undefined = undefined;

  public mockTeammates: PlayerController[] = [];

  public mockInstanceId: string | undefined = undefined;

  public mockSettings: ImpostorGameSettings = defaultImpostorSettings;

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

  get myRole(): ImpostorRole | undefined {
    return this.mockMyRole;
  }

  get impostorTeammates(): PlayerController[] {
    return this.mockTeammates;
  }

  get instanceID(): string | undefined {
    return this.mockInstanceId;
  }

  override get settings(): ImpostorGameSettings {
    return this.mockSettings;
  }
}

describe('RoleRevealModal', () => {
  let controller: MockImpostorSessionController;

  const player1 = new PlayerController('p1', 'Player 1', {
    x: 0,
    y: 0,
    rotation: 'front',
    moving: false,
  });
  const player2 = new PlayerController('p2', 'Player 2', {
    x: 0,
    y: 0,
    rotation: 'front',
    moving: false,
  });
  const player3 = new PlayerController('p3', 'Player 3', {
    x: 0,
    y: 0,
    rotation: 'front',
    moving: false,
  });
  const player4 = new PlayerController('p4', 'Player 4', {
    x: 0,
    y: 0,
    rotation: 'front',
    moving: false,
  });

  beforeEach(() => {
    jest.useFakeTimers();
    controller = new MockImpostorSessionController();
    controller.mockPlayers = [player1, player2, player3, player4];
    controller.mockStatus = 'IN_PROGRESS';
    controller.mockInstanceId = 'game-123';
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders nothing when game is not in progress and isOpen is not forced', () => {
    controller.mockStatus = 'WAITING_TO_START';
    controller.mockMyRole = 'Crewmate';

    render(
      <ChakraProvider>
        <RoleRevealModal controller={controller} />
      </ChakraProvider>,
    );

    expect(screen.queryByTestId('role-reveal-title')).not.toBeInTheDocument();
  });

  it('renders Crewmate role reveal card when role is Crewmate', () => {
    controller.mockMyRole = 'Crewmate';

    render(
      <ChakraProvider>
        <RoleRevealModal controller={controller} />
      </ChakraProvider>,
    );

    expect(screen.getByText('SHHHHH!')).toBeInTheDocument();
    const title = screen.getByTestId('role-reveal-title');
    expect(title).toBeInTheDocument();
    expect(title).toHaveTextContent('CREWMATE');
    expect(screen.getByTestId('role-reveal-impostor-count')).toHaveTextContent(
      'There is 1 Impostor among us.',
    );
    expect(
      screen.getByText(/Complete all assigned tasks or identify and vote out the Impostors/),
    ).toBeInTheDocument();
  });

  it('renders 2 Impostors notice for games with 7 or more players', () => {
    const additionalPlayers = Array.from(
      { length: 4 },
      (_, i) =>
        new PlayerController(`extra-${i}`, `Extra ${i}`, {
          x: 0,
          y: 0,
          rotation: 'front',
          moving: false,
        }),
    );
    controller.mockPlayers = [...controller.mockPlayers, ...additionalPlayers];
    controller.mockMyRole = 'Crewmate';

    render(
      <ChakraProvider>
        <RoleRevealModal controller={controller} />
      </ChakraProvider>,
    );

    expect(screen.getByTestId('role-reveal-impostor-count')).toHaveTextContent(
      'There are 2 Impostors among us.',
    );
  });

  it('renders 2 Impostors notice when host configures 2 impostors with 5 players', () => {
    const extraPlayer = new PlayerController('p5', 'Player 5', {
      x: 0,
      y: 0,
      rotation: 'front',
      moving: false,
    });
    controller.mockPlayers = [...controller.mockPlayers, extraPlayer];
    controller.mockMyRole = 'Crewmate';
    controller.mockSettings = {
      ...defaultImpostorSettings,
      impostorCount: 2,
    };

    render(
      <ChakraProvider>
        <RoleRevealModal controller={controller} />
      </ChakraProvider>,
    );

    expect(screen.getByTestId('role-reveal-impostor-count')).toHaveTextContent(
      'There are 2 Impostors among us.',
    );
  });

  it('renders 1 Impostor notice when host configures 1 impostor with 8 players', () => {
    const additionalPlayers = Array.from(
      { length: 4 },
      (_, i) =>
        new PlayerController(`extra-${i}`, `Extra ${i}`, {
          x: 0,
          y: 0,
          rotation: 'front',
          moving: false,
        }),
    );
    controller.mockPlayers = [...controller.mockPlayers, ...additionalPlayers];
    controller.mockMyRole = 'Crewmate';
    controller.mockSettings = {
      ...defaultImpostorSettings,
      impostorCount: 1,
    };

    render(
      <ChakraProvider>
        <RoleRevealModal controller={controller} />
      </ChakraProvider>,
    );

    expect(screen.getByTestId('role-reveal-impostor-count')).toHaveTextContent(
      'There is 1 Impostor among us.',
    );
  });

  it('renders solo Impostor reveal card when role is Impostor without teammates', () => {
    controller.mockMyRole = 'Impostor';
    controller.mockTeammates = [];

    render(
      <ChakraProvider>
        <RoleRevealModal controller={controller} />
      </ChakraProvider>,
    );

    const title = screen.getByTestId('role-reveal-title');
    expect(title).toHaveTextContent('IMPOSTOR');
    expect(screen.getByText('You are the solo Impostor.')).toBeInTheDocument();
    expect(screen.getByText(/Sabotage ship systems and eliminate Crewmates/)).toBeInTheDocument();
  });

  it('renders Impostor reveal card with fellow teammates listed', () => {
    controller.mockMyRole = 'Impostor';
    controller.mockTeammates = [player2];

    render(
      <ChakraProvider>
        <RoleRevealModal controller={controller} />
      </ChakraProvider>,
    );

    const title = screen.getByTestId('role-reveal-title');
    expect(title).toHaveTextContent('IMPOSTOR');
    expect(screen.getByText('Your fellow Impostor stands beside you.')).toBeInTheDocument();
    expect(screen.getByTestId('role-reveal-lineup')).toHaveTextContent('Player 2');
  });

  // AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
  it('stands the whole crew on a Crewmate poster, each with their name', () => {
    controller.mockMyRole = 'Crewmate';

    render(
      <ChakraProvider>
        <RoleRevealModal controller={controller} />
      </ChakraProvider>,
    );

    const lineup = screen.getByTestId('role-reveal-lineup');
    ['Player 1', 'Player 2', 'Player 3', 'Player 4'].forEach(name =>
      expect(lineup).toHaveTextContent(name),
    );
  });

  it('shows an Impostor only the Impostors on the poster', () => {
    controller.mockMyRole = 'Impostor';
    controller.mockTeammates = [player2];

    render(
      <ChakraProvider>
        <RoleRevealModal controller={controller} />
      </ChakraProvider>,
    );

    const lineup = screen.getByTestId('role-reveal-lineup');
    expect(lineup).toHaveTextContent('Player 2');
    expect(lineup).not.toHaveTextContent('Player 3');
    expect(lineup).not.toHaveTextContent('Player 4');
  });

  it('does not render skip button or countdown text, ensuring constant time reveal', () => {
    controller.mockMyRole = 'Crewmate';

    render(
      <ChakraProvider>
        <RoleRevealModal controller={controller} />
      </ChakraProvider>,
    );

    expect(screen.queryByTestId('role-reveal-ready-btn')).not.toBeInTheDocument();
    expect(screen.queryByText(/Auto-dismissing/i)).not.toBeInTheDocument();
  });

  it('auto-dismisses after autoDismissMs timer expires', () => {
    controller.mockMyRole = 'Crewmate';
    const onClose = jest.fn();

    render(
      <ChakraProvider>
        <RoleRevealModal controller={controller} autoDismissMs={4000} onClose={onClose} />
      </ChakraProvider>,
    );

    expect(screen.getByTestId('role-reveal-title')).toBeInTheDocument();

    act(() => {
      jest.advanceTimersByTime(4000);
    });

    expect(onClose).toHaveBeenCalled();
  });
});
