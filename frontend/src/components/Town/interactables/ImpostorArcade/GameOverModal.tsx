import {
  Badge,
  Box,
  Button,
  Heading,
  HStack,
  Modal,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Table,
  Tbody,
  Td,
  Text,
  Th,
  Thead,
  Tr,
  VStack,
} from '@chakra-ui/react';
import React, { useCallback, useEffect, useState } from 'react';
import ImpostorSessionController from '../../../../classes/interactable/ImpostorSessionController';
import PlayerController from '../../../../classes/PlayerController';
import useTownController from '../../../../hooks/useTownController';
import { ImpostorRole, ImpostorTeam, ImpostorWinReason } from '../../../../types/CoveyTownSocket';

export interface GameOverModalProps {
  controller: ImpostorSessionController;
  isOpen?: boolean;
  onClose?: () => void;
  onReturnToLobby?: () => void;
  onExitToTown?: () => void;
}

/**
 * GameOverModal displays the victory or defeat announcement, win reason,
 * and complete reveal of all players' secret roles when an Impostor match ends.
 *
 * Responsibilities:
 * - Displays "VICTORY" or "DEFEAT" based on the local player's role and winning team.
 * - Displays the winning team announcement and human-readable win reason.
 * - Displays the full player roster with true roles and final status (Alive / Eliminated).
 * - Provides "Return to Lobby" and "Exit to Town" navigation buttons.
 */
export default function GameOverModal({
  controller,
  isOpen: controlledIsOpen,
  onClose: controlledOnClose,
  onReturnToLobby,
  onExitToTown,
}: GameOverModalProps): JSX.Element {
  const townController = useTownController();

  const [winner, setWinner] = useState<ImpostorTeam | undefined>(controller.winner);
  const [winReason, setWinReason] = useState<ImpostorWinReason | undefined>(controller.winReason);
  const [finalRoles, setFinalRoles] = useState<Readonly<Record<string, ImpostorRole>> | undefined>(
    controller.finalRoles,
  );
  const [players, setPlayers] = useState<PlayerController[]>(controller.players);
  const [deadPlayers, setDeadPlayers] = useState<PlayerController[]>(controller.deadPlayers);
  const [myRole, setMyRole] = useState<ImpostorRole | undefined>(controller.myRole);
  const [hasDismissed, setHasDismissed] = useState(false);
  const [countdown, setCountdown] = useState<number>(10);

  const isUserInGame = useCallback(() => {
    if (hasDismissed) {
      return false;
    }
    const ourId = townController?.ourPlayer?.id;
    const inShip = townController?.inShipScene ?? false;
    const isPlayer = controller.isPlayer;
    if (controller.finalRoles !== undefined) {
      return (inShip || isPlayer) && ourId !== undefined && ourId in controller.finalRoles;
    }
    return inShip || isPlayer;
  }, [controller.finalRoles, controller.isPlayer, hasDismissed, townController]);

  const wasInGame = isUserInGame();
  const [internalIsOpen, setInternalIsOpen] = useState<boolean>(
    controller.status === 'OVER' && wasInGame,
  );

  const isControlled = controlledIsOpen !== undefined;
  const showModal = isControlled ? controlledIsOpen : internalIsOpen;

  useEffect(() => {
    if (showModal) {
      townController?.pause();
    }
    return () => {
      if (showModal) {
        townController?.unPause();
      }
    };
  }, [showModal, townController]);

  useEffect(() => {
    const updateGameOverState = () => {
      if (controller.status === 'OVER') {
        setWinner(controller.winner);
        setWinReason(controller.winReason);
        setFinalRoles(controller.finalRoles);
        setPlayers(controller.players);
        setDeadPlayers(controller.deadPlayers);
        setMyRole(controller.myRole);
      }

      const inGame = isUserInGame();

      if (controller.status === 'OVER' && inGame) {
        setInternalIsOpen(true);
      } else if (controller.status === 'IN_PROGRESS') {
        setInternalIsOpen(false);
        setHasDismissed(false);
      }
    };

    controller.addListener('gameUpdated', updateGameOverState);
    controller.addListener('gameEnd', updateGameOverState);

    const initialInGame = isUserInGame();

    if (controller.status === 'OVER' && initialInGame) {
      setInternalIsOpen(true);
    }

    return () => {
      controller.removeListener('gameUpdated', updateGameOverState);
      controller.removeListener('gameEnd', updateGameOverState);
    };
  }, [controller, isUserInGame, townController]);

  const handleClose = () => {
    setInternalIsOpen(false);
    setHasDismissed(true);
    townController?.exitShipScene();
    townController?.unPause();
    if (controlledOnClose) {
      controlledOnClose();
    }
  };

  const handleReturnToLobby = async () => {
    setInternalIsOpen(false);
    setHasDismissed(true);
    townController?.unPause();
    if (controlledOnClose) {
      controlledOnClose();
    }
    if (onReturnToLobby) {
      onReturnToLobby();
    } else {
      if (!townController?.inShipScene) {
        townController?.launchShipScene();
      }
      townController?.unPause();
      try {
        await controller.joinGame();
      } catch {
        townController?.exitShipScene();
      }
    }
  };

  const handleExitToTown = useCallback(async () => {
    setInternalIsOpen(false);
    setHasDismissed(true);
    townController?.exitShipScene();
    townController?.unPause();
    if (controlledOnClose) {
      controlledOnClose();
    }
    if (onExitToTown) {
      onExitToTown();
    } else {
      try {
        await controller.leaveGame();
      } catch {
        // ignore
      }
    }
  }, [controlledOnClose, controller, onExitToTown, townController]);

  useEffect(() => {
    if (!showModal) {
      setCountdown(10);
      return undefined;
    }
    const timer = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [showModal]);

  useEffect(() => {
    if (showModal && countdown === 0) {
      handleExitToTown();
    }
  }, [countdown, handleExitToTown, showModal]);

  // Determine outcome
  const hasRole = myRole !== undefined;
  const isVictory =
    hasRole &&
    ((winner === 'Crewmates' && myRole === 'Crewmate') ||
      (winner === 'Impostors' && myRole === 'Impostor'));
  const isDefeat = hasRole && !isVictory && winner !== undefined;

  const outcomeTitle = isVictory ? 'VICTORY' : isDefeat ? 'DEFEAT' : 'MATCH CONCLUDED';
  const outcomeColor = isVictory ? 'green' : isDefeat ? 'red' : 'purple';
  const modalGlow = isVictory
    ? '0 0 40px rgba(34, 197, 94, 0.45)'
    : '0 0 40px rgba(239, 68, 68, 0.45)';

  const formatWinReason = (reason?: ImpostorWinReason): string => {
    switch (reason) {
      case 'TASKS_COMPLETED':
        return 'All tasks have been completed by the Crewmates!';
      case 'ALL_IMPOSTORS_EJECTED':
        return 'All Impostors were identified and ejected from the ship!';
      case 'CREWMATES_ELIMINATED':
        return 'The Impostors have successfully eliminated the Crew!';
      case 'OPPONENT_DISCONNECTED':
        return 'Match concluded due to player departure.';
      default:
        return winner ? `${winner} have won the game!` : 'Match concluded.';
    }
  };

  return (
    <Modal
      isOpen={showModal}
      onClose={handleClose}
      isCentered
      size='2xl'
      closeOnOverlayClick={false}>
      <ModalOverlay bg='blackAlpha.850' backdropFilter='blur(8px)' />
      <ModalContent
        bg='gray.900'
        color='white'
        borderWidth='3px'
        borderColor={`${outcomeColor}.500`}
        borderRadius='xl'
        p={4}
        boxShadow={modalGlow}
        textAlign='center'>
        <ModalHeader pb={0}>
          <Heading
            as='h1'
            size='2xl'
            fontWeight='extrabold'
            letterSpacing='wider'
            color={`${outcomeColor}.400`}
            data-testid='game-over-outcome-title'>
            {outcomeTitle}
          </Heading>
        </ModalHeader>

        <ModalBody py={4}>
          <VStack spacing={4}>
            <Box>
              <Heading
                as='h2'
                size='md'
                color={winner === 'Crewmates' ? 'cyan.300' : 'red.400'}
                data-testid='game-over-winner-announcement'>
                {winner ? `${winner} Win!` : 'No Winner'}
              </Heading>
              <Text fontSize='sm' color='gray.300' mt={1} data-testid='game-over-win-reason'>
                {formatWinReason(winReason)}
              </Text>
            </Box>

            <Box
              w='100%'
              borderWidth='1px'
              borderColor='gray.700'
              borderRadius='md'
              bg='gray.800'
              p={3}
              maxH='260px'
              overflowY='auto'>
              <Heading
                as='h3'
                size='xs'
                textTransform='uppercase'
                letterSpacing='wider'
                color='gray.400'
                mb={2}
                textAlign='left'>
                Final Role &amp; Status Reveal
              </Heading>

              <Table size='sm' variant='simple'>
                <Thead>
                  <Tr>
                    <Th color='gray.400'>Player</Th>
                    <Th color='gray.400'>Role</Th>
                    <Th color='gray.400'>Status</Th>
                  </Tr>
                </Thead>
                <Tbody data-testid='game-over-roster-body'>
                  {(finalRoles ? Object.keys(finalRoles) : players.map(p => p.id)).map(playerId => {
                    const playerObj = players.find(p => p.id === playerId);
                    const resolvedName =
                      controller.playerNames?.[playerId] ??
                      playerObj?.userName ??
                      townController.players.find(p => p.id === playerId)?.userName ??
                      playerId;
                    const isDead =
                      deadPlayers.some(dp => dp.id === playerId) ||
                      (controller.alivePlayerIDs.length > 0 &&
                        !controller.alivePlayerIDs.includes(playerId));
                    const revealedRole =
                      finalRoles?.[playerId] ??
                      (playerId === townController.ourPlayer.id ? myRole : undefined);
                    const isCurrentUser = playerId === townController.ourPlayer.id;

                    return (
                      <Tr key={playerId}>
                        <Td fontWeight={isCurrentUser ? 'bold' : 'normal'}>
                          <HStack spacing={2}>
                            <Text>{resolvedName}</Text>
                            {isCurrentUser && (
                              <Badge colorScheme='blue' fontSize='xs'>
                                YOU
                              </Badge>
                            )}
                          </HStack>
                        </Td>
                        <Td>
                          {revealedRole === 'Impostor' ? (
                            <Badge colorScheme='red' data-testid={`role-badge-${playerId}`}>
                              IMPOSTOR
                            </Badge>
                          ) : revealedRole === 'Crewmate' ? (
                            <Badge colorScheme='cyan' data-testid={`role-badge-${playerId}`}>
                              CREWMATE
                            </Badge>
                          ) : (
                            <Badge colorScheme='gray'>UNKNOWN</Badge>
                          )}
                        </Td>
                        <Td>
                          {isDead ? (
                            <Badge colorScheme='gray'>Eliminated</Badge>
                          ) : (
                            <Badge colorScheme='green'>Alive</Badge>
                          )}
                        </Td>
                      </Tr>
                    );
                  })}
                </Tbody>
              </Table>
            </Box>
          </VStack>
        </ModalBody>

        <ModalFooter justifyContent='center' pt={2}>
          <VStack spacing={2}>
            <Text fontSize='sm' color='gray.400' fontStyle='italic'>
              Auto-returning to Covey Town in {countdown}s
            </Text>
            <HStack spacing={4}>
              <Button
                colorScheme='blue'
                size='md'
                onClick={handleReturnToLobby}
                data-testid='game-over-return-lobby-btn'>
                Return to Lobby
              </Button>
              <Button
                colorScheme='gray'
                variant='outline'
                size='md'
                onClick={handleExitToTown}
                data-testid='game-over-exit-town-btn'>
                Exit to Town ({countdown}s)
              </Button>
            </HStack>
          </VStack>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
