/*
 * AI assistance: written with Claude Code (Anthropic's Claude), prompted by Kush; see the PR
 * discussion for the session record.
 */
import React, { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import {
  storedVideoPreferences,
  storeVideoPreferences,
} from '../../classes/LocalStorage/VideoPreferences';
import { agoraSdk } from '../../classes/video/agoraSdk';
import SpatialAudioMixer, { isSpatialAudioSupported } from '../../classes/video/SpatialAudioMixer';
import VideoCallController, { VideoCallSnapshot } from '../../classes/video/VideoCallController';

const callContext = createContext<VideoCallController | null>(null);

/** Props for VideoCallProvider */
export interface VideoCallProviderProps {
  /** The app's screens, which can then use the call */
  children: ReactNode;
  /** Shows an error from the call (a failed subscription, say) to the player */
  onError?: (error: Error) => void;
}

/**
 * Holds the app's one video call, from the pre-join screen to leaving a town, and remembers
 * whether the microphone and camera were on.
 */
export function VideoCallProvider({ children, onError }: VideoCallProviderProps): JSX.Element {
  const [call] = useState(
    () =>
      new VideoCallController(
        agoraSdk,
        storedVideoPreferences(),
        isSpatialAudioSupported() ? new SpatialAudioMixer() : undefined,
      ),
  );
  useEffect(() => {
    const remember = (snapshot: VideoCallSnapshot) =>
      storeVideoPreferences({
        micEnabled: snapshot.isMicEnabled,
        cameraEnabled: snapshot.isCameraEnabled,
      });
    const report = (error: Error) => onError?.(error);
    call.addListener('callChanged', remember);
    call.addListener('callError', report);
    return () => {
      call.removeListener('callChanged', remember);
      call.removeListener('callError', report);
    };
  }, [call, onError]);
  return <callContext.Provider value={call}>{children}</callContext.Provider>;
}

/**
 * The app's video call. Must be used inside VideoCallProvider.
 */
export function useVideoCall(): VideoCallController {
  const call = useContext(callContext);
  if (!call) {
    throw new Error('useVideoCall must be used inside a VideoCallProvider');
  }
  return call;
}

/**
 * The call's current state; the component re-renders whenever it changes.
 */
export function useVideoCallSnapshot(): VideoCallSnapshot {
  const call = useVideoCall();
  const [snapshot, setSnapshot] = useState(call.snapshot);
  useEffect(() => {
    setSnapshot(call.snapshot);
    call.addListener('callChanged', setSnapshot);
    return () => {
      call.removeListener('callChanged', setSnapshot);
    };
  }, [call]);
  return snapshot;
}
