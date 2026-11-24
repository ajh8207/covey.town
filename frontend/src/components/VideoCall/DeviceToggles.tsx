/*
 * AI assistance: written with Claude Code (Anthropic's Claude), prompted by Kush; see the PR
 * discussion for the session record.
 */
import { Button, useToast } from '@chakra-ui/react';
import MicIcon from '@material-ui/icons/Mic';
import MicOffIcon from '@material-ui/icons/MicOff';
import VideocamIcon from '@material-ui/icons/Videocam';
import VideocamOffIcon from '@material-ui/icons/VideocamOff';
import React, { useCallback } from 'react';
import { kitButtonProps, kitColours } from '../Town/interactables/ImpostorArcade/GraveyardKit';
import { useVideoCall, useVideoCallSnapshot } from './VideoCallContext';

/** Props for DeviceToggles */
export interface DeviceTogglesProps {
  /** The buttons' height in pixels */
  height?: number;
}

/** The icon colour on a quiet (switched off) button */
const offIcon = { color: kitColours.coral };

/**
 * The microphone and camera buttons, as the kit's pills: amber while the device is on, a quiet
 * outline with a red icon while it is off. A device that could not be opened is disabled.
 */
export default function DeviceToggles({ height = 36 }: DeviceTogglesProps): JSX.Element {
  const call = useVideoCall();
  const { isMicEnabled, isCameraEnabled, hasMicrophone, hasCamera } = useVideoCallSnapshot();
  const toast = useToast();
  // one width for both, wide enough for the longest label, so a click never shifts the buttons
  const pillWidth = `${Math.round(height * 4.4)}px`;
  const reportFailure = useCallback(
    (error: Error) =>
      toast({ title: 'Could not change the device', description: error.message, status: 'error' }),
    [toast],
  );

  return (
    <>
      <Button
        {...kitButtonProps(isMicEnabled ? 'amber' : 'quiet', height)}
        minW={pillWidth}
        leftIcon={
          isMicEnabled ? (
            <MicIcon fontSize='small' />
          ) : (
            <MicOffIcon fontSize='small' style={offIcon} />
          )
        }
        isDisabled={!hasMicrophone}
        onClick={() => call.setMicEnabled(!isMicEnabled).catch(reportFailure)}>
        {isMicEnabled ? 'Mute' : 'Unmute'}
      </Button>
      <Button
        {...kitButtonProps(isCameraEnabled ? 'amber' : 'quiet', height)}
        minW={pillWidth}
        leftIcon={
          isCameraEnabled ? (
            <VideocamIcon fontSize='small' />
          ) : (
            <VideocamOffIcon fontSize='small' style={offIcon} />
          )
        }
        isDisabled={!hasCamera}
        onClick={() => call.setCameraEnabled(!isCameraEnabled).catch(reportFailure)}>
        {isCameraEnabled ? 'Stop video' : 'Start video'}
      </Button>
    </>
  );
}
