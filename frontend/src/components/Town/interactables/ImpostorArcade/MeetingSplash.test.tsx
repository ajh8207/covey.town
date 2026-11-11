// AI assistance: written with Claude Code, prompted by Kush; see the PR discussion.
import { ChakraProvider } from '@chakra-ui/react';
import '@testing-library/jest-dom';
import { act, render, screen } from '@testing-library/react';
import EventEmitter from 'events';
import React from 'react';
import ImpostorSessionController from '../../../../classes/interactable/ImpostorSessionController';
import MeetingSplash, { MEETING_SPLASH_MS } from './MeetingSplash';

/** Just the parts of the session controller that the splash reads. */
class FakeSession extends EventEmitter {
  public meetingPhase: string | undefined = undefined;

  public bodies: unknown[] = [];

  public setPhase(phase: string | undefined) {
    this.meetingPhase = phase;
    this.emit('phaseChanged', phase);
  }

  public setBodies(bodies: unknown[]) {
    this.bodies = bodies;
    this.emit('bodiesChanged', bodies);
  }
}

describe('MeetingSplash', () => {
  let session: FakeSession;

  beforeEach(() => {
    jest.useFakeTimers();
    session = new FakeSession();
    render(
      <ChakraProvider>
        <MeetingSplash controller={session as unknown as ImpostorSessionController} />
      </ChakraProvider>,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const startMeeting = () => act(() => session.setPhase('DISCUSSION'));

  it('shows nothing while there is no meeting', () => {
    expect(screen.queryByTestId('meeting-splash')).not.toBeInTheDocument();
  });

  it('announces an emergency meeting when no body was on the floor', () => {
    startMeeting();
    expect(screen.getByText('EMERGENCY MEETING')).toBeInTheDocument();
  });

  it('announces a report when a body was on the floor, even once it is cleared', () => {
    act(() => session.setBodies([{ playerID: 'p1' }]));
    act(() => session.setBodies([]));
    startMeeting();
    expect(screen.getByText('DEAD BODY REPORTED')).toBeInTheDocument();
  });

  it('goes away by itself', () => {
    startMeeting();
    act(() => {
      jest.advanceTimersByTime(MEETING_SPLASH_MS);
    });
    expect(screen.queryByTestId('meeting-splash')).not.toBeInTheDocument();
  });

  it('does not play again when the meeting moves from discussion to voting', () => {
    startMeeting();
    act(() => {
      jest.advanceTimersByTime(MEETING_SPLASH_MS);
    });
    act(() => session.setPhase('VOTING'));
    expect(screen.queryByTestId('meeting-splash')).not.toBeInTheDocument();
  });

  it('forgets the body once its meeting has started', () => {
    act(() => session.setBodies([{ playerID: 'p1' }]));
    startMeeting();
    act(() => {
      jest.advanceTimersByTime(MEETING_SPLASH_MS);
    });
    act(() => session.setPhase(undefined));
    act(() => session.setBodies([]));
    startMeeting();
    expect(screen.getByText('EMERGENCY MEETING')).toBeInTheDocument();
  });
});
