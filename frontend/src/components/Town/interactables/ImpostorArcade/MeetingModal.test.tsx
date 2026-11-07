import { ChakraProvider } from '@chakra-ui/react';
import { act, fireEvent, render, screen } from '@testing-library/react';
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
  PlayerID,
} from '../../../../types/CoveyTownSocket';
import MeetingModal from './MeetingModal';

class MockImpostorSessionController extends ImpostorSessionController {
  public mockPlayers: PlayerController[] = [];

  public mockAliveIDs: PlayerID[] = [];

  public mockHasVoted: PlayerController[] = [];

  public mockPhase: ImpostorMeetingPhase | undefined = undefined;

  public mockTimerSec: number | undefined = undefined;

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

  get alivePlayerIDs(): ReadonlyArray<PlayerID> {
    return this.mockAliveIDs;
  }

  get hasVoted(): PlayerController[] {
    return this.mockHasVoted;
  }

  get meetingPhase(): ImpostorMeetingPhase | undefined {
    return this.mockPhase;
  }

  get meetingTimerSec(): number | undefined {
    return this.mockTimerSec;
  }
}

describe('MeetingModal', () => {
  let townController: TownController;
  let controller: MockImpostorSessionController;
  let castVoteSpy: jest.SpyInstance;

  const makePlayer = (id: string, name: string) =>
    new PlayerController(id, name, { x: 0, y: 0, rotation: 'front', moving: false });
  const ourPlayer = makePlayer('our-id', 'Our Player');
  const alice = makePlayer('p2', 'Alice');
  const bob = makePlayer('p3', 'Bob');

  const renderModal = () =>
    render(
      <ChakraProvider>
        <TownControllerContext.Provider value={townController}>
          <MeetingModal controller={controller} />
        </TownControllerContext.Provider>
      </ChakraProvider>,
    );

  beforeEach(() => {
    jest.useFakeTimers();
    townController = mock<TownController>();
    Object.defineProperty(townController, 'ourPlayer', { value: ourPlayer });
    controller = new MockImpostorSessionController(townController);
    controller.mockPlayers = [ourPlayer, alice, bob];
    controller.mockAliveIDs = [ourPlayer.id, alice.id];
    controller.mockPhase = 'VOTING';
    controller.mockTimerSec = 30;
    castVoteSpy = jest.spyOn(controller, 'castVote').mockResolvedValue();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders nothing when no meeting is active', () => {
    controller.mockPhase = undefined;
    renderModal();
    expect(screen.queryByTestId('meeting-voting-grid')).not.toBeInTheDocument();
  });

  it('renders nothing during RESULTS', () => {
    controller.mockPhase = 'RESULTS';
    renderModal();
    expect(screen.queryByTestId('meeting-voting-grid')).not.toBeInTheDocument();
  });

  it('pauses the town while open', () => {
    renderModal();
    expect(townController.pause).toHaveBeenCalled();
  });

  it('shows every player with dead and voted markers', () => {
    controller.mockHasVoted = [alice];
    renderModal();
    expect(screen.getByText('Our Player')).toBeInTheDocument();
    expect(screen.getByTestId('vote-btn-p2')).toHaveTextContent('VOTED');
    expect(screen.getByTestId('vote-btn-p3')).toHaveTextContent('DEAD');
    expect(screen.getByTestId('vote-btn-p3')).toBeDisabled();
  });

  it('asks for confirmation before casting a vote for a living player', () => {
    renderModal();
    fireEvent.click(screen.getByTestId('vote-btn-p2'));
    expect(castVoteSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('vote-confirm-prompt')).toHaveTextContent('Vote for Alice?');
    fireEvent.click(screen.getByTestId('vote-confirm-btn'));
    expect(castVoteSpy).toHaveBeenCalledWith('p2');
  });

  it('asks for confirmation before casting a skip vote', () => {
    renderModal();
    fireEvent.click(screen.getByTestId('vote-skip-btn'));
    expect(castVoteSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('vote-confirm-prompt')).toHaveTextContent('Skip voting?');
    fireEvent.click(screen.getByTestId('vote-confirm-btn'));
    expect(castVoteSpy).toHaveBeenCalledWith('SKIP');
  });

  it('cancels a pending vote without casting it', () => {
    renderModal();
    fireEvent.click(screen.getByTestId('vote-btn-p2'));
    fireEvent.click(screen.getByTestId('vote-cancel-btn'));
    expect(castVoteSpy).not.toHaveBeenCalled();
    expect(screen.queryByTestId('vote-confirm-prompt')).not.toBeInTheDocument();
    expect(screen.getByTestId('vote-skip-btn')).toBeEnabled();
  });

  it('disables voting once we have voted', () => {
    renderModal();
    act(() => {
      controller.emit('hasVotedChanged', [ourPlayer]);
    });
    expect(screen.getByTestId('vote-btn-p2')).toBeDisabled();
    expect(screen.getByTestId('vote-skip-btn')).toBeDisabled();
  });

  it('disables voting for a dead player', () => {
    controller.mockAliveIDs = [alice.id];
    renderModal();
    expect(screen.getByTestId('vote-btn-p2')).toBeDisabled();
    expect(screen.getByTestId('vote-skip-btn')).toBeDisabled();
  });

  it('disables voting during DISCUSSION', () => {
    controller.mockPhase = 'DISCUSSION';
    renderModal();
    expect(screen.getByTestId('meeting-timer')).toHaveTextContent('Voting begins in 30s');
    expect(screen.getByTestId('vote-btn-p2')).toBeDisabled();
    expect(screen.getByTestId('vote-skip-btn')).toBeDisabled();
  });

  it('counts the timer down and stops at zero', () => {
    controller.mockTimerSec = 2;
    renderModal();
    expect(screen.getByTestId('meeting-timer')).toHaveTextContent('Voting ends in 2s');
    act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(screen.getByTestId('meeting-timer')).toHaveTextContent('Voting ends in 1s');
    act(() => {
      jest.advanceTimersByTime(5000);
    });
    expect(screen.getByTestId('meeting-timer')).toHaveTextContent('Voting ends in 0s');
  });

  it('resets the timer when the phase changes', () => {
    controller.mockPhase = 'DISCUSSION';
    controller.mockTimerSec = 5;
    renderModal();
    act(() => {
      jest.advanceTimersByTime(5000);
    });
    controller.mockPhase = 'VOTING';
    controller.mockTimerSec = 30;
    act(() => {
      controller.emit('phaseChanged', 'VOTING');
    });
    expect(screen.getByTestId('meeting-timer')).toHaveTextContent('Voting ends in 30s');
    expect(screen.getByTestId('vote-btn-p2')).toBeEnabled();
  });

  it('closes and unpauses the town when the meeting moves to RESULTS', () => {
    renderModal();
    expect(townController.unPause).not.toHaveBeenCalled();
    act(() => {
      controller.emit('phaseChanged', 'RESULTS');
    });
    expect(townController.unPause).toHaveBeenCalled();
  });
});
