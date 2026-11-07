import { ChakraProvider } from '@chakra-ui/react';
import { act, render, screen } from '@testing-library/react';
import { mock } from 'jest-mock-extended';
import { nanoid } from 'nanoid';
import React from 'react';
import ImpostorSessionController from '../../../../classes/interactable/ImpostorSessionController';
import PlayerController from '../../../../classes/PlayerController';
import TownController from '../../../../classes/TownController';
import TownControllerContext from '../../../../contexts/TownControllerContext';
import {
  GameArea,
  ImpostorGameState,
  ImpostorMeetingPhase,
  ImpostorVote,
} from '../../../../types/CoveyTownSocket';
import EjectReveal from './EjectReveal';

class MockImpostorSessionController extends ImpostorSessionController {
  public mockPlayers: PlayerController[] = [];

  public mockPhase: ImpostorMeetingPhase | undefined = undefined;

  public mockEjected: PlayerController | 'SKIP' | 'TIE' | undefined = undefined;

  public mockVotes: ImpostorVote[] | undefined = undefined;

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

  get meetingPhase(): ImpostorMeetingPhase | undefined {
    return this.mockPhase;
  }

  get ejectedPlayer(): PlayerController | 'SKIP' | 'TIE' | undefined {
    return this.mockEjected;
  }

  get votes(): ReadonlyArray<ImpostorVote> | undefined {
    return this.mockVotes;
  }
}

describe('EjectReveal', () => {
  let townController: TownController;
  let controller: MockImpostorSessionController;

  const makePlayer = (id: string, name: string) =>
    new PlayerController(id, name, { x: 0, y: 0, rotation: 'front', moving: false });
  const alice = makePlayer('p1', 'Alice');
  const bob = makePlayer('p2', 'Bob');
  const carol = makePlayer('p3', 'Carol');

  const renderReveal = () =>
    render(
      <ChakraProvider>
        <TownControllerContext.Provider value={townController}>
          <EjectReveal controller={controller} />
        </TownControllerContext.Provider>
      </ChakraProvider>,
    );

  beforeEach(() => {
    townController = mock<TownController>();
    controller = new MockImpostorSessionController(townController);
    controller.mockPlayers = [alice, bob, carol];
    controller.mockPhase = 'RESULTS';
  });

  it('renders nothing outside RESULTS', () => {
    controller.mockPhase = 'VOTING';
    controller.mockEjected = alice;
    renderReveal();
    expect(screen.queryByTestId('eject-reveal-headline')).not.toBeInTheDocument();
  });

  it('announces the ejected player and pauses the town', () => {
    controller.mockEjected = alice;
    renderReveal();
    expect(screen.getByTestId('eject-reveal-headline')).toHaveTextContent('Alice was ejected.');
    expect(townController.pause).toHaveBeenCalled();
  });

  it('announces a skipped vote', () => {
    controller.mockEjected = 'SKIP';
    renderReveal();
    expect(screen.getByTestId('eject-reveal-headline')).toHaveTextContent(
      'No one was ejected. (Skipped)',
    );
  });

  it('announces a tie', () => {
    controller.mockEjected = 'TIE';
    renderReveal();
    expect(screen.getByTestId('eject-reveal-headline')).toHaveTextContent(
      'No one was ejected. (Tie)',
    );
  });

  it('shows the vote count for each target', () => {
    controller.mockEjected = alice;
    controller.mockVotes = [
      { voter: 'p2', target: 'p1' },
      { voter: 'p3', target: 'p1' },
      { voter: 'p1', target: 'SKIP' },
    ];
    renderReveal();
    const votes = screen.getByTestId('eject-reveal-votes');
    expect(votes).toHaveTextContent('Alice: 2');
    expect(votes).toHaveTextContent('Skipped: 1');
  });

  it('notes when no votes were cast', () => {
    controller.mockEjected = 'SKIP';
    controller.mockVotes = [];
    renderReveal();
    expect(screen.getByText('No votes were cast.')).toBeInTheDocument();
  });

  it('opens and updates when the meeting moves to RESULTS', () => {
    controller.mockPhase = 'VOTING';
    renderReveal();
    controller.mockPhase = 'RESULTS';
    act(() => {
      controller.emit('phaseChanged', 'RESULTS');
      controller.emit('ejectedPlayerChanged', bob);
    });
    expect(screen.getByTestId('eject-reveal-headline')).toHaveTextContent('Bob was ejected.');
  });

  it('unpauses the town when RESULTS ends', () => {
    controller.mockEjected = alice;
    renderReveal();
    act(() => {
      controller.emit('phaseChanged', undefined);
    });
    expect(townController.unPause).toHaveBeenCalled();
  });
});
