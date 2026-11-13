import {
  Badge,
  Box,
  Button,
  Flex,
  Heading,
  HStack,
  Image,
  List,
  ListItem,
  Text,
  useToast,
  VStack,
} from '@chakra-ui/react';
import React, { useEffect, useState } from 'react';
import ImpostorSessionController from '../../../../classes/interactable/ImpostorSessionController';
import PlayerController from '../../../../classes/PlayerController';
import { useInteractableAreaController } from '../../../../classes/TownController';
import useTownController from '../../../../hooks/useTownController';
import { KIT_BODY_FONT, KIT_DISPLAY_FONT } from '../../../../classes/impostor/hud/KitStyle';
import { GameStatus, InteractableID } from '../../../../types/CoveyTownSocket';
import { kitColours, kitTitle, kitArt, kitButtonProps, kitChipProps } from './GraveyardKit';

/** The dark glass behind each list in the panel. */
const wellProps = {
  borderWidth: '2px',
  borderColor: kitColours.glass,
  borderRadius: 'md',
  p: 3,
  bg: 'rgba(12, 10, 26, 0.55)',
};

/** The small heading above each list in the panel. */
const wellTitleProps = {
  as: 'h3' as const,
  fontFamily: KIT_DISPLAY_FONT,
  fontWeight: 'normal',
  fontSize: '13px',
  color: kitColours.seafoam,
  mb: 2,
};

/**
 * The ImpostorArea component renders the lobby panel for the Graveyard Shift arcade machine.
 *
 * Responsibilities:
 * - Displays the current lobby status and capacity (4 to 10 players).
 * - Lists all joined players with a HOST badge next to the host and YOU next to the current user.
 * - Provides a "Join Lobby" button for new players (disabled when lobby is full).
 * - Provides a "Leave Lobby" button for players currently in the lobby.
 * - Provides a "Start Game" button exclusively for the host, enabled once at least 4 players join.
 * - Emits toast notifications for network errors or action failures.
 */
export default function ImpostorArea({
  interactableID,
}: {
  interactableID: InteractableID;
}): JSX.Element {
  const controller = useInteractableAreaController<ImpostorSessionController>(interactableID);
  const townController = useTownController();
  const toast = useToast();

  const [players, setPlayers] = useState<PlayerController[]>(controller.players);
  const [status, setStatus] = useState<GameStatus>(controller.status);
  const [host, setHost] = useState<PlayerController | undefined>(controller.host);
  const [isPlayer, setIsPlayer] = useState<boolean>(controller.isPlayer);
  const [isHost, setIsHost] = useState<boolean>(controller.isHost);
  const [canStart, setCanStart] = useState<boolean>(controller.canStart);

  const [isJoining, setIsJoining] = useState<boolean>(false);
  const [isLeaving, setIsLeaving] = useState<boolean>(false);
  const [isStarting, setIsStarting] = useState<boolean>(false);

  useEffect(() => {
    const updateLobbyState = () => {
      setPlayers(controller.players);
      setStatus(controller.status);
      setHost(controller.host);
      setIsPlayer(controller.isPlayer);
      setIsHost(controller.isHost);
      setCanStart(controller.canStart);
    };

    controller.addListener('gameUpdated', updateLobbyState);
    controller.addListener('playersChange', updateLobbyState);
    return () => {
      controller.removeListener('gameUpdated', updateLobbyState);
      controller.removeListener('playersChange', updateLobbyState);
    };
  }, [controller]);

  const handleJoin = async () => {
    setIsJoining(true);
    try {
      await controller.joinGame();
    } catch (err) {
      toast({
        title: 'Error joining lobby',
        description: (err as Error).toString(),
        status: 'error',
      });
    } finally {
      setIsJoining(false);
    }
  };

  const handleLeave = async () => {
    setIsLeaving(true);
    try {
      await controller.leaveGame();
    } catch (err) {
      toast({
        title: 'Error leaving lobby',
        description: (err as Error).toString(),
        status: 'error',
      });
    } finally {
      setIsLeaving(false);
    }
  };

  const handleStart = async () => {
    setIsStarting(true);
    try {
      await controller.startGame();
    } catch (err) {
      toast({
        title: 'Error starting game',
        description: (err as Error).toString(),
        status: 'error',
      });
    } finally {
      setIsStarting(false);
    }
  };

  const getStatusBadge = () => {
    switch (status) {
      case 'WAITING_FOR_PLAYERS':
        return <Badge {...kitChipProps('amber')}>Waiting for players</Badge>;
      case 'WAITING_TO_START':
        return <Badge {...kitChipProps('seafoam')}>Ready to start</Badge>;
      case 'IN_PROGRESS':
        return <Badge {...kitChipProps('cream')}>Match in progress</Badge>;
      case 'OVER':
        return <Badge {...kitChipProps('muted')}>Match concluded</Badge>;
      default:
        return <Badge {...kitChipProps('muted')}>Unknown</Badge>;
    }
  };

  return (
    <VStack
      align='stretch'
      spacing={4}
      p={4}
      bg={kitColours.night}
      color={kitColours.cream}
      fontFamily={KIT_BODY_FONT}
      borderRadius='lg'>
      <Image src={kitArt('logo.webp')} alt='Graveyard Shift' h='92px' objectFit='contain' />
      <Box>
        <HStack justify='space-between' align='center'>
          <Heading as='h2' {...kitTitle} fontSize='18px'>
            Graveyard Shift Lobby
          </Heading>
          {getStatusBadge()}
        </HStack>
        <Text fontSize='sm' color={kitColours.muted}>
          {players.length} / {controller.maxPlayers} joined (min {controller.minPlayers} required)
        </Text>
      </Box>

      <Box {...wellProps}>
        <Heading {...wellTitleProps}>Players in Lobby</Heading>
        <List spacing={2} aria-label='list of players in the game'>
          {players.length === 0 ? (
            <ListItem color={kitColours.muted}>
              No players in lobby yet. Click &apos;Join Lobby&apos; to become host!
            </ListItem>
          ) : (
            players.map(player => {
              const isPlayerHost = player.id === host?.id;
              const isCurrentUser = player.id === townController.ourPlayer.id;
              return (
                <ListItem key={player.id}>
                  <Flex justify='space-between' align='center'>
                    <Text fontWeight={isCurrentUser ? 700 : 500}>{player.userName}</Text>
                    <HStack spacing={1}>
                      {isPlayerHost && <Badge {...kitChipProps('amber')}>HOST</Badge>}
                      {isCurrentUser && <Badge {...kitChipProps('seafoam')}>YOU</Badge>}
                    </HStack>
                  </Flex>
                </ListItem>
              );
            })
          )}
        </List>
      </Box>

      <VStack align='stretch' spacing={2}>
        {!isPlayer && status !== 'IN_PROGRESS' && (
          <Button
            {...kitButtonProps('amber')}
            onClick={handleJoin}
            isLoading={isJoining}
            isDisabled={controller.isLobbyFull}>
            {controller.isLobbyFull ? 'Lobby Full (10/10)' : 'Join Lobby'}
          </Button>
        )}

        {isPlayer && status !== 'IN_PROGRESS' && (
          <Button {...kitButtonProps('danger')} onClick={handleLeave} isLoading={isLeaving}>
            Leave Lobby
          </Button>
        )}

        {isPlayer && isHost && (
          <Button
            {...kitButtonProps('amber')}
            onClick={handleStart}
            isLoading={isStarting}
            isDisabled={!canStart}>
            {canStart
              ? 'Start Game'
              : `Waiting for players (${players.length}/${controller.minPlayers})`}
          </Button>
        )}

        {status !== 'IN_PROGRESS' && (
          <Button {...kitButtonProps('quiet', 38)} onClick={() => controller.emit('openSettings')}>
            ⚙️ Match Settings {isHost ? '(Configure)' : '(View)'}
          </Button>
        )}

        {status === 'IN_PROGRESS' ? (
          <Button {...kitButtonProps('amber')} onClick={() => townController.launchShipScene()}>
            Enter Ship Scene
          </Button>
        ) : (
          <Button {...kitButtonProps('quiet', 38)} onClick={() => townController.launchShipScene()}>
            Explore Ship Scene (Demo)
          </Button>
        )}
      </VStack>

      {controller.history.length > 0 && (
        <Box {...wellProps}>
          <Heading {...wellTitleProps}>Past Matches ({controller.history.length})</Heading>
          <List spacing={2}>
            {controller.history.map(match => {
              const scores = match.scores || {};
              const playerNames = Object.keys(scores);
              const winners = playerNames.filter(p => scores[p] > 0);
              return (
                <ListItem key={match.gameID} fontSize='sm'>
                  <HStack justify='space-between'>
                    <Text fontWeight='medium' flex='none'>
                      Match {match.gameID.slice(0, 8)}
                    </Text>
                    <Badge
                      {...kitChipProps(winners.length > 0 ? 'seafoam' : 'muted')}
                      minW={0}
                      whiteSpace='normal'
                      wordBreak='break-all'
                      textAlign='right'>
                      {winners.length > 0 ? `${winners.join(', ')} Won` : 'Completed'}
                    </Badge>
                  </HStack>
                </ListItem>
              );
            })}
          </List>
        </Box>
      )}
    </VStack>
  );
}
