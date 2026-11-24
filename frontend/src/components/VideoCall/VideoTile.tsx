/*
 * AI assistance: written with Claude Code (Anthropic's Claude), prompted by Kush; see the PR
 * discussion for the session record.
 */
import { Box, Center, Flex, Text } from '@chakra-ui/react';
import MicOffIcon from '@material-ui/icons/MicOff';
import type { ICameraVideoTrack, IRemoteVideoTrack } from 'agora-rtc-sdk-ng';
import React, { useEffect, useRef } from 'react';
import { KIT_BODY_FONT, KIT_DISPLAY_FONT } from '../../classes/impostor/hud/KitStyle';
import { kitColours } from '../Town/interactables/ImpostorArcade/GraveyardKit';

/** Props for VideoTile */
export interface VideoTileProps {
  /** The camera to show, or undefined to show the player's initial instead */
  videoTrack?: ICameraVideoTrack | IRemoteVideoTrack;
  /** The name on the plate under the picture */
  label: string;
  /** Shows a crossed-out microphone */
  isMuted: boolean;
  /** Mirrors the picture, as people expect of their own camera */
  isMirrored?: boolean;
  /** Width in CSS pixels; the height follows at 4:3 */
  width?: number;
  /** The frame's colour: the player's crew colour, so a face matches its crewmate */
  accent?: string;
}

/**
 * One player in the call: their camera, or their initial when the camera is off, framed in their
 * crew colour with their name on a plate, in the game's art kit.
 */
export default function VideoTile({
  videoTrack,
  label,
  isMuted,
  isMirrored = false,
  width = 192,
  accent = kitColours.amber,
}: VideoTileProps): JSX.Element {
  const pictureRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const picture = pictureRef.current;
    if (!videoTrack || !picture) {
      return undefined;
    }
    videoTrack.play(picture, { fit: 'cover', mirror: isMirrored });
    return () => {
      videoTrack.stop();
    };
  }, [videoTrack, isMirrored]);

  return (
    <Box
      position='relative'
      width={`${width}px`}
      height={`${(width * 3) / 4}px`}
      bg={kitColours.night}
      borderWidth='3px'
      borderColor={accent}
      borderRadius='xl'
      overflow='hidden'
      boxShadow={`0 4px 0 ${kitColours.ink}, 0 8px 16px rgba(0, 0, 0, 0.45)`}
      data-testid='video-tile'>
      {videoTrack ? (
        <Box ref={pictureRef} position='absolute' inset={0} />
      ) : (
        <Center position='absolute' inset={0}>
          <Center
            boxSize={`${Math.round(width * 0.32)}px`}
            borderRadius='full'
            bg={accent}
            boxShadow={`0 3px 0 ${kitColours.ink}`}>
            <Text
              fontFamily={KIT_DISPLAY_FONT}
              fontSize={`${Math.round(width * 0.16)}px`}
              color={kitColours.ink}>
              {label.slice(0, 1).toUpperCase()}
            </Text>
          </Center>
        </Center>
      )}
      <Flex
        position='absolute'
        bottom='6px'
        left='6px'
        maxWidth='calc(100% - 12px)'
        alignItems='center'
        gap={1}
        px={2}
        py='1px'
        bg='rgba(27, 23, 48, 0.88)'
        color={kitColours.cream}
        borderRadius='full'
        borderWidth='1px'
        borderColor='rgba(244, 230, 200, 0.25)'>
        {isMuted && (
          <MicOffIcon style={{ fontSize: 14, color: kitColours.coral }} aria-label='muted' />
        )}
        <Text fontFamily={KIT_BODY_FONT} fontWeight={700} fontSize='xs' isTruncated>
          {label}
        </Text>
      </Flex>
    </Box>
  );
}
