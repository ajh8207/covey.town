import {
  Badge,
  Box,
  Button,
  Flex,
  Heading,
  HStack,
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
import { GameStatus, InteractableID } from '../../../../types/CoveyTownSocket';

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
        return <Badge colorScheme='yellow'>Waiting for players</Badge>;
      case 'WAITING_TO_START':
        return <Badge colorScheme='green'>Ready to start</Badge>;
      case 'IN_PROGRESS':
        return <Badge colorScheme='blue'>Match in progress</Badge>;
      case 'OVER':
        return <Badge colorScheme='purple'>Match concluded</Badge>;
      default:
        return <Badge>Unknown</Badge>;
    }
  };

  return (
    <VStack align='stretch' spacing={4} p={2}>
      <Box>
        <HStack justify='space-between' align='center'>
          <Heading as='h2' size='md'>
            Graveyard Shift Lobby
          </Heading>
          {getStatusBadge()}
        </HStack>
        <Text fontSize='sm' color='gray.500'>
          {players.length} / {controller.maxPlayers} joined (min {controller.minPlayers} required)
        </Text>
      </Box>

      <Box borderWidth='1px' borderRadius='md' p={3} bg='gray.50'>
        <Heading as='h3' size='xs' textTransform='uppercase' color='gray.600' mb={2}>
          Players in Lobby
        </Heading>
        <List spacing={2} aria-label='list of players in the game'>
          {players.length === 0 ? (
            <ListItem color='gray.400' fontStyle='italic'>
              No players in lobby yet. Click &apos;Join Lobby&apos; to become host!
            </ListItem>
          ) : (
            players.map(player => {
              const isPlayerHost = player.id === host?.id;
              const isCurrentUser = player.id === townController.ourPlayer.id;
              return (
                <ListItem key={player.id}>
                  <Flex justify='space-between' align='center'>
                    <Text fontWeight={isCurrentUser ? 'bold' : 'normal'}>{player.userName}</Text>
                    <HStack spacing={1}>
                      {isPlayerHost && <Badge colorScheme='purple'>HOST</Badge>}
                      {isCurrentUser && <Badge colorScheme='blue'>YOU</Badge>}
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
            colorScheme='blue'
            onClick={handleJoin}
            isLoading={isJoining}
            isDisabled={controller.isLobbyFull}>
            {controller.isLobbyFull ? 'Lobby Full (10/10)' : 'Join Lobby'}
          </Button>
        )}

        {isPlayer && status !== 'IN_PROGRESS' && (
          <Button colorScheme='red' variant='outline' onClick={handleLeave} isLoading={isLeaving}>
            Leave Lobby
          </Button>
        )}

        {isPlayer && isHost && (
          <Button
            colorScheme='green'
            onClick={handleStart}
            isLoading={isStarting}
            isDisabled={!canStart}>
            {canStart
              ? 'Start Game'
              : `Waiting for players (${players.length}/${controller.minPlayers})`}
          </Button>
        )}

        {status !== 'IN_PROGRESS' && (
          <Button
            colorScheme='purple'
            variant='outline'
            size='sm'
            onClick={() => controller.emit('openSettings')}>
            ⚙️ Match Settings {isHost ? '(Configure)' : '(View)'}
          </Button>
        )}

        {status === 'IN_PROGRESS' ? (
          <Button colorScheme='teal' onClick={() => townController.launchShipScene()}>
            Enter Ship Scene
          </Button>
        ) : (
          <Button
            colorScheme='teal'
            variant='ghost'
            size='sm'
            onClick={() => townController.launchShipScene()}>
            Explore Ship Scene (Demo)
          </Button>
        )}
      </VStack>

      {controller.history.length > 0 && (
        <Box borderWidth='1px' borderRadius='md' p={3} bg='gray.50'>
          <Heading as='h3' size='xs' textTransform='uppercase' color='gray.600' mb={2}>
            Past Matches ({controller.history.length})
          </Heading>
          <List spacing={2}>
            {controller.history.map(match => {
              const scores = match.scores || {};
              const playerNames = Object.keys(scores);
              const winners = playerNames.filter(p => scores[p] > 0);
              return (
                <ListItem key={match.gameID} fontSize='sm'>
                  <HStack justify='space-between'>
                    <Text fontWeight='medium'>Match {match.gameID.slice(0, 8)}</Text>
                    <Badge colorScheme={winners.length > 0 ? 'green' : 'gray'}>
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
