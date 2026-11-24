/*
 * AI assistance: rewritten with Claude Code (Anthropic's Claude), prompted by Kush, when the
 * video call moved from Twilio to Agora; see the PR discussion for the session record.
 */
import { Box, Button, Flex, Text } from '@chakra-ui/react';
import CallEndIcon from '@material-ui/icons/CallEnd';
import React, { useEffect } from 'react';
import { KIT_BODY_FONT } from '../../../classes/impostor/hud/KitStyle';
import { usePlayersInVideoCall } from '../../../classes/TownController';
import useTownController from '../../../hooks/useTownController';
import TownSettings from '../../Login/TownSettings';
import {
  crewColourCss,
  kitButtonProps,
  kitColours,
} from '../../Town/interactables/ImpostorArcade/GraveyardKit';
import ViewingAreaVideo from '../../Town/interactables/ViewingAreaVideo';
import { callBar, CALL_BUTTON_GAP, CALL_BUTTON_HEIGHT } from '../callKit';
import DeviceToggles from '../DeviceToggles';
import { useVideoCall, useVideoCallSnapshot } from '../VideoCallContext';
import ToggleChatButton from '../ToggleChatButton';
import VideoTile from '../VideoTile';
import useSpatialAudio from './useSpatialAudio';

/** Words for the call's state when it is not simply connected */
const stateNotes: Partial<Record<string, string>> = {
  connecting: 'Connecting video...',
  unavailable: 'Video is not set up on this server',
  disconnected: 'Video disconnected',
};

/**
 * The video call inside a town: the player's own camera and the cameras of the players they can
 * hear, above a bar with chat, microphone, camera, town settings and leave. It sits in the bottom
 * left corner, clear of the ship's task list (top left) and Kill and Report buttons (bottom
 * right).
 *
 * Who is heard is TownController.nearbyPlayers, which applies the town's hearing range and the
 * game's audio policy for ghosts and meetings; the call receives nobody else. Each voice is
 * louder when its player is closer and comes from their side (useSpatialAudio); the closest
 * players also get a video tile.
 */
export default function VideoOverlay(): JSX.Element {
  const call = useVideoCall();
  const snapshot = useVideoCallSnapshot();
  const townController = useTownController();
  const nearbyPlayers = usePlayersInVideoCall();
  const videoIDs = useSpatialAudio(nearbyPlayers);

  // leaving the town (the button, or the town closing) unmounts this overlay: leave the call too
  useEffect(() => {
    const leaveCall = () => {
      call.leave();
    };
    window.addEventListener('beforeunload', leaveCall);
    return () => {
      window.removeEventListener('beforeunload', leaveCall);
      leaveCall();
    };
  }, [call]);

  // players further away are heard (quieter, from their side) but get no tile
  const remoteTiles = nearbyPlayers.flatMap(player => {
    const remote = videoIDs.has(player.id)
      ? snapshot.remoteUsers.find(user => user.id === player.id)
      : undefined;
    return remote ? [{ player, remote }] : [];
  });
  const hasVideo = snapshot.state !== 'unavailable';
  const stateNote = stateNotes[snapshot.state];

  return (
    <Box
      position='fixed'
      left={4}
      bottom={4}
      zIndex={20}
      maxWidth='60vw'
      pointerEvents='none'
      data-testid='video-overlay'>
      <Flex wrap='wrap' gap={CALL_BUTTON_GAP} mb={CALL_BUTTON_GAP} alignItems='flex-end'>
        {hasVideo && (
          <VideoTile
            videoTrack={snapshot.isCameraEnabled ? snapshot.localVideoTrack : undefined}
            label={`${townController.userName} (you)`}
            isMuted={!snapshot.isMicEnabled}
            isMirrored
            accent={crewColourCss(townController.ourPlayer.id)}
          />
        )}
        {remoteTiles.map(({ player, remote }) => (
          <VideoTile
            key={player.id}
            videoTrack={remote.videoTrack}
            label={player.userName}
            isMuted={!remote.isHeard}
            accent={crewColourCss(player.id)}
          />
        ))}
        <Box pointerEvents='auto'>
          <ViewingAreaVideo />
        </Box>
      </Flex>
      <Flex
        pointerEvents='auto'
        wrap='wrap'
        gap={CALL_BUTTON_GAP}
        alignItems='center'
        width='fit-content'
        {...callBar}>
        <ToggleChatButton height={CALL_BUTTON_HEIGHT} />
        {hasVideo && <DeviceToggles height={CALL_BUTTON_HEIGHT} />}
        <TownSettings />
        <Button
          {...kitButtonProps('danger', CALL_BUTTON_HEIGHT)}
          leftIcon={<CallEndIcon fontSize='small' />}
          onClick={() => townController.disconnect()}>
          Leave
        </Button>
        {stateNote && (
          <Text fontFamily={KIT_BODY_FONT} fontSize='sm' color={kitColours.muted} px={2}>
            {stateNote}
          </Text>
        )}
      </Flex>
    </Box>
  );
}
