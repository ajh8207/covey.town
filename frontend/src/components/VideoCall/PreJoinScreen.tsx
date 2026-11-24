/*
 * AI assistance: written with Claude Code (Anthropic's Claude), prompted by Kush; see the PR
 * discussion for the session record. It replaces the Twilio app's PreJoinScreens.
 */
import { Box, Flex, Heading, Image, Stack, Text } from '@chakra-ui/react';
import React, { useEffect } from 'react';
import TownSelection from '../Login/TownSelection';
import { kitArt, kitColours } from '../Town/interactables/ImpostorArcade/GraveyardKit';
import { loginHeading, loginSection, loginText, loginTitle } from './callKit';
import DeviceToggles from './DeviceToggles';
import MediaErrorNotice from './MediaErrorNotice';
import { useVideoCall, useVideoCallSnapshot } from './VideoCallContext';
import IntroContainer from './VideoFrontend/components/IntroContainer/IntroContainer';
import VideoTile from './VideoTile';

/**
 * The first screen, in the game's art kit: the logo and a welcome, a preview of the camera with
 * the microphone and camera buttons, then the name and town choice. Opening the devices here lets
 * the browser ask for permission before the player joins a town.
 */
export default function PreJoinScreen(): JSX.Element {
  const call = useVideoCall();
  const { localVideoTrack, isCameraEnabled, isMicEnabled } = useVideoCallSnapshot();
  useEffect(() => {
    call.prepareLocalTracks();
  }, [call]);

  return (
    <IntroContainer>
      <Stack spacing={4}>
        <Box textAlign='center'>
          <Image
            src={kitArt('logo.webp')}
            alt='Graveyard Shift'
            h={{ base: '72px', md: '96px' }}
            mx='auto'
            mb={2}
          />
          <Heading as='h2' {...loginTitle}>
            Welcome to Covey.Town!
          </Heading>
          <Text {...loginText} color={kitColours.muted} mt={2} maxW='620px' mx='auto'>
            Covey.Town is a social platform that integrates a 2D game-like metaphor with video chat.
            To get started, setup your camera and microphone, choose a username, and then create a
            new town to hang out in, or join an existing one.
          </Text>
        </Box>
        <Box {...loginSection}>
          <Heading as='h3' {...loginHeading}>
            Camera check
          </Heading>
          <Flex gap={6} alignItems='center' wrap='wrap'>
            <VideoTile
              videoTrack={isCameraEnabled ? localVideoTrack : undefined}
              label='You'
              isMuted={!isMicEnabled}
              isMirrored
              width={280}
            />
            <Stack spacing={4} alignItems='flex-start'>
              <Flex direction='column' gap={3}>
                <DeviceToggles height={44} />
              </Flex>
              <Text {...loginText} fontSize='sm' color={kitColours.muted} maxW='260px'>
                Players near you in town will see and hear you. You can change both at any time.
              </Text>
            </Stack>
          </Flex>
          <MediaErrorNotice />
        </Box>
        <TownSelection />
      </Stack>
    </IntroContainer>
  );
}
