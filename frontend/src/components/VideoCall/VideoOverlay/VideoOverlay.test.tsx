/*
 * AI assistance: written with Claude Code (Anthropic's Claude), prompted by Kush; see the PR
 * discussion for the session record.
 */
import { ChakraProvider } from '@chakra-ui/react';
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import type { VideoCallSnapshot } from '../../../classes/video/VideoCallController';
import VideoOverlay from './VideoOverlay';

const mockCall = {
  setAudibleUsers: jest.fn(),
  setSpatialMix: jest.fn(),
  leave: jest.fn(async () => {}),
  setMicEnabled: jest.fn(async () => {}),
  setCameraEnabled: jest.fn(async () => {}),
};
interface MockPlayer {
  id: string;
  userName: string;
  location?: { x: number; y: number; interactableID?: string };
}
let mockSnapshot: VideoCallSnapshot;
let mockNearbyPlayers: MockPlayer[] = [];
let mockMeeting = false;
const mockTownController = {
  userName: 'Kush',
  ourPlayer: {
    id: 'me',
    location: { x: 500, y: 500 } as { x: number; y: number; interactableID?: string },
  },
  audioPolicy: { meetingActive: () => mockMeeting },
  disconnect: jest.fn(),
};

/** The last volume and side the overlay gave a player's voice */
function lastMix(playerID: string) {
  const calls = mockCall.setSpatialMix.mock.calls.filter(([id]) => id === playerID);
  return calls[calls.length - 1]?.[1];
}

jest.mock('../VideoCallContext', () => ({
  useVideoCall: () => mockCall,
  useVideoCallSnapshot: () => mockSnapshot,
}));
jest.mock('../../../classes/TownController', () => ({
  usePlayersInVideoCall: () => mockNearbyPlayers,
}));
jest.mock('../../../hooks/useTownController', () => ({
  __esModule: true,
  default: () => mockTownController,
}));
jest.mock('../../Login/TownSettings', () => ({ __esModule: true, default: () => null }));
jest.mock('../../Town/interactables/ViewingAreaVideo', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('../ToggleChatButton', () => ({ __esModule: true, default: () => null }));

function snapshotWith(overrides: Partial<VideoCallSnapshot>): VideoCallSnapshot {
  return {
    state: 'connected',
    isMicEnabled: true,
    isCameraEnabled: false,
    hasMicrophone: true,
    hasCamera: true,
    remoteUsers: [],
    ...overrides,
  };
}

function renderOverlay() {
  return render(
    <ChakraProvider>
      <VideoOverlay />
    </ChakraProvider>,
  );
}

describe('VideoOverlay', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockNearbyPlayers = [];
    mockMeeting = false;
    mockTownController.ourPlayer.location = { x: 500, y: 500 };
    mockSnapshot = snapshotWith({});
  });

  it('tells the call to receive exactly the nearby players', () => {
    mockNearbyPlayers = [
      { id: 'p1', userName: 'Ada' },
      { id: 'p2', userName: 'Bo' },
    ];
    renderOverlay();
    expect(mockCall.setAudibleUsers).toHaveBeenLastCalledWith(['p1', 'p2'], ['p1', 'p2']);
  });

  it('plays a closer voice louder, and each voice from its side', () => {
    mockNearbyPlayers = [
      { id: 'right', userName: 'Ada', location: { x: 560, y: 500 } },
      { id: 'left', userName: 'Bo', location: { x: 350, y: 500 } },
    ];
    renderOverlay();
    const right = lastMix('right');
    const left = lastMix('left');
    expect(right.pan).toBeGreaterThan(0);
    expect(left.pan).toBeLessThan(0);
    expect(right.volume).toBeGreaterThan(left.volume);
    expect(left.volume).toBeGreaterThan(0);
  });

  it('plays every voice at full volume from the middle during a meeting', () => {
    mockMeeting = true;
    mockNearbyPlayers = [{ id: 'far', userName: 'Ada', location: { x: 1500, y: 900 } }];
    renderOverlay();
    expect(lastMix('far')).toEqual({ volume: 1, pan: 0 });
  });

  it('plays players sharing an area at full volume from the middle', () => {
    mockTownController.ourPlayer.location = { x: 500, y: 500, interactableID: 'game1' };
    mockNearbyPlayers = [
      { id: 'table', userName: 'Ada', location: { x: 800, y: 500, interactableID: 'game1' } },
    ];
    renderOverlay();
    expect(lastMix('table')).toEqual({ volume: 1, pan: 0 });
  });

  it('follows a player who moves, without a re-render', () => {
    jest.useFakeTimers();
    try {
      const walker: MockPlayer = { id: 'walker', userName: 'Ada', location: { x: 560, y: 500 } };
      mockNearbyPlayers = [walker];
      renderOverlay();
      expect(lastMix('walker').pan).toBeGreaterThan(0);
      walker.location = { x: 440, y: 500 };
      jest.advanceTimersByTime(150);
      expect(lastMix('walker').pan).toBeLessThan(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('receives the cameras of the nine closest players only', () => {
    mockNearbyPlayers = Array.from({ length: 11 }, (_unused, i) => ({
      id: `p${i}`,
      userName: `P${i}`,
      location: { x: 500 + (i + 1) * 20, y: 500 },
    }));
    renderOverlay();
    const [heard, watched] = mockCall.setAudibleUsers.mock.calls[0];
    expect(heard).toHaveLength(11);
    expect(watched).toHaveLength(9);
    expect(watched).not.toContain('p9');
    expect(watched).not.toContain('p10');
  });

  it('shows this player and each nearby player the call receives, by name', () => {
    mockNearbyPlayers = [
      { id: 'p1', userName: 'Ada' },
      { id: 'p2', userName: 'Bo' },
    ];
    mockSnapshot = snapshotWith({
      remoteUsers: [
        { id: 'p1', isHeard: true },
        { id: 'stranger', isHeard: true },
      ],
    });
    const overlay = renderOverlay();
    expect(overlay.getAllByTestId('video-tile')).toHaveLength(2);
    expect(overlay.getByText('Kush (you)')).toBeInTheDocument();
    expect(overlay.getByText('Ada')).toBeInTheDocument();
    // Bo is nearby but sends nothing yet; the stranger is received but not nearby
    expect(overlay.queryByText('Bo')).not.toBeInTheDocument();
    expect(overlay.queryByText('stranger')).not.toBeInTheDocument();
  });

  it('marks a nearby player whose microphone is not heard as muted', () => {
    mockNearbyPlayers = [{ id: 'p1', userName: 'Ada' }];
    mockSnapshot = snapshotWith({
      isMicEnabled: true,
      remoteUsers: [{ id: 'p1', isHeard: false }],
    });
    const overlay = renderOverlay();
    expect(overlay.getAllByLabelText('muted')).toHaveLength(1);
  });

  it('keeps chat, settings and leave but no devices when the server has no video', () => {
    mockSnapshot = snapshotWith({ state: 'unavailable' });
    const overlay = renderOverlay();
    expect(overlay.queryAllByTestId('video-tile')).toHaveLength(0);
    expect(overlay.queryByText('Mute')).not.toBeInTheDocument();
    expect(overlay.getByText('Video is not set up on this server')).toBeInTheDocument();
    expect(overlay.getByText('Leave')).toBeInTheDocument();
  });

  it('switches the microphone from its button', () => {
    const overlay = renderOverlay();
    fireEvent.click(overlay.getByText('Mute'));
    expect(mockCall.setMicEnabled).toHaveBeenCalledWith(false);
  });

  it('leaves the town from the Leave button and the call when it goes away', () => {
    const overlay = renderOverlay();
    fireEvent.click(overlay.getByText('Leave'));
    expect(mockTownController.disconnect).toHaveBeenCalled();
    overlay.unmount();
    expect(mockCall.leave).toHaveBeenCalled();
  });
});
