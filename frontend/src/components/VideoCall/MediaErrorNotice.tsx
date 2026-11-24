/*
 * AI assistance: written with Claude Code (Anthropic's Claude), prompted by Kush; see the PR
 * discussion for the session record.
 */
import { Alert, AlertDescription, AlertIcon, AlertTitle, Box } from '@chakra-ui/react';
import React from 'react';
import { KIT_BODY_FONT } from '../../classes/impostor/hud/KitStyle';
import { kitColours } from '../Town/interactables/ImpostorArcade/GraveyardKit';
import { useVideoCallSnapshot } from './VideoCallContext';

/** A headline and an explanation for a camera or microphone that could not be opened */
export interface MediaErrorText {
  /** What went wrong, in a few words */
  headline: string;
  /** What the player can do about it */
  message: string;
}

/**
 * The words for a device error. Agora wraps the browser's error, so its message carries both
 * Agora's code (PERMISSION_DENIED, DEVICE_NOT_FOUND) and the browser's error name.
 *
 * @param error the error from opening the camera or microphone
 */
export function mediaErrorText(error: Error): MediaErrorText {
  const text = `${error.name} ${error.message}`;
  if (/PERMISSION_DENIED|NotAllowedError/.test(text)) {
    return {
      headline: 'Unable to access the camera or microphone',
      message:
        'The browser was not allowed to use them. Allow camera and microphone access for this ' +
        'site and reload the page.',
    };
  }
  if (/DEVICE_NOT_FOUND|NotFoundError/.test(text)) {
    return {
      headline: 'No camera or microphone found',
      message: 'Other players will not see or hear you. Connect a device and reload the page.',
    };
  }
  return { headline: 'Error opening the camera or microphone', message: error.message };
}

/**
 * Explains, on the pre-join screen, why the camera or microphone did not open. The town still
 * works: the player simply joins without that device.
 */
export default function MediaErrorNotice(): JSX.Element | null {
  const { mediaError } = useVideoCallSnapshot();
  if (!mediaError) {
    return null;
  }
  const { headline, message } = mediaErrorText(mediaError);
  return (
    <Alert
      status='warning'
      mt={4}
      borderRadius='lg'
      bg='rgba(232, 87, 74, 0.14)'
      borderWidth='1px'
      borderColor={kitColours.coral}
      color={kitColours.cream}
      fontFamily={KIT_BODY_FONT}>
      <AlertIcon color={kitColours.coral} />
      <Box>
        <AlertTitle>{headline}</AlertTitle>
        <AlertDescription>{message}</AlertDescription>
      </Box>
    </Alert>
  );
}
